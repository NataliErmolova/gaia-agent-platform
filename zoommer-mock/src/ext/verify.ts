// [EXTENSION] Independent payment verification: Zoommer re-reads the PSP / chain itself and never
// trusts what the caller says about the money.

import * as flitt from "../lib/flitt.ts";
import { getTx, received } from "../lib/solana.ts";
import { SOLANA } from "../ucp/profile.ts";
import { ExtError } from "./common.ts";

export interface Verified {
  rail: "flitt" | "solana";
  pspReference: string;
  amountTetri: number;
  detail: Record<string, unknown>;
}

const notVerified = (reason: string, extra: Record<string, unknown> = {}) => new ExtError(422, "PAYMENT_NOT_VERIFIED", reason, { reason, ...extra });

/** Flitt status/order_id: signed response, approved (a preauth hold is approved + capture_status hold), exact amount, GEL. */
export async function verifyFlittPayment(orderId: string, expectedTetri: number): Promise<Verified> {
  let r: flitt.FlittResponse;
  try {
    r = await flitt.status(orderId);
  } catch (e) {
    throw new ExtError(502, "PSP_UNREACHABLE", `Flitt status failed: ${(e as Error).message}`);
  }
  if (r.response_status !== "success") throw notVerified(`Flitt: ${r.error_message ?? "order not found"}`, { flitt_error_code: r.error_code ?? null });
  if (!flitt.verify(r)) throw notVerified("Flitt status response signature is invalid");
  if (r.order_status !== "approved") throw notVerified(`Flitt order_status is ${r.order_status}, expected approved`, { order_status: r.order_status });
  if (Number(r.amount) !== expectedTetri || r.currency !== "GEL") {
    throw notVerified(`Flitt amount ${r.amount} ${r.currency} != order total ${expectedTetri} GEL`, { flitt_amount: Number(r.amount), expected: expectedTetri });
  }
  return {
    rail: "flitt",
    pspReference: orderId,
    amountTetri: expectedTetri,
    detail: { order_status: r.order_status, capture_status: r.capture_status ?? null, masked_card: r.masked_card ?? null, payment_id: r.payment_id ?? null },
  };
}

/** Flitt refund: the same Flitt order is reversed (or has a reversal amount >= the refund). */
export async function verifyFlittRefund(orderId: string, refundTetri: number): Promise<Record<string, unknown>> {
  const r = await flitt.status(orderId);
  if (r.response_status !== "success") throw notVerified(`Flitt: ${r.error_message ?? "order not found"}`);
  if (!flitt.verify(r)) throw notVerified("Flitt status response signature is invalid");
  const reversal = Number(r.reversal_amount ?? 0);
  if (r.order_status !== "reversed" && !(reversal >= refundTetri)) {
    throw notVerified(`Flitt order_status is ${r.order_status} (reversal_amount ${reversal}); no refund of ${refundTetri} found`, { order_status: r.order_status });
  }
  return { order_status: r.order_status, reversal_amount: reversal };
}

/** Solana devnet: confirmed, no error, escrow or merchant received exactly `expectedRaw` of the tGEL mint. */
export async function verifySolanaPayment(signature: string, expectedRaw: number): Promise<Verified> {
  let tx;
  try {
    tx = await getTx(signature);
  } catch (e) {
    const msg = (e as Error).message;
    if (/base58/.test(msg)) throw notVerified(msg);
    throw new ExtError(502, "CHAIN_UNREACHABLE", `Solana RPC failed: ${msg}`);
  }
  if (!tx) throw notVerified("transaction not found at commitment confirmed");
  if (tx.err) throw notVerified("transaction failed on chain", { err: tx.err });
  const toEscrow = received(tx, SOLANA.mint, SOLANA.escrow);
  const toMerchant = received(tx, SOLANA.mint, SOLANA.merchant);
  const want = BigInt(expectedRaw);
  const receiver = toEscrow === want ? SOLANA.escrow : toMerchant === want ? SOLANA.merchant : null;
  if (!receiver) {
    throw notVerified(`escrow received ${toEscrow}, merchant received ${toMerchant}; expected exactly ${want} raw units of ${SOLANA.mint}`, {
      escrow_delta: Number(toEscrow),
      merchant_delta: Number(toMerchant),
      expected: expectedRaw,
    });
  }
  return { rail: "solana", pspReference: signature, amountTetri: expectedRaw, detail: { receiver, slot: tx.slot, block_time: tx.blockTime } };
}

/** Solana refund: confirmed tx with no error that moves >= amount of the mint OUT of escrow or merchant. */
export async function verifySolanaRefund(signature: string, refundRaw: number): Promise<Record<string, unknown>> {
  const tx = await getTx(signature);
  if (!tx) throw notVerified("refund transaction not found at commitment confirmed");
  if (tx.err) throw notVerified("refund transaction failed on chain");
  const out = -(received(tx, SOLANA.mint, SOLANA.escrow) + received(tx, SOLANA.mint, SOLANA.merchant));
  if (out < BigInt(refundRaw)) throw notVerified(`escrow/merchant sent ${out} raw units, refund claims ${refundRaw}`);
  return { slot: tx.slot, outflow: Number(out) };
}
