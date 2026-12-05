using ControlTower.Core.Domain;

namespace ControlTower.Core.Gateways;

/// <summary>Card payments (TBC Group's Flitt in test mode, or a simulator). Only the Control Tower calls this.</summary>
public interface IPaymentGateway
{
    string Name { get; }
    /// <summary>Charges a saved card with no customer present (agent-initiated, under a mandate).</summary>
    Task<GatewayPayment> ChargeSavedCardAsync(ChargeRequest request, CancellationToken ct);
    Task<GatewayPayment> GetStatusAsync(string orderId, CancellationToken ct);
    /// <summary>Gives money back for a paid order (full or partial). <paramref name="refundId"/> makes retries safe.</summary>
    Task<GatewayRefund> RefundAsync(string orderId, decimal amount, string currency, string refundId, CancellationToken ct);
}

/// <summary>A refund as the gateway reports it. <see cref="Simulated"/> is true when no real money system was involved.</summary>
public sealed record GatewayRefund(string RefundId, string OrderId, decimal Amount, PaymentStatus Status, bool Simulated, string? Detail);

public sealed record ChargeRequest(string OrderId, string MerchantId, decimal Amount, string Currency, string Description, string CardToken, string IdempotencyKey);

/// <summary>A payment as the gateway reports it, already normalised by code.</summary>
public sealed record GatewayPayment(string PayId, string OrderId, PaymentStatus Status, decimal Amount, string Currency, string RawStatus, string? Detail);

/// <summary>TBC Online Installments (real sandbox, or a simulator for the steps the sandbox can't reach).</summary>
public interface IInstallmentGateway
{
    string Name { get; }
    Task<GatewayApplication> CreateAsync(InstallmentRequest request, CancellationToken ct);
    Task<int> GetStatusAsync(string sessionId, string merchantKey, CancellationToken ct);
    Task ConfirmAsync(string sessionId, string merchantKey, CancellationToken ct);
    Task CancelAsync(string sessionId, string merchantKey, CancellationToken ct);
    /// <summary>The terms TBC approved (term, monthly, total), or null when the bank does not report them.</summary>
    Task<ApprovedTerms?> GetApprovedTermsAsync(string sessionId, string merchantKey, CancellationToken ct);
}

public sealed record InstallmentLine(string Name, decimal Price, int Quantity);

/// <summary>
/// An application request. <see cref="IntendedTermMonths"/> is NOT sent to TBC (the customer picks the term in TBC's
/// window); the simulator uses it as the term it "approves" unless a demo plan says otherwise.
/// </summary>
public sealed record InstallmentRequest(string OrderId, string MerchantKey, int CampaignId, decimal PriceTotal, IReadOnlyList<InstallmentLine> Products, int? IntendedTermMonths = null);

public sealed record GatewayApplication(string SessionId, string? RedirectUrl);

public sealed class GatewayException(string message, Exception? inner = null) : Exception(message, inner);
