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

    private readonly ConcurrentDictionary<string, PaymentStatus> _plans = new();

    /// <summary>Demo plan: the next charge for an order id starting with <paramref name="orderPrefix"/> gets this outcome.</summary>
    public void PlanOutcome(string orderPrefix, PaymentStatus status) => _plans[orderPrefix] = status;

    public Task<GatewayPayment> ChargeSavedCardAsync(ChargeRequest r, CancellationToken ct)
    {
        if (_byOrder.TryGetValue(r.OrderId, out var existing)) return Task.FromResult(existing);
        var plan = _plans.Keys.FirstOrDefault(k => r.OrderId.StartsWith(k, StringComparison.Ordinal));
        var status = plan is not null && _plans.TryRemove(plan, out var planned) ? planned : _next.TryDequeue(out var s) ? s : DefaultOutcome;
        var detail = status == PaymentStatus.Declined ? "decline: insufficient funds (simulated)" : "simulated";
        var p = new GatewayPayment($"sim_pay_{Interlocked.Increment(ref _seq)}", r.OrderId, status, r.Amount, r.Currency, status.ToString().ToLowerInvariant(), detail);
        _byOrder[r.OrderId] = p;
        return Task.FromResult(p);
    }

    public Task<GatewayPayment> GetStatusAsync(string orderId, CancellationToken ct) =>
        _byOrder.TryGetValue(orderId, out var p) ? Task.FromResult(p) : throw new GatewayException($"Unknown order {orderId}");

    public Task<GatewayRefund> RefundAsync(string orderId, decimal amount, string currency, string refundId, CancellationToken ct)
    {
        if (!_byOrder.TryGetValue(orderId, out var p)) throw new GatewayException($"Unknown order {orderId}");
        if (p.Status != PaymentStatus.Approved) throw new GatewayException($"Order {orderId} is {p.Status}, nothing to refund");
        if (amount > p.Amount) throw new GatewayException($"Refund {amount} is more than the paid {p.Amount}");
        _byOrder[orderId] = p with { Status = PaymentStatus.Reversed, RawStatus = "reversed", Detail = "refunded (simulated)" };
        return Task.FromResult(new GatewayRefund(refundId, orderId, amount, PaymentStatus.Reversed, true, "simulated refund"));
    }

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
    private readonly ConcurrentDictionary<string, ApprovedTerms> _approved = new();
    private readonly ConcurrentDictionary<string, ApprovedTerms> _plans = new();
    private int _seq;

    public string Name => "simulated";

    /// <summary>Demo plan: applications for an order id starting with <paramref name="orderPrefix"/> get these approved terms.</summary>
    public void PlanApprovedTerms(string orderPrefix, ApprovedTerms terms) => _plans[orderPrefix] = terms;

    /// <summary>Sets the terms the simulated bank approved for a session (POST .../advance with "approved").</summary>
    public void SetApproved(string sessionId, ApprovedTerms terms) => _approved[sessionId] = terms;

    public Task<GatewayApplication> CreateAsync(InstallmentRequest r, CancellationToken ct)
    {
        var sum = r.Products.Sum(p => p.Price * p.Quantity);
        if (sum != r.PriceTotal) throw new GatewayException($"priceTotal {r.PriceTotal} must equal the sum of products {sum} (TBC returns 400)");
        var id = $"sim_sess_{Interlocked.Increment(ref _seq)}";
        _status[id] = 0;
        var plan = _plans.Keys.FirstOrDefault(k => r.OrderId.StartsWith(k, StringComparison.Ordinal));
        if (plan is not null && _plans.TryRemove(plan, out var planned))
            _approved[id] = planned with { Total = planned.Total ?? r.PriceTotal };
        else if (r.IntendedTermMonths is { } term)
            _approved[id] = new ApprovedTerms(term, null, r.PriceTotal);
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

    public Task<ApprovedTerms?> GetApprovedTermsAsync(string sessionId, string merchantKey, CancellationToken ct) =>
        Task.FromResult(_status.TryGetValue(sessionId, out var s) && s >= 2 && _approved.TryGetValue(sessionId, out var t) ? t : null);

    /// <summary>Moves an application to a status (POST /api/sim/installments/{session_id}/advance), e.g. user signed → 5.</summary>
    public void Advance(string sessionId, int status)
    {
        if (!_status.ContainsKey(sessionId)) throw new GatewayException($"Unknown session {sessionId}");
        _status[sessionId] = status;
    }
}
