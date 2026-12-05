using System.Collections.Concurrent;
using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;

namespace ControlTower.Tbc;

/// <summary>
/// Simulated card gateway for the parts no sandbox covers (TBC's own card checkout has no sandbox). Every result it
/// produces is labelled "simulated" in /health and in the audit log.
/// </summary>
public sealed class SimulatedPaymentGateway : IPaymentGateway
{
    private readonly ConcurrentDictionary<string, GatewayPayment> _byOrder = new();
    private readonly ConcurrentQueue<PaymentStatus> _next = new();
    private int _seq;

    public string Name => "simulated";
    public PaymentStatus DefaultOutcome { get; set; } = PaymentStatus.Approved;

    /// <summary>The next charge(s) will get these outcomes, in order (e.g. Declined, then Approved).</summary>
    public void EnqueueOutcome(PaymentStatus status) => _next.Enqueue(status);

    public Task<GatewayPayment> ChargeSavedCardAsync(ChargeRequest r, CancellationToken ct)
    {
        if (_byOrder.TryGetValue(r.OrderId, out var existing)) return Task.FromResult(existing);
        var status = _next.TryDequeue(out var s) ? s : DefaultOutcome;
        var detail = status == PaymentStatus.Declined ? "decline: insufficient funds (simulated)" : "simulated";
        var p = new GatewayPayment($"sim_pay_{Interlocked.Increment(ref _seq)}", r.OrderId, status, r.Amount, r.Currency, status.ToString().ToLowerInvariant(), detail);
        _byOrder[r.OrderId] = p;
        return Task.FromResult(p);
    }

    public Task<GatewayPayment> GetStatusAsync(string orderId, CancellationToken ct) =>
        _byOrder.TryGetValue(orderId, out var p) ? Task.FromResult(p) : throw new GatewayException($"Unknown order {orderId}");

    /// <summary>Sets the outcome of an existing payment (POST /api/sim/payments/{pay_id}/outcome).</summary>
    public GatewayPayment SetOutcome(string payId, PaymentStatus status)
    {
        var p = _byOrder.Values.FirstOrDefault(x => x.PayId == payId) ?? throw new GatewayException($"Unknown payment {payId}");
        var updated = p with { Status = status, RawStatus = status.ToString().ToLowerInvariant() };
        _byOrder[p.OrderId] = updated;
        return updated;
    }
}

/// <summary>
/// Simulated TBC installments. The real sandbox can create applications but has no test customer, so nothing moves past
/// status 0; this simulator lets a demo move an application through TBC's real status codes.
/// Merchant confirm at status 5 → 8 (disbursed); cancel → 7.
/// </summary>
public sealed class SimulatedInstallmentGateway : IInstallmentGateway
{
    private readonly ConcurrentDictionary<string, int> _status = new();
    private int _seq;

    public string Name => "simulated";

    public Task<GatewayApplication> CreateAsync(InstallmentRequest r, CancellationToken ct)
    {
        var sum = r.Products.Sum(p => p.Price * p.Quantity);
        if (sum != r.PriceTotal) throw new GatewayException($"priceTotal {r.PriceTotal} must equal the sum of products {sum} (TBC returns 400)");
        var id = $"sim_sess_{Interlocked.Increment(ref _seq)}";
        _status[id] = 0;
        return Task.FromResult(new GatewayApplication(id, $"https://sim.tbc-installments.local/sign/{id}"));
    }

    public Task<int> GetStatusAsync(string sessionId, string merchantKey, CancellationToken ct) =>
        _status.TryGetValue(sessionId, out var s) ? Task.FromResult(s) : throw new GatewayException($"Unknown session {sessionId}");

    public Task ConfirmAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        if (!_status.TryGetValue(sessionId, out var s) || s != 5) throw new GatewayException($"Session {sessionId} is not waiting for the merchant");
        _status[sessionId] = 8;
        return Task.CompletedTask;
    }

    public Task CancelAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        _status[sessionId] = 7;
        return Task.CompletedTask;
    }

    /// <summary>Moves an application to a status (POST /api/sim/installments/{session_id}/advance), e.g. user signed → 5.</summary>
    public void Advance(string sessionId, int status)
    {
        if (!_status.ContainsKey(sessionId)) throw new GatewayException($"Unknown session {sessionId}");
        _status[sessionId] = status;
    }
}
