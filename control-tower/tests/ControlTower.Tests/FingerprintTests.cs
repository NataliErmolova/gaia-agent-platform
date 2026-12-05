using System.Text.Json.Nodes;
using ControlTower.Core.Governance;

namespace ControlTower.Tests;

public class FingerprintTests
{
    [Fact]
    public void Null_and_code_added_arguments_do_not_change_the_fingerprint()
    {
        // The MCP choose_offer wrapper sends "note": null when the agent gives no note; the precheck call has no note key.
        var precheck = new JsonObject { ["offer_id"] = "a:1", ["reasons"] = new JsonArray(new JsonObject { ["kind"] = "cheapest_total" }), ["_precheck"] = true };
        var real = new JsonObject { ["reasons"] = new JsonArray(new JsonObject { ["kind"] = "cheapest_total" }), ["offer_id"] = "a:1", ["note"] = null, ["_text"] = "x" };
        Assert.Equal(Fingerprint.Of("choose_offer", precheck), Fingerprint.Of("choose_offer", real));
    }

    [Fact]
    public void Different_arguments_give_different_fingerprints()
    {
        var a = new JsonObject { ["offer_id"] = "a:1" };
        var b = new JsonObject { ["offer_id"] = "a:2" };
        Assert.NotEqual(Fingerprint.Of("choose_offer", a), Fingerprint.Of("choose_offer", b));
    }
}
