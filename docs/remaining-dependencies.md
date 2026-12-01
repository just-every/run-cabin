# Remaining contract dependencies after sd-cabin-c17

19 October owner redirect: the host-account browser agent replaces the partner-application route for channel work. The calendar module core is implemented and locally exercised; live proof needs authorized Airbnb, Vrbo and Booking.com host accounts and listings. Reservation, message and settled-payout source-table extraction is locally exercised in sx-cabin-r2; actual authenticated layouts, browser replies and live acceptance remain subsequent work. Earlier API-only dependencies below describe the pre-redirect plan, not a new partner-account ask; see [channel-agent.md](https://github.com/just-every/run-cabin/blob/main/docs/channel-agent.md). No live-provider status is promoted by local pages.

19 October 2026. WEB-001 was selected because a complete host website and portable domain can be proven using the supplied Cloudflare, Stripe test and mail accounts. WEB-005 was next because paid extensions and arrival changes affect the original reservation, operations and owner balance. Its implemented flows are documented in [promotions.md](https://github.com/just-every/run-cabin/blob/main/docs/promotions.md), but its complete hosted financial acceptance remains partial.

Homepage rows 5 and 31 require eligible USD payout evidence; 12, 15, 16, 42 and 46 require OTA partner accounts; 17 requires channel messaging, US A2P and WhatsApp access; 26 requires live locks and channel recovery; 33 is proved by the 26 October QBO sandbox journey; 35 requires an authorized filing partner; and 14 requires pricing-provider access. None changed status. The expanded brief therefore selected CONTRACT clauses beyond those rows.

These are all remaining target/push-further clauses: **27 partial and 25 missing** (including the 19 October SYNC-011 launch route). A dependency can be unfinished product work, permissioned source evidence, another clause, or an outside account. This table does not imply that every remaining task requires an account. The round selected partial clauses; missing clauses remain separate product work.

| Clause | Status | Remaining dependency |
| --- | --- | --- |
| AUTH-002 | missing | Property-scoped roles and permission enforcement across all product doors. |
| SYNC-002 | partial | Approved Airbnb/channel-partner API grant and test listing; lifecycle, rate/restriction and acknowledgement implementation. |
| SYNC-003 | partial | Approved Vrbo/channel-partner API grant and listing; live lifecycle, rates/fees and acknowledgements. |
| SYNC-004 | partial | Booking.com connectivity partner and room/rate-plan account; lifecycle and collection-method adapters. |
| SYNC-005 | missing | OTA content publishing adapters and approved Google Vacation Rentals connectivity/listing. |
| SYNC-006 | partial | SYNC-002–004 connections; measured provider closure acknowledgement, breach handling and stop-sell. |
| SYNC-007 | partial | Live channel APIs/events; durable uncertain-write reconciliation, throttling and assigned exceptions. |
| SYNC-008 | partial | Channel inquiry/request/alteration APIs and test listings; deadlines, approvals and acknowledged outcomes. |
| SYNC-010 | missing | Multiple approved host accounts, Airbnb co-host grant and per-account mapping/revocation. |
| SYNC-011 | partial | Source-table reads, calendar actions, risk/session grants and security/terms handoff are locally exercised. Exact-approved browser replies, actual channel layouts and live host-account acceptance remain. |
| RES-004 | partial | Seasonal/rule/buffer/fee implementation and OTA restriction publication through approved channel adapters. |
| RES-005 | missing | Shared physical-capacity model and cross-listing allocation; OTA acknowledgement depends on SYNC-002–004. |
| RES-006 | missing | Staff quote revisions, expiry, optional holds and conversion through guest checkout. |
| PRICE-001 | missing | PriceLabs, Wheelhouse and Beyond accounts/adapters plus acknowledged OTA publication. |
| PRICE-002 | missing | Channel adjustments and stay-length pricing; partner APIs to publish/read back each channel’s prices. |
| PRICE-003 | missing | Shared nightly rate publisher, channel readback/drift exceptions and approved OTA accounts. |
| WEB-002 | missing | Embeddable booking engine and real external-site integration. |
| WEB-005 | partial | Complete hosted owner-statement reconciliation needs source settlement evidence for the original stays and eligible USD payout/bank evidence. The supplied Stripe account settles AUD. API channel/device acknowledgements also retain SYNC/OPS prerequisites. Paid offers, refunds, original-stay/access/work updates and export feeds are implemented and exercised. |
| PAY-001 | partial | US ACH pending/returned proof needs a US Stripe test account with ACH enabled and live-mode authority. The one authorized test-mode probe verified country US but its request schema was rejected; ACH capability is unproved. Source-backed manual receipts are implemented. See `docs/ach-probe.md`. |
| PAY-002 | partial | Native direct guest-card schedules and ct-approved consent changes have real Stripe sandbox collection/restart/failure/follow-up acceptance. PAY-005 virtual-card source intake and activation/expiry/loaded-amount execution, plus PAY-006 property-collect guest-card intake/consent, remain unavailable under their own clauses. |
| PAY-004 | missing | Licensed protection partner, merchant chargeback permissions and real evidence/case lifecycle. |
| PAY-005 | missing | Booking.com partner account with eligible virtual cards and processor authority. |
| PAY-006 | missing | Booking.com property-collect cards, PCI-safe collection and invalid-card/follow-up APIs. |
| MESSAGE-001 | partial | OTA messaging grants, US A2P registration, WhatsApp business authorization, attachments and channel inquiry actions. |
| MESSAGE-002 | missing | Team assignment, response timers, escalation and accountability implementation. |
| GUEST-002 | partial | A portal link before the door code exists (blocked stays), channel-paid payment state, phone-browser proof, guidebook files and identity re-verification on the link itself. |
| GUEST-003 | missing | Review collection/publishing and consented campaign lifecycle; channel review accounts where required. |
| GUEST-004 | missing | Airbnb host-review API authorization and acknowledged review automation. |
| OPS-005 | partial | Connected Seam/live lock and device state; offline/battery alerts and backup entry plans. |
| OPS-006 | missing | Breezeway account/API and acknowledged specialist operations handoff. |
| OPS-007 | missing | Supported hub/offline-PIN provider accounts and physical devices for time/revocation proof. |
| OPS-008 | partial | Guest/lock checkout events, provider-confirmed code state and complete departures list. |
| FIN-002 | partial | Eligible automatic USD payout, partner settlement APIs, FX, actual bank receipt and exception closure. Supplied Stripe test account settles AUD. |
| FIN-006 | partial | Native source-backed trust-bank model and reconciliation exist. Actual distributions and returned ACH need selected licensed US partner approval, authorized funded trust accounts, verified payees and execution authority; the owner-only unexecuted planning boundary awaits ct. |
| FIN-007 | done | Closed 26 October: native authorized QBO month, refund, expense, exact totals, repeat and external-edit handling proved by `tests/qbo-sandbox.mjs` and `evidence/fin-007-qbo-sandbox-2026-10-26.json`. |
| FIN-008 | partial | Authorized statutory filing/remittance partner; nonmonthly periods, taxable-base differences and jurisdiction/rate lookup. |
| FIN-009 | missing | Authorized US tax-reporting partner/account, taxpayer identity custody, filing/correction acceptance. |
| REPORT-001 | missing | Source-linked operational/revenue/owner report implementation, complete exports and scale proof. |
| REPORT-002 | missing | Saved report definitions, authorized recipients, durable schedules and received delivery. |
| API-001 | partial | Scoped app grants, documented booking/finance API, signed event webhooks and Zapier integration. |
| MIGRATE-002 | partial | Permissioned Guesty API/export corpus with full history and live channel/account reconnection. |
| MIGRATE-003 | partial | Permissioned Hostaway API/export corpus with threads, operations, settlements and live reconnection. |
| MIGRATE-004 | partial | Permissioned OwnerRez history/agreements/payment corpus and reauthorized collection/channel accounts. |
| MIGRATE-005 | partial | Permissioned Lodgify corpus, property content and media, rates, messages, agreements, payment and refund history, tasks, website and domain cutover, and guest booking-link continuity. |
| MIGRATE-006 | missing | Permissioned Hospitable/Breezeway corpora/accounts and migration/reconnection adapters. |
| MIGRATE-007 | partial | Full source history and live parallel cutover/rollback using approved existing OTA listing accounts. |
| MOBILE-001 | missing | Native iOS/Android clients, device/offline/push implementation and distribution authority. |
| INTERFACE-001 | partial | Full accessibility/error-recovery journeys, pagination and 40-home/three-year volume proof; complete reports and target booking/inbox workflows. |
| RUNTIME-001 | partial | Remaining provider job implementations/accounts plus interrupted external acceptance and clean macOS/Linux lifecycle proof. |
| AGENT-001 | partial | Automatic relocation/rescheduling, collision/recurrence handling and real channel/lock readiness evidence. |
| AGENT-002 | partial | Source-seeking reconciliation worker, actual bank/settlement evidence and approved distribution through FIN-006. |
| AGENT-004 | missing | Occupancy optimization with rate, inventory, capacity and owner-contribution constraints; live publication depends on channel/pricing accounts. |
| AGENT-005 | missing | Source-linked portfolio question and approved follow-up implementation, with complete reports/data scope. |
| BOUNDARY-001 | missing | Named approved OTA, payments/banking, tax, protection and telecom partners plus end-to-end acknowledged product delivery. |
| SITE-002 | partial | Demo host availability, isolated visitor journey and scheduled erasure proof. Owned exclusively by the dm lane; excluded from this round. |
