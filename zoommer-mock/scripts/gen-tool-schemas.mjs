// Generates src/ucp/tool-schemas.json: self-contained (bundled) JSON Schemas for the 13 UCP MCP tools,
// resolved per operation/direction by the official validator (`ucp-schema resolve --bundle`) from the
// pinned UCP 2026-08-25 sources. Run again only if the pinned spec changes:  node scripts/gen-tool-schemas.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const UCP = process.env.UCP_SCHEMA_BIN ?? `${process.env.HOME}/.cargo/bin/ucp-schema`;
const SRC = new URL("../../research/specs/ucp-2026-08-25/source/schemas/", import.meta.url).pathname;
const REMOTE = "https://ucp.dev/2026-08-25/schemas";
const tmp = mkdtempSync(join(tmpdir(), "ucp-gen-"));

const run = (args) => JSON.parse(execFileSync(UCP, args, { encoding: "utf8", maxBuffer: 64 << 20 }));

// checkout = checkout + fulfillment + ap2_mandate, composed like the validator does for a response payload
const caps = {
  ucp: {
    version: "2026-08-25",
    capabilities: {
      "dev.ucp.shopping.checkout": [{ version: "2026-08-25", schema: `${REMOTE}/shopping/checkout.json` }],
      "dev.ucp.shopping.fulfillment": [{ version: "2026-08-25", schema: `${REMOTE}/shopping/fulfillment.json`, extends: "dev.ucp.shopping.checkout" }],
      "dev.ucp.common.payment.ap2_mandate": [{ version: "2026-08-25", schema: `${REMOTE}/common/payment_ap2_mandate.json`, extends: "dev.ucp.shopping.checkout" }],
    },
    payment_handlers: {},
  },
};
writeFileSync(join(tmp, "caps.json"), JSON.stringify(caps));
const composed = run(["compose", join(tmp, "caps.json"), "--schema-local-base", SRC, "--schema-remote-base", REMOTE]);
const composedPath = join(tmp, "checkout-composed.json");
writeFileSync(composedPath, JSON.stringify(composed));

const resolve = (file, dir, op, def) => inlineLocalDefs(run(["resolve", file, `--${dir}`, "--op", op, "--bundle", ...(def ? ["--def", def] : [])]));

// --def output is {$ref:"#/$defs/x", $defs:{...}}: inline root-relative refs so the schema can be embedded anywhere.
function inlineLocalDefs(root) {
  const defs = root.$defs ?? {};
  const walk = (n, seen) => {
    if (Array.isArray(n)) return n.map((x) => walk(x, seen));
    if (!n || typeof n !== "object") return n;
    if (typeof n.$ref === "string" && n.$ref.startsWith("#/$defs/")) {
      const name = n.$ref.slice(8);
      if (seen.has(name)) return {};
      const { $ref, ...rest } = n;
      return { ...walk(rest, seen), ...walk(defs[name], new Set([...seen, name])) };
    }
    const o = {};
    for (const [k, v] of Object.entries(n)) if (k !== "$defs") o[k] = walk(v, seen);
    return o;
  };
  return walk(root, new Set());
}

// Make a bundled schema usable by any JSON Schema validator (MCP SDK clients compile outputSchema with Ajv):
// drop $schema/$id (duplicate ids across tools break shared Ajv instances), the lone recursive "#" ref
// (constraint_expression) becomes {}, descriptions are dropped to keep tools/list small.
function clean(node, top = true) {
  if (Array.isArray(node)) return node.map((n) => clean(n, false));
  if (!node || typeof node !== "object") return node;
  if (node.$ref === "#") return {};
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "$schema" || k === "$id") continue;
    if (k === "description" && !top && typeof v === "string") continue;
    if (k === "examples") continue;
    out[k] = clean(v, false);
  }
  return out;
}

const S = (p) => join(SRC, p);
const out = {
  _generated: `ucp-schema ${execFileSync(UCP, ["--version"], { encoding: "utf8" }).trim()} from research/specs/ucp-2026-08-25 (bundled, cleaned)`,
  checkout_create: clean(resolve(composedPath, "request", "create")),
  checkout_update: clean(resolve(composedPath, "request", "update")),
  checkout_complete: clean(resolve(composedPath, "request", "complete")),
  checkout_response: clean(resolve(composedPath, "response", "read")),
  cart_create: clean(resolve(S("shopping/cart.json"), "request", "create")),
  cart_update: clean(resolve(S("shopping/cart.json"), "request", "update")),
  cart_response: clean(resolve(S("shopping/cart.json"), "response", "read")),
  search_request: clean(resolve(S("shopping/catalog_search.json"), "request", "read", "search_request")),
  search_response: clean(resolve(S("shopping/catalog_search.json"), "response", "read", "search_response")),
  lookup_request: clean(resolve(S("shopping/catalog_lookup.json"), "request", "read", "lookup_request")),
  lookup_response: clean(resolve(S("shopping/catalog_lookup.json"), "response", "read", "lookup_response")),
  get_product_request: clean(resolve(S("shopping/catalog_lookup.json"), "request", "read", "get_product_request")),
  get_product_response: clean(resolve(S("shopping/catalog_lookup.json"), "response", "read", "get_product_response")),
  order_response: clean(resolve(S("shopping/order.json"), "response", "read")),
  error_response: clean(resolve(S("common/types/error_response.json"), "response", "read")),
};
const meta = JSON.parse(readFileSync(join(SRC, "../services/shopping/mcp.openrpc.json"), "utf8")).components.schemas.meta;
out.meta = clean(meta);
writeFileSync(new URL("../src/ucp/tool-schemas.json", import.meta.url), JSON.stringify(out));
for (const [k, v] of Object.entries(out)) if (k !== "_generated") console.log(k.padEnd(22), JSON.stringify(v).length, "bytes");
