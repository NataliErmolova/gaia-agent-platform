// [EXTENSION] x402 v2 "verified stock" endpoint (contract §6). A machine client pays 1 raw unit of tGEL
// to Zoommer's devnet wallet and gets a fresh, Zoommer-attested stock answer for one product.
// Verification is Zoommer's own devnet read (getTransaction); a signature can be used once.

import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { config } from "../config.ts";
import { logEvent } from "../lib/events.ts";
import { findProduct } from "../lib/lookup.ts";
import { getTx, received } from "../lib/solana.ts";
import { SOLANA } from "../ucp/profile.ts";
import { tetri } from "../ucp/state.ts";
import { markUsed, usedBy } from "./ledger.ts";

const PRICE_RAW = 1n;
// Used signatures live in the shared persistent ledger (./ledger.ts); devnet txs are permanent.
const inFlight = new Set<string>();

const b64json = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");

function requirements(productId: string) {
  return {
    x402Version: 2,
    accepts: [
      {
        scheme: "exact",
        network: SOLANA.network,
        asset: SOLANA.mint,
        amount: String(PRICE_RAW),
        payTo: SOLANA.merchant,
        resource: `${config.publicBase}/ext/x402/verified-stock/${encodeURIComponent(productId)}`,
        maxTimeoutSeconds: 120,
      },
    ],
  };
}

function paymentRequired(reply: FastifyReply, productId: string, error?: string) {
  const req = requirements(productId);
  reply.header("PAYMENT-REQUIRED", b64json(req));
  reply.header("Access-Control-Expose-Headers", "PAYMENT-REQUIRED, PAYMENT-RESPONSE");
  return reply.status(402).send({ ...req, ...(error ? { error } : {}) });
}

export const x402Routes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { productId: string } }>("/ext/x402/verified-stock/:productId", { schema: { tags: ["EXTENSION"], summary: "[EXT] x402: pay 1 tGEL unit on Solana devnet, get verified stock" } }, async (req, reply) => {
    const { productId } = req.params;
    const product = findProduct(productId);
    if (!product) return reply.status(404).send({ code: "NOT_FOUND", message: `Product ${productId} not found` });

    const raw = req.headers["payment-signature"];
    const header = Array.isArray(raw) ? raw[0] : raw;
    if (!header) return paymentRequired(reply, productId);

    let sig: string;
    try {
      const p = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { x402Version?: number; scheme?: string; network?: string; payload?: { signature?: unknown } };
      if (p.x402Version !== 2 || p.scheme !== "exact" || p.network !== SOLANA.network || typeof p.payload?.signature !== "string") {
        return paymentRequired(reply, productId, "invalid_payment_payload: expected {x402Version:2, scheme:\"exact\", network:\"solana-devnet\", payload:{signature}}");
      }
      sig = p.payload.signature;
    } catch {
      return paymentRequired(reply, productId, "invalid_payment_payload: PAYMENT-SIGNATURE must be base64(JSON)");
    }
    if (usedBy(`x402:${sig}`) || inFlight.has(sig)) return paymentRequired(reply, productId, "payment_already_used");

    inFlight.add(sig);
    let payer: string | null = null;
    try {
      let tx;
      try {
        tx = await getTx(sig);
      } catch (e) {
        return paymentRequired(reply, productId, `payment_not_verified: ${(e as Error).message}`);
      }
      if (!tx) return paymentRequired(reply, productId, "payment_not_verified: transaction not found at commitment confirmed");
      if (tx.err) return paymentRequired(reply, productId, "payment_not_verified: transaction failed on chain");
      const got = received(tx, SOLANA.mint, SOLANA.merchant);
      if (got < PRICE_RAW) return paymentRequired(reply, productId, `payment_not_verified: merchant received ${got} raw units, need ${PRICE_RAW}`);
      if (usedBy(`x402:${sig}`)) return paymentRequired(reply, productId, "payment_already_used");
      // Own namespace: an x402 call can never "use up" a payment that settles a checkout (anyone can see merchant txs on chain).
      markUsed(`x402:${sig}`, productId);
      payer = tx.deltas.find((d) => d.mint === SOLANA.mint && d.delta < 0n)?.owner ?? null;
    } finally {
      inFlight.delete(sig);
    }

    logEvent("x402", `x402 verified-stock ${product.name.en}: paid by ${payer ?? "?"} (${sig.slice(0, 12)}…), stock ${product.quantity}`);
    reply.header("PAYMENT-RESPONSE", b64json({ success: true, transaction: sig, network: SOLANA.network, ...(payer ? { payer } : {}) }));
    reply.header("Access-Control-Expose-Headers", "PAYMENT-REQUIRED, PAYMENT-RESPONSE");
    return {
      productId: String(product.id),
      verified_in_stock: product.quantity > 0,
      quantity: product.quantity,
      price: { amount: tetri(product.price), currency: "GEL" },
      checked_at: new Date().toISOString(),
    };
  });
};
