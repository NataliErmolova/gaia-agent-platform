import * as f from '../src/flitt.js';
const id = 'gaia-ztac-test-' + Date.now();
const r = await f.checkoutUrl({ order_id: id, order_desc: 'test', amount: 100, required_rectoken: 'Y' });
console.log(r); console.log(await f.status(id));
