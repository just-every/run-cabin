<!-- Generated from agent-surface.json by node scripts/agent-catalogue.mjs. -->

## Connect to Cabin

The MCP endpoint is `/mcp`. Use its protected-resource metadata to find the authorization server, then connect with an admitted Business bearer token. [Company agent access](/docs/company-agent-door) explains pairing, consent and review.

Cabin’s specialist is a rental operations coordinator. Access follows company policy and the sponsor’s current native role. Each tool runs the command a person’s screen runs; company policy decides which calls wait for a person.

## Tools

| Tool | Scope | Effect | Data classes | Contract clauses |
| --- | --- | --- | --- | --- |
| `cabin.workspace.snapshot` | `records:read` | Read | standard | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.records.list` | `records:read` | Read | standard, sensitive | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.records.read` | `records:read` | Read | standard, sensitive | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.calendar.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, SYNC-001 |
| `cabin.work.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, CONTROL-001, OPS-001 |
| `cabin.statements.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, CONTROL-001, FIN-004 |
| `cabin.settings.read` | `records:read` | Read | standard | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.homes.save` | `records:write` | Change records | standard, commitment, access | CONTROL-002, AUTH-002 |
| `cabin.arrivals.save` | `records:write` | Change records | standard | CONTROL-002, OPS-001 |
| `cabin.listings.save` | `records:write` | Change records | standard, external | CONTROL-002, RES-004 |
| `cabin.rates.save` | `records:write` | Change records | standard, external | CONTROL-002, PRICE-003 |
| `cabin.rates.remove` | `records:write` | Change records | standard, external | CONTROL-002, PRICE-003 |
| `cabin.messages.schedule` | `records:write` | Change records | standard, external | CONTROL-002, MESSAGE-003 |
| `cabin.refunds.prepare` | `records:write` | Change records | standard | CONTROL-002, PAY-003 |
| `cabin.refunds.issue` | `money:write` | Move guest money | money | CONTROL-002, PAY-003 |
| `cabin.deposits.charge` | `money:write` | Move guest money | money | CONTROL-002, PAY-003 |
| `cabin.deposits.release` | `money:write` | Move guest money | money | CONTROL-002, PAY-003 |
| `cabin.deposits.keep` | `records:write` | Change records | standard | CONTROL-002, PAY-003 |
| `cabin.stays.charge_late` | `money:write` | Move guest money | money | CONTROL-002, PAY-003 |
| `cabin.stays.record_return` | `records:write` | Change records | standard | CONTROL-002, MESSAGE-003 |
| `cabin.ledger.setup` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.ledger.enter` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.ledger.correct` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.payouts.import` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.payouts.match` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.statements.close` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.statements.send` | `records:write` | Change records | external, commitment | CONTROL-002, FIN-004 |
| `cabin.owner_payments.record` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |
| `cabin.owner_payments.returned` | `records:write` | Change records | standard | CONTROL-002, FIN-004 |

## Resources

- `cabin://homes/{id}`
- `cabin://people/{id}`
- `cabin://stays/{id}`
- `cabin://guests/{id}`
- `cabin://tasks/{id}`
- `cabin://readiness/{id}`
- `cabin://statements/{id}`
- `cabin://cases/{id}`
- `cabin://calendars/{id}`
- `cabin://turnovers/{id}`
- `cabin://arrivals/{id}`
- `cabin://payouts/{id}`
- `cabin://listings/{id}`
- `cabin://payments/{id}`
- `cabin://journals/{id}`
