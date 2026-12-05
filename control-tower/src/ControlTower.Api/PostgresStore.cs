using System.Text.Json.Nodes;
using ControlTower.Core.Governance;
using ControlTower.Core.Storage;
using Npgsql;

namespace ControlTower.Api;

/// <summary>
/// Postgres persistence. Documents are stored as JSON text by (kind, id); the audit log is a separate table that a
/// trigger makes append-only (UPDATE and DELETE raise an error), on top of the hash chain.
/// </summary>
public sealed class PostgresStore : Store
{
    private readonly NpgsqlDataSource _db;

    public PostgresStore(string connectionString)
    {
        _db = NpgsqlDataSource.Create(connectionString);
        using var cmd = _db.CreateCommand(Schema);
        cmd.ExecuteNonQuery();
    }

    public const string Schema = """
        CREATE TABLE IF NOT EXISTS ct_docs (
            kind   text        NOT NULL,
            id     text        NOT NULL,
            run_id text        NULL,
            data   text        NOT NULL,
            at     timestamptz NOT NULL,
            seq    bigserial,
            PRIMARY KEY (kind, id)
        );
        CREATE INDEX IF NOT EXISTS ct_docs_kind_run ON ct_docs (kind, run_id);
        CREATE TABLE IF NOT EXISTS ct_audit (
            seq       bigint      PRIMARY KEY,
            at        timestamptz NOT NULL,
            actor     text        NOT NULL,
            kind      text        NOT NULL,
            run_id    text        NULL,
            payload   text        NOT NULL,
            prev_hash text        NOT NULL,
            hash      text        NOT NULL
        );
        CREATE OR REPLACE FUNCTION ct_audit_append_only() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'ct_audit is append-only'; END; $$ LANGUAGE plpgsql;
        DROP TRIGGER IF EXISTS ct_audit_no_change ON ct_audit;
        CREATE TRIGGER ct_audit_no_change BEFORE UPDATE OR DELETE ON ct_audit FOR EACH ROW EXECUTE FUNCTION ct_audit_append_only();
        """;

    protected override void Put(string kind, string id, string? runId, string json, DateTimeOffset at)
    {
        using var cmd = _db.CreateCommand("""
            INSERT INTO ct_docs (kind, id, run_id, data, at) VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (kind, id) DO UPDATE SET data = EXCLUDED.data, at = EXCLUDED.at, run_id = COALESCE(EXCLUDED.run_id, ct_docs.run_id)
            """);
        cmd.Parameters.AddWithValue(kind);
        cmd.Parameters.AddWithValue(id);
        cmd.Parameters.AddWithValue((object?)runId ?? DBNull.Value);
        cmd.Parameters.AddWithValue(json);
        cmd.Parameters.AddWithValue(at);
        cmd.ExecuteNonQuery();
    }

    protected override string? GetJson(string kind, string id)
    {
        using var cmd = _db.CreateCommand("SELECT data FROM ct_docs WHERE kind = $1 AND id = $2");
        cmd.Parameters.AddWithValue(kind);
        cmd.Parameters.AddWithValue(id);
        return cmd.ExecuteScalar() as string;
    }

    protected override List<string> ListJson(string kind, string? runId, int limit)
    {
        using var cmd = _db.CreateCommand("SELECT data FROM ct_docs WHERE kind = $1 AND ($2::text IS NULL OR run_id = $2) ORDER BY seq DESC LIMIT $3");
        cmd.Parameters.AddWithValue(kind);
        cmd.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Text, (object?)runId ?? DBNull.Value);
        cmd.Parameters.AddWithValue((long)limit);
        using var r = cmd.ExecuteReader();
        var list = new List<string>();
        while (r.Read()) list.Add(r.GetString(0));
        return list;
    }

    protected override (long Seq, string Hash)? LastAudit()
    {
        using var cmd = _db.CreateCommand("SELECT seq, hash FROM ct_audit ORDER BY seq DESC LIMIT 1");
        using var r = cmd.ExecuteReader();
        return r.Read() ? (r.GetInt64(0), r.GetString(1)) : null;
    }

    protected override void InsertAudit(AuditEntry e)
    {
        using var cmd = _db.CreateCommand("INSERT INTO ct_audit (seq, at, actor, kind, run_id, payload, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)");
        cmd.Parameters.AddWithValue(e.Seq);
        cmd.Parameters.AddWithValue(e.At);
        cmd.Parameters.AddWithValue(e.Actor);
        cmd.Parameters.AddWithValue(e.Kind);
        cmd.Parameters.AddWithValue((object?)e.RunId ?? DBNull.Value);
        cmd.Parameters.AddWithValue(e.Payload.ToJsonString());
        cmd.Parameters.AddWithValue(e.PrevHash);
        cmd.Parameters.AddWithValue(e.Hash);
        cmd.ExecuteNonQuery();
    }

    public override List<AuditEntry> ListAudit(string? runId, int limit)
    {
        using var cmd = _db.CreateCommand("SELECT seq, at, actor, kind, run_id, payload, prev_hash, hash FROM ct_audit WHERE ($1::text IS NULL OR run_id = $1) ORDER BY seq DESC LIMIT $2");
        cmd.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Text, (object?)runId ?? DBNull.Value);
        cmd.Parameters.AddWithValue((long)Math.Min(limit, int.MaxValue));
        using var r = cmd.ExecuteReader();
        var list = new List<AuditEntry>();
        while (r.Read())
            list.Add(new AuditEntry(r.GetInt64(0), r.GetFieldValue<DateTimeOffset>(1), r.GetString(2), r.GetString(3), r.IsDBNull(4) ? null : r.GetString(4),
                JsonNode.Parse(r.GetString(5))!, r.GetString(6), r.GetString(7)));
        return list;
    }
}
