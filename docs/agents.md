<!-- Generated from agent-surface.json by node scripts/agent-catalogue.mjs. -->

## Connect to Cabin

The MCP endpoint is `/mcp`. Use its protected-resource metadata to find the authorization server, then connect with an admitted Business bearer token. [Company agent access](/docs/company-agent-door) explains pairing, consent and review.

Cabin’s specialist is a rental operations coordinator. Access follows company policy and the sponsor’s current native role. Drafts that affect operations go through native approval.

## Tools

| Tool | Scope | Effect | Data classes | Contract clauses |
| --- | --- | --- | --- | --- |
| `cabin.workspace.snapshot` | `records:read` | Read | standard | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.records.list` | `records:read` | Read | standard, sensitive | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.records.read` | `records:read` | Read | standard, sensitive | CONTROL-002, AUTH-002, AUDIT-001 |
| `cabin.calendar.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, SYNC-001 |
| `cabin.work.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, CONTROL-001, OPS-001 |
| `cabin.statements.prepare` | `drafts:write` | Prepare draft | standard | CONTROL-002, CONTROL-001, FIN-004 |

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
