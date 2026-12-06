// Solana devnet rail: agent session wallet (capped: only what the user funded) pays merchant in tGEL (test SPL token),
// with an SPL Memo carrying the AP2 mandate hash. Refunds go merchant -> user.
import fs from 'fs';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, createTransferCheckedInstruction, getAccount } from '@solana/spl-token';
const RPC = process.env.SOLANA_RPC || 'https://api.devnet.solana.com';
import bs58 from 'bs58';
// The public devnet RPC rate-limits (HTTP 429). A transient RPC error is "unknown", never "did not happen": retry with
// backoff, and let callers keep an unknown result separate from a failure.
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const transient = e => /429|too many|fetch failed|econn|etimedout|socket|50[234]|timeout/i.test(String(e?.message || e));
export async function rpc(fn, tries = 8) { let d = 1500; for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (!transient(e) || i >= tries - 1) throw e; await sleep(d); d = Math.min(d * 2, 12000); } } }
// rpc() below does the backoff; web3.js's own 429 retry would double the load on the public devnet RPC
export const conn = new Connection(RPC, { commitment: 'confirmed', disableRetryOnRateLimit: true });
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const S = () => JSON.parse(fs.readFileSync(new URL('../data/solana.json', import.meta.url)));
const kp = n => Keypair.fromSecretKey(Uint8Array.from(S()[n]));
export const ready = () => { try { return !!S().mint; } catch { return false; } };
export const mint = () => new PublicKey(S().mint);
export const pub = n => kp(n).publicKey.toBase58();
export const explorer = sig => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
// No token account yet = 0. Any other error (RPC down) throws: an unknown balance must never read as an empty wallet.
export async function balance(n) { try { return Number((await rpc(() => getAccount(conn, getAssociatedTokenAddressSync(mint(), kp(n).publicKey)))).amount) / 100; } catch (e) { if (/TokenAccountNotFound/.test(e?.name || e?.constructor?.name || '')) return 0; throw e; } }
export async function transfer(from, toPub, amountMinor, memo) {
  const f = kp(from), to = new PublicKey(toPub), m = mint();
  const tx = new Transaction().add(
    createTransferCheckedInstruction(getAssociatedTokenAddressSync(m, f.publicKey), m, getAssociatedTokenAddressSync(m, to), f.publicKey, amountMinor, 2),
    new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from(memo) }));
  tx.feePayer = f.publicKey; tx.recentBlockhash = (await rpc(() => conn.getLatestBlockhash())).blockhash; tx.sign(f);
  const sig = bs58.encode(tx.signature), raw = tx.serialize();
  // resending the same signed transaction is idempotent (same signature); "already processed" means it landed
  try { await rpc(() => conn.sendRawTransaction(raw).catch(e => { if (/already (been )?processed/i.test(e.message)) return sig; throw e; })); }
  catch (e) { e.sig = sig; throw e; }   // keep the signature: a transient send error may still have landed
  return sig;
}
// Payment verification: finalized/confirmed on chain, no error, and the token balances moved as expected.
// Definite "no" only for a malformed signature, an error recorded on chain, or a wrong amount. Any RPC error (429, "node
// is behind", timeouts …) is UNKNOWN: money may have moved, so callers never treat it as "did not land".
export async function verify(sig, toPub, amountMinor) {
  try { if (bs58.decode(String(sig)).length !== 64) throw 0; } catch { return { ok: false, reason: 'invalid signature (not a transaction signature)' }; }
  try { return await verifyInner(sig, toPub, amountMinor); }
  catch (e) { return { ok: false, unknown: true, reason: 'RPC error, not verified yet: ' + String(e?.message || e).slice(0, 80) }; }
}
// Every transaction touching a wallet's token account since a time (for the rail reconciliation).
export async function signaturesFor(n, sinceIso) {
  const ata = getAssociatedTokenAddressSync(mint(), kp(n).publicKey); const t = Date.parse(sinceIso) / 1000;
  const out = []; let before;
  for (;;) { const page = await rpc(() => conn.getSignaturesForAddress(ata, { before, limit: 200 }));
    for (const s of page) { if (s.blockTime == null) { out.push(s); continue; } if (s.blockTime < t) return out; out.push(s); }   // no blockTime yet = very recent: keep it
    if (page.length < 200) return out; before = page.at(-1).signature; }
}
async function verifyInner(sig, toPub, amountMinor) {
  for (let i = 0; i < 30; i++) {
    const st = (await rpc(() => conn.getSignatureStatuses([sig], { searchTransactionHistory: true }))).value[0];   // history: re-checks run minutes later, past the recent-status cache
    if (st?.err) return { ok: false, reason: 'tx failed on chain', status: st };
    if (st && ['confirmed', 'finalized'].includes(st.confirmationStatus)) {
      const tx = await rpc(() => conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }));
      if (!tx?.meta) { await new Promise(r => setTimeout(r, 1000)); continue; }   // status says confirmed, tx not served yet: keep polling
      const owner = toPub, m = mint().toBase58();
      const b = arr => Number((arr || []).find(x => x.owner === owner && x.mint === m)?.uiTokenAmount.amount || 0);
      const got = b(tx.meta.postTokenBalances) - b(tx.meta.preTokenBalances);
      return got === amountMinor ? { ok: true, slot: tx.slot, received: got } : { ok: false, reason: `merchant received ${got}, expected ${amountMinor}` };
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return { ok: false, unknown: true, reason: 'not confirmed in 30s' };
}
