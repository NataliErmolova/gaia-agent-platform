# Solana devnet proof (real transactions)

Run 2026-12-06T02:45:14.714Z by `node scripts/e2e-solana.js`. Token: tGEL `9WUQzaBF7nebQ71GVwcCZMJfPpt9dXuXhyv4WVZgUuGn` (2 decimals, devnet).
Wallets: user `3bzwZcYXtZHbA9zBnEtNhr5vCB5aC7fYcfWeEHVn3eFC`, session/agent `GNkLMa33eKApU3N8krbgTbThDPQ3vW7bmCicYJqjvtAY`, escrow `J4mygxeK67wMDQELy9L8ssJsaDySnTm9Q92gDVvi1hnR`, Zoommer `CqZnJkXS75RYVQTNqDAoP6rN7xCWdF5MQ9FRCSqeDU7F`.

- escrow hold (AP2 memo): https://explorer.solana.com/tx/pk9Eeax4KzCDTNtiV2A12rqXKgFpZQ8KskUNo9eYM6mr7yJJpiSKMzcanJdmYQiPpBJefbZ5eAMbMWePEYpAtXS?cluster=devnet
- escrow capture: https://explorer.solana.com/tx/2YKwJoMZG1bxsHdqDMb85nBv63eckfWLp2AeuLwkaYkUHGsbh6VpRdMvBYYCogkYQUMPE1TWY5vS3zYbbAJaQGZj?cluster=devnet
- escrow hold 2: https://explorer.solana.com/tx/5r9SXRj12A1R1ShwSqWypEozWEDbQRvseyexDjNW27CQuuATEvLqYHLbtDNTGWfFLnHo16PmkEDCwfSSq8G4TMXE?cluster=devnet
- escrow refund: https://explorer.solana.com/tx/5LcfyzUq6uZjkNe3H3iSSxYet8t1f4csF6oQ8rW9MsbzJrxpP5V4X3cTP9uwVaLf9XBbsSRW8n6RL55nVM9vQXXU?cluster=devnet
- x402 micro-fee: https://explorer.solana.com/tx/K94Bo815m32d5Fxtt7nkzxqMRS8K3hJ6oYdVGWL1GKNVCXwMydbPtkBAQmkmUurJY3H4j3135ge5rYn5gm5RnG8?cluster=devnet

The UI end-to-end run (data/e2e-ui/results.md) adds the purchase / refund / x402 links from the chat flows.

## From the final UI run (real AP2 mandate memos)

The rail test above uses a fixed placeholder memo (`ap2:aaaa…`). These transactions come from the UI flow, where the memo is
the real AP2 transaction id of the payment (`ap2:wjHKXG0LvGs6sQtBjposkwYHc6CzXVESq3hRF61TAkQ` = `ap2:` + the first 43 characters of `wjHKXG0LvGs6sQtBjposkwYHc6CzXVESq3hRF61TAkQ`),
read back from devnet by `e2e-ui.js`:
- x402 fee paid by the assistant: https://explorer.solana.com/tx/5hYudEsRVry2ZabfAPby6puwtNFutt3gavL3ts6UELggW4aVWZ3nf4sTEKbjbpAviHyZu3dtP1J1cctSvG5baxKs?cluster=devnet
- USB-C cable into escrow, AP2 memo: https://explorer.solana.com/tx/5b319SB7UcaFp9a4eAQhcRYwoyQ97k9BjnGEiPejFyidKGgP1e7qmGnzrJ2NbwPqZ63RHfgWJninwnYJ313WA8t4?cluster=devnet
- refund from escrow after the damage claim: https://explorer.solana.com/tx/56TJ9NMa1nSFzHY4Gh1SinS4oavcs8DFKyNSTjukWvV4yPL3MDzWtNAvP6sh7FWMSHt4yx1D9g3q5j6G7ZJezEFt?cluster=devnet
- session wallet capped to the mandate: https://explorer.solana.com/tx/4j8856c8iTJV5Xg8KnNmigDfbhzU4bsdb5JR1fu7SscY3S9nSFT6z6Cavw8Rq4wqAogHABAfeKo197YsFuocwKcs?cluster=devnet
- session wallet emptied back to the user on revoke: https://explorer.solana.com/tx/3XXVxCNG5mvdQQ8W8ZdX76f1VSWC9cfst5hNxwXpsgrM9ZwuXsLAa3zsZ7au2JgHx58Ksz9CKysanJP99eH7S5E6?cluster=devnet

From the final e2e-agent run (`data/evidence/e2e-agent.log`):
- escrow released to Zoommer after delivery, no claim: https://explorer.solana.com/tx/3bArnF4HugEfQNC7zGDAPN3CbeD3CXamHYRHx8XQUGypUKGD3BMwMXqKgQD5D6nJ5Vyp2X9Erv2tuF7yTryPLPL8?cluster=devnet
- session wallet emptied on revoke: https://explorer.solana.com/tx/4ZeHUvRHqQhQCBBd5JTyevYFzxb5rCAhWUxPTv9d2vqRv2PeUDUWdwxoieZiQZwNHJ1nLv4TZGhaVN7ceFBkBGZe?cluster=devnet
