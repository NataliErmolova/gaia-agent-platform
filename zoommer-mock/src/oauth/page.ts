// Zoommer-styled account-linking page (Georgian). Rendered by GET /oauth/authorize and re-rendered on a wrong code.
// Embeddable in an iframe from the control plane (CSP frame-ancestors, no X-Frame-Options).

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const SCOPE_TEXT: Record<string, string> = {
  "dev.ucp.shopping.checkout:manage": "შეკვეთის გაფორმება",
  "dev.ucp.shopping.order:read": "შეკვეთების ნახვა",
};

const STYLE = `
:root{--or:#e0683c;--or2:#ec8a63;--or-soft:#fdeee8;--ink:#1d1d1f;--mut:#6b6b70;--line:#ececec;--field:#f2f2f2;--bad:#c4320a}
*{box-sizing:border-box}html,body{margin:0}
body{font:14px/1.45 system-ui,-apple-system,"Segoe UI","Noto Sans Georgian","BPG Arial",sans-serif;color:var(--ink);background:#fff}
.demo{background:#1d1d1f;color:#fff;font-size:11px;text-align:center;padding:3px 8px;letter-spacing:.3px}
.top{background:var(--or);color:#fff;height:48px;display:flex;align-items:center;padding:0 18px;font-weight:600;font-size:13px;gap:10px}
.top i{width:22px;height:22px;background:#fff;border-radius:6px;display:grid;place-items:center;color:var(--or);font-style:normal;font-size:12px}
.head{background:#f2f2f2;padding:14px 18px}
.logo{font-weight:800;font-size:23px;color:var(--or);letter-spacing:1px}
main{max-width:420px;margin:0 auto;padding:22px 18px 30px}
h1{font-size:20px;margin:0 0 6px}
.mut{color:var(--mut)}.small{font-size:12px}
.field{margin:14px 0}.field label{display:block;font-weight:600;margin-bottom:6px}
.field input{width:100%;height:48px;border:0;border-radius:10px;background:var(--field);padding:0 14px;font:inherit;font-size:16px}
.field input:focus{outline:2px solid var(--or-soft);background:#fff;box-shadow:0 0 0 1.5px var(--or)}
button{font:inherit;cursor:pointer;border:0;border-radius:10px;height:48px;width:100%;font-weight:700;font-size:15px}
.next{background:var(--or);color:#fff}.next:hover{background:var(--or2)}
.no{background:#f2f2f2;color:#555;margin-top:10px}
.consent{background:var(--or-soft);border-radius:12px;padding:14px 16px;margin:16px 0}
.consent b{display:block;margin-bottom:6px}.consent ul{margin:0;padding-left:20px}
.err{color:var(--bad);min-height:18px;margin:8px 0}
.ok{color:#16834f}
[hidden]{display:none!important}
`;

export interface AuthorizeParams {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  scope: string;
  state: string;
  code_challenge: string;
  code_challenge_method: string;
}

export function authorizePage(p: AuthorizeParams, opts: { phone?: string; error?: string; codeSent?: boolean } = {}): string {
  const scopes = p.scope.split(" ").filter(Boolean);
  const hidden = (Object.keys(p) as (keyof AuthorizeParams)[]).map((k) => `<input type="hidden" name="${k}" value="${esc(p[k])}">`).join("");
  const sent = !!opts.codeSent;
  return `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ზუმერი — ანგარიშის დაკავშირება (DEMO)</title><style>${STYLE}</style></head><body>
<div class="demo">DEMO — not zoommer.ge · mock store for the GAIA hackathon · no real credentials, demo SMS only</div>
<div class="top"><i>☎</i> *7007</div>
<div class="head"><span class="logo">ZOOMMER</span></div>
<main>
<h1>ანგარიშის დაკავშირება</h1>
<p class="mut">ჩატ-ასისტენტი ითხოვს წვდომას თქვენს Zoommer ანგარიშზე. შედით ტელეფონის ნომრით და SMS კოდით.</p>
<form method="post" action="/oauth/authorize/decision" id="f">${hidden}
<div class="field"><label for="phone">ტელეფონის ნომერი</label><input id="phone" name="phone" inputmode="tel" autocomplete="tel" value="${esc(opts.phone ?? "")}" placeholder="+995 5XX XX XX XX" required></div>
<button type="button" class="next" id="send"${sent ? " hidden" : ""}>კოდის გაგზავნა</button>
<div id="step2"${sent ? "" : " hidden"}>
<div class="field"><label for="otp">SMS კოდი</label><input id="otp" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></div>
<div class="consent"><b>ნება დართეთ ასისტენტს:</b><ul>${scopes.map((s) => `<li>${esc(SCOPE_TEXT[s] ?? s)}</li>`).join("")}</ul>
<div class="small mut" style="margin-top:8px">წვდომის გაუქმება შეგიძლიათ ნებისმიერ დროს.</div></div>
<button type="submit" class="next" name="decision" value="allow">დადასტურება</button>
<button type="submit" class="no" name="decision" value="deny" formnovalidate>უარყოფა</button>
</div>
<div class="err" id="err">${esc(opts.error ?? "")}</div>
</form>
</main>
<script>
const $ = (s) => document.querySelector(s);
$("#send").onclick = async () => {
  $("#err").textContent = "";
  try {
    const r = await fetch("/v1/Users/generate-and-send-otp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: $("#phone").value, purpose: "oauth" }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.userMessage || "შეცდომა");
    $("#send").hidden = true; $("#step2").hidden = false; $("#otp").focus();
    $("#err").className = "err ok"; $("#err").textContent = "კოდი გაიგზავნა SMS-ით";
  } catch (e) { $("#err").className = "err"; $("#err").textContent = e.message; }
};
</script>
</body></html>`;
}

export function errorPage(title: string, detail: string): string {
  return `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ზუმერი — შეცდომა (DEMO)</title><style>${STYLE}</style></head><body>
<div class="demo">DEMO — not zoommer.ge · mock store for the GAIA hackathon</div>
<div class="top"><i>☎</i> *7007</div><div class="head"><span class="logo">ZOOMMER</span></div>
<main><h1>${esc(title)}</h1><p class="mut">${esc(detail)}</p></main></body></html>`;
}
