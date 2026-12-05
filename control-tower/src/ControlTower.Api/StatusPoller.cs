using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;
using ControlTower.Core.Service;
using ControlTower.Tbc;

namespace ControlTower.Api;

/// <summary>
/// TBC Online Installments sends no callbacks, so this job asks. Live mode reads TBC's status-changes feed per merchant;
/// simulated mode asks per application. Every answer becomes a verified observation (source = poll).
/// </summary>
public sealed class StatusPoller(ControlTowerService ct, IInstallmentGateway installments, IPaymentGateway payments,
    IConfiguration config, ILogger<StatusPoller> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var interval = TimeSpan.FromSeconds(config.GetValue("Poller:IntervalSeconds", 3));
        while (!stop.IsCancellationRequested)
        {
            try { await TickAsync(stop); }
            catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Status poll failed"); }
            await Task.Delay(interval, stop);
        }
    }

    private async Task TickAsync(CancellationToken stop)
    {
        var open = ct.OpenApplications();
        if (installments is TbcInstallmentsClient tbc && open.Count > 0)
        {
            foreach (var key in open.Select(a => ct.Catalog.GetMerchant(a.MerchantId)?.TbcMerchantKey).OfType<string>().Distinct())
                foreach (var change in await tbc.PullStatusChangesAsync(key, 50, stop))
                    if (open.Any(a => a.SessionId == change.SessionId))
                        await ct.RecordInstallmentStatusAsync(change.SessionId, change.Status, ObservationSource.Poll, stop);
        }
        else
        {
            foreach (var a in open)
            {
                var key = ct.Catalog.GetMerchant(a.MerchantId)?.TbcMerchantKey ?? "";
                var code = await installments.GetStatusAsync(a.SessionId, key, stop);
                await ct.RecordInstallmentStatusAsync(a.SessionId, code, ObservationSource.Poll, stop);
            }
        }

        foreach (var p in ct.OpenPayments())
        {
            var g = await payments.GetStatusAsync(p.OrderId, stop);
            if (g.Status != p.Status) await ct.RecordPaymentStatusAsync(p.OrderId, g.Status, ObservationSource.Poll, g.Detail, stop);
        }
    }
}
