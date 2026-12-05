using ControlTower.Core.Domain;

namespace ControlTower.Core.Gateways;

/// <summary>Card payments (TBC Group's Flitt in test mode, or a simulator). Only the Control Tower calls this.</summary>
public interface IPaymentGateway
{
    string Name { get; }
    /// <summary>Charges a saved card with no customer present (agent-initiated, under a mandate).</summary>
    Task<GatewayPayment> ChargeSavedCardAsync(ChargeRequest request, CancellationToken ct);
    Task<GatewayPayment> GetStatusAsync(string orderId, CancellationToken ct);
}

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
}

public sealed record InstallmentLine(string Name, decimal Price, int Quantity);

public sealed record InstallmentRequest(string OrderId, string MerchantKey, int CampaignId, decimal PriceTotal, IReadOnlyList<InstallmentLine> Products);

public sealed record GatewayApplication(string SessionId, string? RedirectUrl);

public sealed class GatewayException(string message, Exception? inner = null) : Exception(message, inner);
