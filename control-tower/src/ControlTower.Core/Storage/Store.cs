using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using ControlTower.Core.Domain;
using ControlTower.Core.Governance;

namespace ControlTower.Core.Storage;

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) },
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>
    /// For every API response operators and the website read: the same as <see cref="Options"/>, except the buyer's
    /// personal details are written masked ("Nino B. · +995 ••• •• •• 56"). Full details stay in the store and only
    /// leave the Control Tower in the share to the chosen merchant.
    /// </summary>
    public static readonly JsonSerializerOptions ApiOptions = new(Options) { Converters = { new MaskedBuyerConverter() } };

    public static JsonNode ToNode<T>(T value) => JsonSerializer.SerializeToNode(value, Options)!;
    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);
    public static T Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;
}

/// <summary>
/// Persistence for the Control Tower. Two implementations: in-memory (tests, quick local runs) and Postgres.
/// Everything except the audit log is stored as JSON documents by kind and id; the audit log is append-only and
/// hash-chained, so any edit or deletion is detectable by <see cref="VerifyAudit"/>.
/// </summary>
public abstract class Store
{
    public static class Kinds
    {
        public const string Mandate = "mandate", Run = "run", Payment = "payment", Application = "application",
            Observation = "observation", Action = "action", Incident = "incident", Breaker = "breaker",
            RuleDef = "rule", Fix = "fix", EvalCase = "eval_case";
    }

    protected abstract void Put(string kind, string id, string? runId, string json, DateTimeOffset at);
    protected abstract string? GetJson(string kind, string id);
    protected abstract List<string> ListJson(string kind, string? runId, int limit);
    protected abstract (long Seq, string Hash)? LastAudit();
    protected abstract void InsertAudit(AuditEntry e);
    public abstract List<AuditEntry> ListAudit(string? runId, int limit);

    private readonly Lock _auditLock = new();

    public void Save<T>(string kind, string id, T value, string? runId = null) => Put(kind, id, runId, Json.Serialize(value), DateTimeOffset.UtcNow);
    public T? Get<T>(string kind, string id) where T : class => GetJson(kind, id) is { } j ? Json.Deserialize<T>(j) : null;
    public List<T> List<T>(string kind, string? runId = null, int limit = 500) => ListJson(kind, runId, limit).Select(Json.Deserialize<T>).ToList();

    // Typed helpers
    public Mandate? Mandate(string id) => Get<Mandate>(Kinds.Mandate, id);
    public Run? Run(string id) => Get<Run>(Kinds.Run, id);
    public void SaveRun(Run r) { r.UpdatedAt = DateTimeOffset.UtcNow; Save(Kinds.Run, r.Id, r, r.Id); }
    public List<PaymentRecord> Payments(string runId) => List<PaymentRecord>(Kinds.Payment, runId);
    public List<InstallmentApplication> Applications(string runId) => List<InstallmentApplication>(Kinds.Application, runId);
    public Dictionary<string, Observation> Observations(IEnumerable<string> objectIds) =>
        objectIds.Select(id => Get<Observation>(Kinds.Observation, id)).OfType<Observation>().ToDictionary(o => o.ObjectId);
    public void Observe(Observation o, string runId) => Save(Kinds.Observation, o.ObjectId, o, runId);
    public List<Breaker> Breakers() => List<Breaker>(Kinds.Breaker);
    public Breaker? Breaker(string merchant, string capability) => Get<Breaker>(Kinds.Breaker, Governance.Breaker.KeyFor(merchant, capability));
    public void SaveBreaker(Breaker b) => Save(Kinds.Breaker, b.Key, b);

    /// <summary>Appends to the hash-chained audit log. Hash = SHA-256(prevHash | seq | at | actor | kind | runId | payload).</summary>
    public AuditEntry Audit(string actor, string kind, string? runId, object payload)
    {
        lock (_auditLock)
        {
            var last = LastAudit();
            var seq = (last?.Seq ?? 0) + 1;
            var prev = last?.Hash ?? "genesis";
            var at = DateTimeOffset.UtcNow;
            var node = payload as JsonNode ?? Json.ToNode(payload);
            var hash = HashOf(prev, seq, at, actor, kind, runId, node);
            var e = new AuditEntry(seq, at, actor, kind, runId, node, prev, hash);
            InsertAudit(e);
            return e;
        }
    }

    /// <summary>Recomputes the whole chain. Returns the first broken sequence number, or null if intact.</summary>
    public long? VerifyAudit()
    {
        var prev = "genesis";
        foreach (var e in ListAudit(null, int.MaxValue).OrderBy(e => e.Seq))
        {
            if (e.PrevHash != prev || HashOf(e.PrevHash, e.Seq, e.At, e.Actor, e.Kind, e.RunId, e.Payload) != e.Hash) return e.Seq;
            prev = e.Hash;
        }
        return null;
    }

    private static string HashOf(string prev, long seq, DateTimeOffset at, string actor, string kind, string? runId, JsonNode payload)
    {
        var s = $"{prev}|{seq}|{at.ToUnixTimeMilliseconds()}|{actor}|{kind}|{runId}|{payload.ToJsonString()}";
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(s)));
    }
}

public sealed class InMemoryStore : Store
{
    private readonly Lock _lock = new();
    private readonly Dictionary<(string, string), (string? RunId, string Json, DateTimeOffset At, long Order)> _docs = new();
    private readonly List<AuditEntry> _audit = new();
    private long _order;

    protected override void Put(string kind, string id, string? runId, string json, DateTimeOffset at)
    {
        lock (_lock)
        {
            var order = _docs.TryGetValue((kind, id), out var existing) ? existing.Order : ++_order;
            _docs[(kind, id)] = (runId ?? existing.RunId, json, at, order);
        }
    }

    protected override string? GetJson(string kind, string id) { lock (_lock) return _docs.TryGetValue((kind, id), out var d) ? d.Json : null; }

    protected override List<string> ListJson(string kind, string? runId, int limit)
    {
        lock (_lock)
            return _docs.Where(kv => kv.Key.Item1 == kind && (runId is null || kv.Value.RunId == runId))
                .OrderByDescending(kv => kv.Value.Order).Take(limit).Select(kv => kv.Value.Json).ToList();
    }

    protected override (long Seq, string Hash)? LastAudit() { lock (_lock) return _audit.Count == 0 ? null : (_audit[^1].Seq, _audit[^1].Hash); }
    protected override void InsertAudit(AuditEntry e) { lock (_lock) _audit.Add(e); }

    public override List<AuditEntry> ListAudit(string? runId, int limit)
    {
        lock (_lock) return _audit.Where(a => runId is null || a.RunId == runId).Reverse().Take(limit).ToList();
    }

    /// <summary>Test hook: tamper with an audit entry to prove the chain catches it.</summary>
    public void TamperAudit(long seq, JsonNode payload)
    {
        lock (_lock)
        {
            var i = _audit.FindIndex(a => a.Seq == seq);
            _audit[i] = _audit[i] with { Payload = payload };
        }
    }
}

/// <summary>Writes a <see cref="ControlTower.Core.Domain.Buyer"/> as its masked view. Write-only: API responses are never read back.</summary>
public sealed class MaskedBuyerConverter : JsonConverter<ControlTower.Core.Domain.Buyer>
{
    public override ControlTower.Core.Domain.Buyer Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        throw new NotSupportedException("Masked buyer details cannot be read back");

    public override void Write(Utf8JsonWriter writer, ControlTower.Core.Domain.Buyer value, JsonSerializerOptions options) =>
        JsonSerializer.Serialize(writer, value.Masked(), options);
}
