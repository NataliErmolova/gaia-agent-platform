// Creates devnet wallets (user, agent session, merchant), a test "tGEL" SPL token, funds them. Idempotent.
import fs from 'fs';
import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token';
const RPC = process.env.SOLANA_RPC || 'https://api.devnet.solana.com';
const c = new Connection(RPC, 'confirmed');
const F = 'data/solana.json';
const s = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {};
const kp = n => s[n] ? Keypair.fromSecretKey(Uint8Array.from(s[n])) : (s[n] = Array.from(Keypair.generate().secretKey), Keypair.fromSecretKey(Uint8Array.from(s[n])));
const user = kp('user'), agent = kp('agent'), merchant = kp('merchant'), escrow = kp('escrow');
fs.writeFileSync(F, JSON.stringify(s)); fs.chmodSync(F, 0o600);
const bal = async k => (await c.getBalance(k.publicKey)) / LAMPORTS_PER_SOL;
console.log('user', user.publicKey.toBase58(), await bal(user));
if (await bal(user) < 0.5) {
  try { const sig = await c.requestAirdrop(user.publicKey, LAMPORTS_PER_SOL); await c.confirmTransaction(sig); console.log('airdrop ok', sig); }
  catch (e) { console.log('AIRDROP FAILED — fund', user.publicKey.toBase58(), 'at https://faucet.solana.com :', e.message); process.exit(2); }
}
for (const k of [agent, merchant, escrow]) if (await bal(k) < 0.05)
  console.log('fund', (await sendAndConfirmTransaction(c, new Transaction().add(SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: k.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL })), [user])));
if (!s.mint) { s.mint = (await createMint(c, user, user.publicKey, null, 2)).toBase58(); fs.writeFileSync(F, JSON.stringify(s)); }
const { PublicKey } = await import('@solana/web3.js'); const mint = new PublicKey(s.mint);
const ua = await getOrCreateAssociatedTokenAccount(c, user, mint, user.publicKey);
await getOrCreateAssociatedTokenAccount(c, user, mint, merchant.publicKey);
await getOrCreateAssociatedTokenAccount(c, user, mint, agent.publicKey);
await getOrCreateAssociatedTokenAccount(c, user, mint, escrow.publicKey);
if (Number(ua.amount) < 100000) await mintTo(c, user, mint, ua.address, user, 1_000_000); // 10,000.00 tGEL
console.log(JSON.stringify({ user: user.publicKey.toBase58(), agent: agent.publicKey.toBase58(), merchant: merchant.publicKey.toBase58(), mint: s.mint }));
