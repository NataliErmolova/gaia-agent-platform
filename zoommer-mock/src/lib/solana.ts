// Solana devnet reads over plain JSON-RPC (no SDK). Used to verify agent payments independently:
// the tx must exist, be confirmed, have no error, and move the expected SPL amount to the expected owner.

import { config } from "../config.ts";

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface TokenDelta {
  mint: string;
  owner: string;
  /** raw units (for tGEL with 2 decimals: tetri) */
  delta: bigint;
}

export interface SolanaTx {
  signature: string;
  slot: number;
  blockTime: number | null;
  err: unknown;
  deltas: TokenDelta[];
}

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(config.solanaRpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Solana RPC HTTP ${r.status}`);
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(`Solana RPC: ${j.error.message}`);
  return j.result as T;
}

/** getTransaction at commitment "confirmed"; null when the cluster does not know it (yet). */
export async function getTx(signature: string): Promise<SolanaTx | null> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) throw new Error("not a base58 transaction signature");
  const res = await rpc<{
    slot: number;
    blockTime: number | null;
    meta: { err: unknown; preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] } | null;
  } | null>("getTransaction", [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]);
  if (!res || !res.meta) return null;
  const pre = new Map((res.meta.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
  const post = res.meta.postTokenBalances ?? [];
  const seen = new Set<number>();
  const deltas: TokenDelta[] = [];
  for (const b of post) {
    seen.add(b.accountIndex);
    const before = pre.get(b.accountIndex);
    deltas.push({ mint: b.mint, owner: b.owner ?? "", delta: BigInt(b.uiTokenAmount.amount) - BigInt(before?.uiTokenAmount.amount ?? "0") });
  }
  for (const [idx, b] of pre) if (!seen.has(idx)) deltas.push({ mint: b.mint, owner: b.owner ?? "", delta: -BigInt(b.uiTokenAmount.amount) });
  return { signature, slot: res.slot, blockTime: res.blockTime, err: res.meta.err, deltas };
}

/** Sum of the mint's balance change across accounts owned by `owner` in this tx. */
export function received(tx: SolanaTx, mint: string, owner: string): bigint {
  return tx.deltas.filter((d) => d.mint === mint && d.owner === owner).reduce((a, d) => a + d.delta, 0n);
}
