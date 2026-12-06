// The user funds the agent's session wallet with a capped allowance (default 500 tGEL). That cap is the on-chain spending limit.
import * as sol from '../src/solana.js';
const amt = Math.round((+process.argv[2] || 500) * 100);
const sig = await sol.transfer('user', sol.pub('agent'), amt, 'fund-agent-session');
console.log(await sol.verify(sig, sol.pub('agent'), amt), sol.explorer(sig), 'agent balance', await sol.balance('agent'));
