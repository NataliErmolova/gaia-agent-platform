// Outgoing SMS through the mock Georgian SMS gateway (contract §4, hosted by the control plane).
// Best effort: a gateway outage is logged and the caller goes on (the OTP still exists server-side).

import { config } from "../config.ts";
import { logEvent } from "./events.ts";

const mask = (phone: string) => phone.replace(/(\+995\d{3})\d{3}(\d{3})/, "$1***$2");

export async function sendSms(to: string, text: string): Promise<boolean> {
  try {
    const r = await fetch(config.smsGatewayUrl, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Sms-Gateway-Key": config.smsGatewayKey },
      body: JSON.stringify({ to, from: "Zoommer", text }),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    logEvent("sms", `SMS sent to ${mask(to)} via gateway`);
    return true;
  } catch (e) {
    logEvent("sms", `SMS to ${mask(to)} NOT sent (gateway ${config.smsGatewayUrl}: ${(e as Error).message})`, { ok: false });
    return false;
  }
}
