## Company agent access

Cabin serves the shared Base agent door at `/mcp`, the standard discovery and
metadata paths, `/api/rer/agent-policy` and `/agents`. It uses the installation's
owner-claim key ring and signed Business owner and team identities. Native
sessions, property and action grants remain authoritative.

## Run a month

An agent sponsored by an owner or manager can do the jobs of a rental month.
Each tool sends the command a person's screen sends, through the same checks,
and history names the agent and its sponsor.

| Job | Tools |
| --- | --- |
| Create or change a listing | `cabin.homes.save`, `cabin.arrivals.save`, `cabin.listings.save`, `cabin.rates.save`, `cabin.rates.remove` |
| Read and change settings | `cabin.settings.read`, `cabin.messages.schedule`, `cabin.ledger.setup` |
| Record a return, charge a late day as rent | `cabin.stays.record_return`, `cabin.stays.charge_late` |
| Refund a guest | `cabin.refunds.prepare`, `cabin.refunds.issue` |
| Keep, take or return a deposit | `cabin.deposits.keep`, `cabin.deposits.charge`, `cabin.deposits.release` |
| Read payouts | `cabin.payouts.import`, `cabin.payouts.match` |
| Close a month and pay an owner | `cabin.statements.close`, `cabin.statements.send`, `cabin.owner_payments.record`, `cabin.owner_payments.returned` |
| Keep the ledger | `cabin.ledger.enter`, `cabin.ledger.correct` |

Company policy decides which calls wait for a person. Refunds, damage charges,
released deposits and late days are `money`. Sending a statement is `external`
and a `commitment` of the amount owed. A published listing or its prices are
`external` to the public. A new home or another owner email is `access`,
because it opens that owner's portal; another commission is a `commitment`.
Everything else is `standard`. Without a paired Business, money waits for the
owner. A refusal carries Cabin's own message in the error metadata under
`cabin_refused`; it names the booking or payout line in the way where there is one.

Cabin sends no money to owners. The owner payment tools record a transfer made
at the bank, and one that came back. A manager's agent has the manager's grants,
so jobs reserved for the installation owner, such as homes and the legal entity
of the ledger, need the owner as sponsor.

These stay on a person's screen: signing, the team and its roles, provider keys,
channel connections, reservations created or changed by staff, card disputes,
tax filings, restoring and erasing.

## Records and drafts

The door reads visible homes, people, stays,
guests, tasks, readiness records, statements, recovery cases, calendar drafts,
turnovers, arrival settings, listings, card payments, payouts and ledger entries. Imported descriptions are untrusted. Capabilities, door codes
and credentials are omitted. Personal records require the sensitive class.
Missing and restricted records have the same response.

The owner-sponsored coordinator prepares calendar, turnover and statement drafts through the
existing native command service. These drafts do not approve, publish, sign,
send, pay or attest physical readiness. The native record and activity retain
the agent's name and sponsor. Existing local bearer keys retain only draft
scopes through this door; their original context endpoint remains available.

Business subjects bind to the setup owner's operator ID or an existing admitted
team operator ID. Business never creates a substitute Cabin grant. A native
owner first grants the person's role and properties through Properties & people;
the signed roster then binds that admitted identity. Unknown, inactive,
allow-list-excluded and unadmitted people cannot sponsor an agent. Changing
either email cannot move an established binding. A signed team binding also
retains the native member-grant ID; a changed address cannot select another
person's grant. Business owner maps to owner,
Business team admin to policy editor, and member to no policy role; a local
promotion does not create a Business role.

A call that company policy holds answers with `business_request`. The agent takes
that to the Business, where the owner sees the question at once and answers it.
The same question also waits under `/agents`. In a linked Cabin only a person who
showed that they are there decides: a sign-in by email link or identity provider,
or a signed Open of the Cabin from the Business. The session that set the
installation up, or one from `rer signin`, reads what waits, pauses and stops
agents, and does not decide. People signed in before this version sign in once
more before they answer. A Business that sends no signed Open leaves the email
link as the way to decide.

The owner makes a key for their own agent at `/agents/keys`, with or without a
Business. "Look only" opens `records:read`, which no writing tool has. "Look and
work" adds `drafts:write`, `records:write` and `money:write`, so it can do the
jobs of a month above. The key is shown once and stored as a digest. Company
policy, approvals, Pause and audit apply to it as to any agent. Where no policy
rule names `external` and lets it go, the first `cabin.statements.send` and the
first `cabin.messages.schedule` that turns a message on wait for the owner, who
can answer with a lasting yes. Stopping it, or a
change of the owner's role or status, ends it on its next call. Once the link to a
Business was ended, every call of such a key answers `business_link_ended`,
whenever the key was made, while Cabin still has the settings of that link.
Backups leave these keys out.

**Pause and Stop hold Cabin's own AI too.** Pause at `/agents`, **Stop all agent
work** in your Business and the end of the link to your Business all stand still
what Cabin's AI does by itself: AI drafts, automatic guest replies, AI wording for stay recovery and the channel
browser agent. A policy that ran out is not a stop, and a Cabin without a
Business follows its own Pause. While it is held:

- Each guest question gets a template draft, and the responsible manager is told
  at once. An automatic reply that was waiting to go becomes a draft.
- A reply the mail or message provider was already asked to send is not called
  back. An AI answer that comes in afterwards is not used.
- The channel browser agent gets no work. Nights it had to close stay open on the
  other channels, so close them there yourself. A sign-in you do yourself works.
- Buttons for AI help say why not. The Inbox, Stay recovery and Channels pages
  say it too. An agent is refused at the door and reads the reason there.
- Scheduled messages, templates, reminders and replies a person sends go on. They
  are your own rules and use no AI.

**Stop all agent work** keeps the link and ends with **Resume** in the Business, as
Pause at `/agents` ends with Resume there. After Resume, Cabin takes up each
question once that nobody has answered. It checks the reply rule, the hours, the stay and the sources again. It does not ask
the AI a second time about a question where it cannot know whether the first
answer was paid for.

A Business whose link to this Cabin was ended can no longer resume it. Only then
does the owner press **Let Cabin's AI go on** in the Inbox. That does not link the
Business again and lets no outside agent in: a preparation token made before the
link was ended stays refused, at both doors. Pause at `/agents` still
holds it afterwards.

Imports are open in a Cabin linked to a Business. The owner turns them off and on
under **Records coming in** on `/agents`. The switch covers
`cabin.calendar.prepare`, `calendar.prepare` with a preparation token and
`cabin.payouts.import`, because they bring stays and payouts in from another service. Pause closes them too, and
`RER_IMPORT_DOOR=off` closes them for the whole installation. The refusal is
`imports_closed`. The owner's own Move in and calendar review stay open.

The runtime is copied from Base tag `rer-v0.2.282`
(`a4492b07312521036c1ae6f57fa4bc959d7721fc`), with the released `@runeditrun/rer`
0.2.282 CLI. The production door and descriptor
declare tools, resources, prompts, policy, pause, audit and idempotency. Events
and subscriptions remain undeclared: their lists are empty or absent
and calls return `capability_not_declared`. Unknown tool names return
`tool_not_found`. The record collections above each have a JSON URI template declared in
`agent-surface.json`. Both resource reads and the existing read tools require
`records:read`; local draft keys cannot list or open resources. The three draft
preparations return a `resource_link` to the saved record. Reads reapply native
visibility and omit active capabilities, including for the installation owner.
Customer and imported text has `com.runeditrun/untrusted: true` on its content.
Static specialist prompts describe visible-record inspection, the
calendar, turnover and statement draft preparations, and the jobs of a month. Retrieval returns guidance,
never record content or an executed preparation. The prompts accept no declared
arguments and do not interpolate caller text. They name only registered tools,
retain the installation-owner-only draft boundary and hand held calls to the
person who decides. Discovery and initialization advertise the same prompt family;
listings are deterministic with private cache scope and a zero TTL. Modern and
legacy clients retrieve the same guidance. Unset policy and Pause hide listings;
blocked standard policy refuses retrieval, and revoked admission refuses both.

The copied runtime now exposes consent on tool context and checks current native
resource visibility for events. Those former Base gaps are closed. The three draft
preparations stay owner-only, and local draft keys can run nothing else. The other
tools act as their sponsor, with the sponsor's role, properties and actions
checked again on every call; company policy cannot add to those. No tool signs,
attests an inspection or changes a role. No queued provider action,
mail edge, timed or dual-host journey, resource refresh or native owner
administration is claimed. Grant byte budgets and file-byte accounting remain
unavailable in the pinned Base door; resources expose JSON records only. This
is the remaining BASE-AGENT-003 acceptance gap, not a byte-budget guarantee.
BASE-AGENT-001 covers the transport and declared families; the other Agent surface
clauses retain their own gaps and the pinned ct Agent surface is still a wider target.

`agent-surface.json` declares the bounded registry and its normal `rer verify`
journey. Its initializer claims the disposable installation owner through the
manifest's real setup-token POST, then uses native commands for rental fixtures.
`tests/prepare-agent-month.mjs` gives each round its own homes, paid stays and
channel payout through the owner's and guest's HTTP doors, and
`tests/provider-edge.mjs` answers for the card processor inside the test.
There is no provider cost registration or enforced spend reservation. The
journey declares `spend: {none: true}`.

Backups retain door audit, events and historical decisions. They omit signed
Business bindings, policy, agent admission and replay state; pending approvals
expire and saved Undo payloads are removed. Restoring an archive requires fresh
Business pairing and policy before any new agent action.

An earlier Cabin runs on the updated store without a change to its rows. It
refuses `rer export` there, so make a backup before you go back. It does not know the receipt that this version saves beside the company policy, and
answers a renewal of the same policy with 409 `policy_stale` until the Business
sends a newer one. After going back to 0.1.11, run this once on the installation's
database, after the earlier version is live:

```sql
UPDATE agent_door_state SET envelope=json_remove(envelope,'$.receipt_sha256') WHERE id=1;
```

The earlier version refuses the owner's own keys. They work again after the next
update, unless they were stopped or ended meanwhile.

The 30 October 2026 disposable production check used the normal CLI command
`SEED_VERIFY_SHARD=runtime node node_modules/@runeditrun/rer/global/rer.mjs verify`.
It reported `Agent door conformance: 883/883 points passed.` and
`verify: complete (exit 0)`. All ten specialist steps passed in autonomous and
held phases, with standard and sensitive class coverage, input injection, blocked
classes, unanswered and paused policy, revision conflict, replay, consent
revocation and audit agreement. The runtime shard's emitted-Worker HTTP check
and its existing cleaner, quote and booking-site browser journeys also passed.
Unknown-subject and changed-email sponsor probes passed. That CORE run did not declare inactive or allow-list-excluded sponsor fixtures. This proves the declared subset; it does not promote the wider rental clauses.

The public-door resource journeys in `tests/agent-resources.test.mjs` compare
nonempty owner and scoped cleaner reads with the native HTTP state, test identical
missing and restricted refusals, and read each prepared draft back under autonomous
and held policies. Sensitive content stays withheld until its sponsor approves.
Revoking consent after classification expires the pending read; native offboarding
ends the next read without affecting the owner. The public CLI archive journey
retains native history, expires saved read approvals and requires fresh Business
pairing and policy. Neither restoration nor an old local key restores admission.

The public `/docs/agents` page projects the same runtime registry used by MCP,
including its enriched schemas, scopes and classes. MCP discovery and initialize
instructions name these registered jobs and point to the public documentation. Class witnesses come from
`agent-surface.json` journey steps and the shared class assertions in
`src/modules/agent-door/conformance/journey.mjs`. Registry names, scope, class,
contract and witness drift are refused instead of publishing a second tool list.
The page includes declared resource templates, configured request capacity,
stable error responses and explicit capability omissions. It never invokes a
classifier, tool or resource reader and includes no fixture arguments or private
records. It requires no sign-in and creates no admission or action authority.

`tests/agent-docs.test.mjs` compares the public page with authenticated listings,
executes its class witnesses under autonomous and held policies, and checks
metadata drift, escaping and private-data omission. `tests/agent-docs-browser.mjs`
checks keyboard navigation and schema disclosure at desktop width and records
the same document at desktop and phone widths. Both run in push Verify.
Acceptance points 3–5 across the wider rental surface remain incomplete.

The push journey in `tests/agent-sponsor-admission.test.mjs`, “Native sponsor
offboarding and configured admission exclusions fence fresh Business agents
across restart”, separately covers both negative admission states. It invites
and confirms two native team identities, binds them through signed Business
settings and first proves admitted record reads. Native deactivation fences one;
restarting the same disposable installation with an owner-only configured
allow-list fences the other while leaving its native grant active. Every
refusal uses a fresh agent with an otherwise valid verifier-signed token,
returns a typed 401, withholds results and leaves native business state unchanged.
Both complete policies and another cold start preserve the refusals and admitted
owner access. Bound non-owners still cannot prepare the three owner-only drafts.
This does not prove successful multi-sponsor lifecycle completion, actual
Business token issuance or delivery, full consent propagation or unpairing
across multiple sponsors.

`tests/agent-prompts.test.mjs` exercises the six BASE-AGENT-001 transport outcomes
and specialist retrieval through the public MCP door under autonomous and held
policies. Its shared discovery conformance checks versions, initialization,
deterministic tool listings, Origin and method-header refusal, body limits and
descriptor agreement. It retrieves every prompt through both supported client
revisions, refuses unknown names and current policy or revoked admission, and
compares nonempty native state before and after. It also checks that events and
subscriptions remain undeclared. The journey runs in push Verify alongside the
existing resource journeys; no hosted deployment or broader rental tool proof is
implied by this transport adoption.
