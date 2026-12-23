# Cabin homepage claims → code (run-site gate table)

Branch `br/page` on just-every/run-cabin, 18 Oct 2026: the homepage rebuilt on the owner-approved page structure (design desk page-s1, approved on the review board 17 Oct 2026). The page follows one stay end to end (Megan Ortiz at the Lake Loft, Sat 24 to Tue 27 Oct 2026) through six stages, then moving in and the closing. Rows 1–11 (the hero, unchanged) keep their earlier assessment from `main`; rows 12–50 are the new page's claims in page order, each re-checked against the code at `37464b4`. The copy is the design desk's (owner-accepted); this table is what the run-site gate reads before any deploy.

23 December 2026: the words and pictures below were corrected to what Cabin does for a host today, and every quote and status in the table is the page as it now reads. The dated notes under the table are history: where one calls a homepage row partial, it speaks of the earlier words.

Note on "the contract": `CONTRACT.md` is the target contract, a US PMS with channel manager replacing Guesty, Hostaway, OwnerRez and Lodgify. Under the owner's 17 Oct rule (platform/SEED-HOMEPAGE-PROCESS.md, principle 12) a core-feature claim may be backed by a contract clause and is a build priority to ship within about a week.

Status key: **code** = exists and runs today; **partial** = a narrower version exists, named; **contract** = contract, not yet in code.

| # | Section | Claim on the page | Status | Code path, or contract clause |
|---|---|---|---|---|
| 1 | Hero | "syncs Airbnb, Vrbo and Booking.com calendars" | code | Live iCal both ways for all three: each home polls its Airbnb, Vrbo and Booking.com calendar links on a 15–60 minute Cron and shows last-synced time and errors (`src/cabin/channels.ts`, `src/cabin/ui/channels.ts`, `src/server.ts` `scheduled`); each home publishes its own Cabin export link per channel (`src/cabin/ical-export.ts`). Independently named external iCal feeds import inventory blocks without guest messages or charges; failed feeds retain blocks and show an assigned exception until recovery (`tests/calendars-sync.test.mjs`, SYNC-009 done). Channel partner APIs (SYNC-002–004) are later, and Cabin's Channels page says so. On RER Managed, links show "not available yet" until its provider relay. `tests/cabin.test.mjs` (line 143). |
| 2 | Hero | "drafts replies to your guests" | code | Every guest message gets a drafted reply from the install's own AI key or a template, and the host sends it by email from the guest's thread: `src/cabin/inbox/drafts.ts`, `src/cabin/inbox/commands.ts`, `src/cabin/ui/inbox.ts`, `tests/inbox.test.mjs`. MESSAGE-001, MESSAGE-004. |
| 3 | Hero | "sends the cleaner" | code | Every reservation, from any channel or direct, is dispatched to the home's default cleaner, who is emailed the turnover window, address and door code; reassigning re-notifies both cleaners, and a moved or cancelled stay re-emails or cancels (`src/cabin/dispatch.ts`, `src/cabin/notices.ts`, `src/cabin/notify.ts`, `src/cabin/turnovers.ts` `turnover.assign`). Without a mail provider (and always in development) the job says the email was not sent. Configured homes use cleaner acceptance, daily job/work/drive capacity and manager-entered travel routes, with eligible backup offers after decline or cancellation (`src/cabin/dispatch/`, `tests/dispatch.test.mjs`; OPS-001). `tests/turnovers.test.mjs` (line 15). |
| 4 | Hero | "and the door code" | code | Cabin issues each stay a guest code (check-in to check-out) and each assigned turnover a cleaner code (its window), emails the cleaner theirs and shows the guest theirs on a secret stay page (`src/cabin/codes.ts`, `src/cabin/guest.ts`). Pushing codes to a smart lock goes through a Seam adapter (`src/cabin/locks.ts`) tested against Seam-shaped fixtures; the owner's Seam account is a later step, so codes are set on the keypad by hand and Cabin's Turnovers page says so (on RER Managed, "not available yet" until its provider relay). OPS-005. `tests/turnovers.test.mjs` (line 15). |
| 5 | Hero | "turns payout reports into owner statements" | code | The host imports the report; Cabin does not fetch payouts from a channel. Imported Airbnb and Vrbo USD payouts match stays and become frozen monthly statements, with paid owner expenses, review and owner delivery. Stripe USD settlement reader is tested at the network edge; live Stripe matching still needs an eligible automatic USD payout (fleet test account settles AUD). `src/cabin/finance/`, `statements.ts`, `tests/finance.test.mjs`; FIN-002, FIN-004. Financial exception cases retain imported frozen statements as source evidence and link later-period corrections without rewriting released documents; bank records must match this reservation before resolving a bank request (`tests/ledger.test.mjs`). AGENT-002 remains partial for actual distribution and remaining provider and accounting workflows. |
| 6 | Hero | "100% free, open source alternative to Guesty, Hostaway and OwnerRez" | code (free, open source) | `LICENSE` (MIT); no author licence, property/staff allowance or paid feature tier. OPEN-001 is done: a public clone used 40 homes, 25 invited staff and every linked product area, with provider costs and their source shown before owner authorization (`docs/free-source.md`, `src/cabin/connections/`). "Alternative to" rests on the target contract as a whole (BOUNDARY-001). |
| 7 | Hero tags | Ready ✓ · Pine Ridge Cabin; Checked out 10:00 am · Sandy Shores | code | "Ready ✓": Readiness marks a home ready when the turnover before its next arrival is done with its photos and nothing blocks it (`src/cabin/readiness.ts`, `src/cabin/ui/readiness.ts`). "Checked out": the cleaner's "Guests have left" (or a manager's entry) records the actual check-out time on the turnover, shown on Turnovers and Readiness (`src/cabin/turnovers.ts` `turnover.checkout`). Check-out from lock events or a guest portal remains contract (OPS-008). `tests/turnovers.test.mjs` (line 15). |
| 8 | Hero tags | Guest arriving 4 pm · Airbnb · Lake Loft | code | Each stay carries a guest name and arrival time from the feed ("Reserved - Name") or entered by a manager (`booking.details`, `src/cabin/inventory.ts`); the calendar grid bar and "Arrivals in the next two weeks" show guest, time, channel and home (`src/cabin/ui/calendar-grid.ts`, `src/cabin/ui/requests.ts`). OPS-008 day board remains contract. |
| 9 | Hero tags | Door code 4417 scheduled · Sat 4 pm → Tue 10 am | code | The picture is Saturday before 4 pm, so the code waits for its window. Each door code shows its four digits and whether it is scheduled, active, expired or revoked at the home's local time, on Readiness and Turnovers (`src/cabin/codes.ts` `codeState`, `src/cabin/ui/ops.ts`). "Active" means within its window; confirming it on a lock needs the owner's smart-lock account (OPS-005). `tests/turnovers.test.mjs` (line 15). |
| 10 | Hero tags | Cleaning · Luis · Desert Casita | code | Each assigned turnover shows its cleaner, home and window (check-out to the next check-in) to managers and to that cleaner: `src/cabin/dispatch.ts`, `src/cabin/ui/turnovers.ts`, `src/cabin/domain.ts`. `tests/turnovers.test.mjs` (line 15). |
| 11 | Hero tags | Vrbo request declined · overlaps Airbnb | code | A request for held nights is declined with the overlapping stay named, e.g. "Overlaps Airbnb stay Oct 17 → Oct 20", recorded and shown under Recent requests (`src/cabin/inventory.ts` `reservation.request`, `src/cabin/ui/requests.ts`). Requests are taken in Cabin; answering them inside Vrbo needs its partner API (SYNC-008, later). `tests/cabin.test.mjs` (line 178). |
| 12 | Booked | "Booked once. Closed everywhere." / "Cabin checks Airbnb’s calendar about every 15 minutes, closes your own site, and Vrbo and Booking.com close when they next read Cabin’s calendar link" | code | The moment a stay is held, the direct booking site stops offering its nights and every channel's Cabin export link lists them (`src/cabin/inventory.ts`, `src/cabin/ical-export.ts`, `src/cabin/direct/`). Channels read those links on their own schedule, so closing within seconds needs the partner APIs (SYNC-002–004) and measured closure latency (SYNC-006). A collision that arrives first is kept and shown as a double booking (`src/cabin/ui/calendar.ts`). `tests/cabin.test.mjs`. |
| 13 | Booked | Lake Loft calendar: one row per channel (Airbnb, Vrbo, Booking.com, Direct), the stay bar and Closed bars from check-in afternoon to checkout morning | code | Day/week/full-month homes-by-days grid with channel-coloured stay and block bars, property/channel filters and end-exclusive checkout. Each bar opens its payment/readiness state and an authoritative reservation record with local times, turnover, issues and source freshness; unavailable reads show stale/unknown and suppress open-night offers (`src/cabin/ui/calendar.ts`, `calendar-grid.ts`, `calendar-detail.ts`, `tests/calendar.test.mjs`, `docs/portfolio-calendar.md`); RES-001 done, SYNC-001. |
| 14 | Booked | "Your nightly rates" with each night's rate | code | Cabin prices direct bookings from each home's own nightly rate (`src/cabin/direct/rules.ts`); no pricing-tool connection yet (PRICE-001), and the page names none. |
| 15 | Booked | Sync log: Airbnb "calendar read · 1 change", Direct "nights closed", Vrbo and Booking.com "calendar link updated"; "Airbnb’s calendar is read again in 15 minutes" | code | Each calendar link's last sync, status, error and change count are recorded and shown, and a failed read is retried on the next Cron run (`src/cabin/channels.ts`, `src/cabin/ui/channels.ts`, `src/server.ts` `scheduled`). Pushing to channels, rate-limit handling and a per-push log need the partner APIs: SYNC-007, SYNC-002–004. |
| 16 | Booked | The stay bar: "Megan Ortiz · 3 nights", without an amount | code | Stays arrive from each channel's calendar link with their dates, and a manager adds the guest and arrival time (`booking.details`, `src/cabin/inventory.ts`). Reservation codes and guest details from Airbnb itself need its API: SYNC-002. |
| 17 | Before arrival | "Every stay, from any channel, and every guest email join one thread per guest. Texts join with your own Twilio number." | partial | One thread per guest joins their stays from every channel and direct, the scheduled messages and guest email routed to the install's own address (`src/cabin/inbox/threads.ts`, `src/cabin/inbox/inbound.ts`). Texts (Twilio) and channel messages run through adapters tested against documented-shape fixtures and connect later (`src/cabin/inbox/adapters/`, `src/cabin/inbox/setup-help.ts`). MESSAGE-001. |
| 18 | Before arrival | "Scheduled messages go out on time"; "Wed 10:00 am · Check-in details · sent automatically"; "Door code · sent when the home is ready" | code | Per-home local-time/event templates now cover confirmation, payment/signature/ID reminders, pre-arrival, arrival, checkout, reviews and consented repeat stays. Quiet hours, guest opt-out and current release conditions fence queued sends; access waits for payment, verification and physical readiness. Durable claims show late or uncertain submissions and assigned failures. `src/cabin/inbox/`, `tests/lifecycle.test.mjs`, `docs/lifecycle-messages.md`; MESSAGE-003 done. Hosted authenticated mail and desktop/phone configuration, thread and received-email preference journeys exercised. |
| 19 | Before arrival | "and Cabin drafts the rest" / a reply labelled Draft with Send and Edit, which repeats the scheduled check-in and promises nothing | code | Every guest message gets a drafted reply from the install's own AI key or a template; it waits in the thread and only `message.send` sends it (`src/cabin/inbox/drafts.ts`, `src/cabin/inbox/commands.ts`, `tests/inbox.test.mjs`). MESSAGE-004. |
| 20 | Before arrival | "You set arrival to 2:00 pm · door code starts then" | code | From the guest thread a human approves an exact reservation revision after verified cleaning/photos and no blocking work. Guest access starts at the approved time; the preceding cleaner window and scheduled facts follow, with one guest confirmation. Manual keypad confirmation is explicit; live lock acceptance still needs a lock account. `src/cabin/inbox/arrival.ts`, `src/cabin/inbox/render.ts`, `tests/replies.test.mjs`; MESSAGE-004, OPS-005. Hosted 2 pm approval and received guest mail exercised at 1440 and 390. |
| 21 | Turnover day | "Every checkout opens a turnover: the cleaner, the checklist, the photos and a fresh door code for the next guest. Codes reach the lock through your own Seam account, or you set them on the keypad." | code | Every stay creates, moves or cancels its turnover between checkout and the next check-in, dispatched to the home's cleaner with their own code; each stay gets its guest code (`src/cabin/dispatch.ts`, `src/cabin/codes.ts`, `src/cabin/turnovers.ts`). OPS-001, OPS-005. `tests/turnovers.test.mjs`. |
| 22 | Turnover day | Luis's phone: today's job with its window, "Ready 2:41 pm", the ticked checklist, "Photos 12 / 12" and his next job | code | The cleaner's own responsive job list; every checklist item must be ticked and the home's required photos (up to 12) uploaded to mark it ready (`src/cabin/ui/turnovers.ts`, `src/cabin/turnovers.ts`, `src/cabin/photos.ts`). OPS-002 done: private device drafts retain checklist notes and photos offline, and reconnect requires current job/revision review before uploading (`public/cleaner-drafts.js`, `tests/cleaner-mobile.test.mjs`). EVIDENCE-001. |
| 23 | Turnover day | "Desert Casita · front door": Luis's code for exactly his window (11:00 am – 3:00 pm), the next guest's code for theirs | code | A cleaner code for each assigned turnover's window and a guest code per stay, with no two overlapping codes sharing digits (`src/cabin/codes.ts`). Pushing codes to a lock goes through the Seam adapter once the owner connects an account (`src/cabin/locks.ts`); until then they are set on the keypad by hand. OPS-005. |
| 24 | Turnover day | "Patio light out · task added for Dale" | code | A cleaner reports a broken thing with photos; it becomes a maintenance task for the home's maintenance person, emailed to them (`src/cabin/maintenance.ts`, `src/cabin/ui/maintenance.ts`). OPS-004 is done: vendor acceptance, exact quote/invoice approval, spend limits, inventory closure, evidenced completion, named inspection, owner-linked costs and recurring visits (`src/cabin/work-orders/`, `tests/work-orders.test.mjs`, `docs/maintenance.md`). Hosted workflow and authenticated maintenance mail exercised at 1440 and 390. |
| 25 | Stay recovery | "Cabin finds a new cleaner"; "Asked 3 nearby cleaners · Ana Diaz accepted, arrives 1:30 pm" | code | A cancelling accepted cleaner triggers offers to up to three eligible approved backups, ranked by manager-entered home-base drive minutes. First eligible acceptance wins after rechecking daily jobs/hours, travel and work windows; the planned arrival is shown. Old access is revoked and assignment/withdrawal mail follows the result (`src/cabin/dispatch/`, `src/cabin/dispatch.ts`, `tests/dispatch.test.mjs`, `docs/turnover-dispatch.md`). Hosted Luis cancellation → three offers → Ana acceptance and 1:30 pm arrival proven at 1440 and 390 with received cleaner mail. OPS-001. AGENT-001 also covers exact alternative stays, date rescheduling, inspected field work, verified guest confirmation and original-owner adjustment; its remaining native sandbox point is named in the contract. |
| 26 | Stay recovery | "resets the door codes"; "Code 7102 for Ana · 11:00 am – 4:00 pm"; "code 4417 live at 4:00 pm" | partial | Recovery issues the new cleaner's code for the window and rotates or moves the guest code (`src/cabin/recovery/actions.ts`, `src/cabin/codes.ts`). Manual keypad confirmation remains explicit. Native Seam work now retains per-code claims and reconciles interrupted creation, amendment and removal against the provider (`src/cabin/locks/`, `tests/recovery-authority.test.mjs`); future scheduled codes remain inactive until their window. Verified native recovery remains AGENT-001's sandbox point; complete family coverage remains OPS-005. |
| 27 | Stay recovery | "When plans break, Cabin helps you fix them." / "drafts the guest’s offer for you to approve": "Megan's 2 pm early check-in no longer fits", "You approved: 10% off her next stay", her reply | code | An exactly approved recovery can withdraw an early-arrival promise to the normal check-in and issue a private one-use 10% rent offer for a future stay, within the owner’s saved policy and the guest’s verified contact and consent. Access, cleaner window and scheduled facts follow the revised time; the guest accepts or asks a person for help on the stay page. Closure waits for acceptance plus cleaning/photos/access, and undo revokes an unused offer. Hosted exact approval, changed access, authentic guest mail, guest acceptance and private returning-rate page exercised at 1440 and 390. `src/cabin/recovery/settlement.ts`, `guest.ts`, `src/cabin/guests/offers.ts`, `tests/recovery.test.mjs`; AGENT-003 is done: source-linked guest issues use approved safe instructions, bounded accepted field work, named inspection, guest confirmation and delayed recurrence checks; emergencies immediately reach the named host (`src/cabin/issues/`, `tests/issues.test.mjs`, `docs/guest-issues.md`). Hosted desktop/phone issue and emergency journeys and real guest/field mail were exercised. WEB-005 remains partial for broader promotions.  AGENT-006 is done: separate native recovery action/provider grants, windows and per-stay ceilings; exact revision fencing; pause/revoke and durable evidence-led provider reconciliation (`src/cabin/recovery/`, `tests/recovery-authority.test.mjs`, `docs/recovery-authority.md`). Automatic $75/$100 credit and actual guest email plus desktop/phone authority controls exercised. |
| 28 | Stay recovery | "Checklist 18 / 18 · photos 12 / 12"; "Lake Loft ready"; "Ready 3:32 pm" | code | The case closes only after the replacement cleaner's completed checklist, required photos, confirmed access and accepted guest email (`src/cabin/recovery/commands.ts`; `tests/recovery.test.mjs`). Closure also waits for verified guest confirmation and a person’s separate follow-up; unresolved channel, access or balance outcomes keep it open. Production SendGrid readiness mail has an authenticated QA receipt through `tests/recovery-mail-sandbox.mjs`. The native sandbox point remains AGENT-001; broader evidence provenance remains EVIDENCE-001. OPS-003 is done: recovery closure also requires attested supplies/access and named inspector acceptance (`src/cabin/readiness/`, `tests/readiness.test.mjs`, `tests/recovery.test.mjs`). |
| 29 | Stay recovery | "Cost to owner $0.00" | code | Each recovery case posts its approved credits and extra cleaning to a frozen owner adjustment and to the reservation trust ledger of a configured home (owner funds against guest credits payable or vendor payable), and nothing when there are none; undo posts the exact reversal (`src/cabin/recovery/finance.ts`, `src/cabin/ledger/automatic.ts`; `tests/recovery.test.mjs`; FIN-001). |
| 30 | Interlude | "All five homes ready for Saturday" | code | Readiness for any day: "All 5 homes ready for Saturday" or the homes still open (`src/cabin/readiness.ts`, `src/cabin/ui/readiness.ts`). OPS-003 is done: the board also requires supplies/restock, physical access and named inspection, showing guest-impact exceptions and pending follow-up (`src/cabin/readiness/`, `tests/readiness.test.mjs`, `docs/readiness.md`); OPS-008 remains partial. |
| 31 | Payout | "Airbnb’s payout report matches Megan’s stay to the cent": "Airbnb payout · Oct 25 · $929.26 … Matched" | code | Imported Airbnb and Vrbo USD payout CSVs match each line to its stay with the actual fees, leaving unmatched lines for review (`src/cabin/finance/`, `tests/finance.test.mjs`). Payouts straight from the channels need their partner APIs: FIN-002. |
| 32 | Payout | "and lands on the owner's October statement": the statement with each stay, gross rent, channel and card fees, cleaning, management 20%, the hot tub filter and the owner payout | code | Approval freezes each home's monthly matched payouts, actual channel and card fees, paid expenses and the management commission into the owner payable (`src/cabin/statements.ts`, `tests/finance.test.mjs`). PROPERTY-001 now preserves each reservation’s effective owner/commission agreement in the statement allocation (`src/cabin/properties/`, `tests/property-register.test.mjs`). FIN-003 is done: frozen agreement models, fixed and percentage fees, owner interests, reserves and evidence-linked shared costs feed the allocation ledger and structured statements (`src/cabin/finance/allocation-commands.ts`, `tests/allocations.test.mjs`, `docs/management-allocations.md`). FIN-004 is done: effective-date ledger closes freeze opening and closing payable, complete received-settlement coverage, tax/reserve/refund/distribution detail and exact source revisions; scheduled review or release, scoped owner CSV/PDF downloads and traceable corrections preserve sent originals (`src/cabin/finance/month-close.ts`, `close-schedule.ts`, `tests/month-close.test.mjs`, `docs/monthly-close.md`). Hosted owner mail, downloads and schedules exercised at 1440 and 390. Live payout retrieval remains FIN-002. |
| 33 | Payout | "QuickBooks journal · exported Oct 31" | code | FIN-007 done: native owner-authorized QBO, reviewed account and class mappings, month including refund and expense, reconciled totals, duplicate-free repeat and external-edit conflict. `tests/qbo-sandbox.mjs`, `evidence/fin-007-qbo-sandbox-2026-10-26.json`, `tests/finance.test.mjs` and native 1440 and 390 forms in `tests/qbo-browser.mjs`. |
| 34 | Payout | "Owner portal · Karen viewed Nov 1" | code | Separate owner sign-in scopes homes, calendar visibility, performance, frozen statements, invoice/record downloads, reported reserves, recorded distributions, issues, expense decisions and inventory-checked personal stays. Actual owner HTML views and CSV downloads append attributable events; the operator statement card shows who viewed and when. API reads and previews never count as views. RES-003 now connects permitted owner/maintenance blocks to inventory, channel calendar exports, cleaner tasks and frozen completion-based owner-use costs (`src/cabin/blocks.ts`, `tests/owners.test.mjs`, `docs/owner-blocks.md`). Exact historical statement grants survive ownership transfer without exposing the new owner’s records. `src/cabin/owners/`, `src/cabin/ui/owners-operations.ts`, `tests/owners.test.mjs`; FIN-005, AUDIT-001. Hosted two-owner mail sign-in, view label, expense/stay approvals, transfer and revocation exercised at 1440 and 390. |
| 35 | Payout | "Lodging tax 9% · $172.44 · filing recorded Nov 1" (the host's share, with Airbnb and Vrbo remitting their own) | code | A person files the return and records it; Cabin files nothing. Direct checkout still collects its configured state/county levies. Monthly reviews now separate documented channel remittances from host liability for configured state/county/city obligations, with exemptions/refunds, exact approval, separate accountant packets and human-recorded filing/payment evidence linked to the ledger (`src/cabin/taxes/`, `tests/taxes.test.mjs`, `docs/taxes.md`). Hosted review/freeze and authentic packet mail exercised at 1440 and 390. A delivered packet is not a filed return: live authorized partner filing/remittance remains unproven, so FIN-008 remains partial. |
| 36 | Next stay | "Your own booking site takes the payment" / "Pay $1,454.50 · Powered by Stripe" | code | Public per-home booking pages with Stripe-hosted checkout, confirmed only after the server verifies payment (`src/cabin/direct/http.ts`, `public-ui.ts`, `stripe.ts`, `payments.ts`; `tests/direct.test.mjs`). WEB-001 is done: host branding/pages/SEO, chosen public galleries and guide/policies, inventory-backed date/guest/amenity search, consented analytics and owner-verified portable HTTPS domains (`src/cabin/website/`, `tests/website.test.mjs`, `docs/booking-website.md`). Hosted desktop/phone custom-domain booking retained payment, signed agreement, identity decision and actual damage authorization on one reservation, with authenticated guest mail. Native source-backed cash and cleared-check receipts now retain immutable evidence and update only their reservation balance (`tests/direct.test.mjs`, `docs/scheduled-collection.md`). PAY-001 remains partial for ACH. |
| 37 | Next stay | "the rental agreement" / "Rental agreement signed" | code | The guest signs the home's versioned agreement; the signed text and its hash are kept with the stay (`src/cabin/direct/checkout.ts`). WEB-003 done: versioned property templates, immutable signed downloads and date/term amendments with renewed consent before configured access. Hosted initial and renewal guest mail received and signing exercised at 1440 and 390 (`src/cabin/agreements/`, `tests/direct.test.mjs`). |
| 38 | Next stay | "the ID check" / "ID check · after payment" | code | Risk-based property policies cover direct and channel stays with guest consent, Stripe Identity or assigned manual review, and saved confirmation/access gates. Restricted decisions retain minimal state/references; erasure revokes links and tracks asynchronous provider redaction. Hosted Stripe test success/failure, manual approval and access release/withholding exercised at 1440 and 390 with received guest/reviewer mail. `src/cabin/verification/`, `src/cabin/direct/`, `tests/direct.test.mjs`, `docs/identity-verification.md`; WEB-004 done. |
| 39 | Next stay | "the damage deposit" / "Damage deposit $500 · held from 48 hours before check-in" | code | PAY-003 is done for self-hosted direct bookings: a separate manual-capture authorization tracks actual expiry, warns before a long stay outlasts it, and releases unclaimed or canceled holds automatically. Evidenced human partial capture releases the remainder. Exact approved partial/full rent and captured-damage refunds use saved cancellation/change terms, original tax amounts and owner/entity journals, with itemized guest receipts and durable provider reconciliation (`src/cabin/direct/`, `tests/direct.test.mjs`, `docs/direct-bookings.md`). Hosted Stripe test-card capture/refunds, automatic release, real authenticated mail and operator/guest screens at 1440 and 390 were exercised. |
| 40 | Next stay | Checkout lines: nights, cleaning fee, "Lodging tax 9%", total | code | Nightly rate, cleaning fee and each configured lodging tax itemized and collected (`src/cabin/direct/rules.ts`, `public-ui.ts`). RES-004, FIN-008. |
| 41 | Next stay | "Returning guest 10%" / "Welcome back, Megan" | code | Reviewed guest identities, source history, consent and home permission support private expiring one-use returning offers (`src/cabin/guests/`, `src/cabin/direct/`, `tests/guests.test.mjs`, `docs/guests.md`). A completed stay and verified contact qualify; the server applies 10% to rent before tax and rechecks eligibility at checkout. Hosted welcome/quote, USD Stripe test payment, signed agreement, receipt and linked return history proven at 1440 and 390. GUEST-001 is done. WEB-005 now also implements scoped coupons and paid gap/early/late/extra supplements with original-stay updates and refunds (`src/cabin/promotions/`, `tests/promotions.test.mjs`, `docs/promotions.md`). Hosted gap/early payments and refunds were exercised; complete USD settlement/owner-statement acceptance remains partial. |
| 42 | Next stay | "Jul 10–14 · closed in your Airbnb, Vrbo and Booking.com calendar links" | code | A direct stay holds its nights and every channel's export link lists them on its next read (`src/cabin/ical-export.ts`); closing at once needs the partner APIs (SYNC-002–004, SYNC-006). |
| 43 | Next stay | "No channel fee" | code | Direct bookings are paid into the host's own Stripe account (`src/cabin/direct/stripe.ts`); no channel commission applies. |
| 44 | Moving in | "Bring listings, reservations and guests from Guesty, Hostaway, OwnerRez or Lodgify CSVs"; "Importing from Hostaway … 100%" | code | Native CSV reports for all three with preview, per-row refusals, reconciliation, sign-off and guarded undo (`src/cabin/movein/providers/`, `provider-import.ts`; `tests/movein.test.mjs`). MIGRATE-002–004. Live API accounts remain open. |
| 45 | Moving in | "and add owner terms and opening balances in one extra file": 5 listings, 61 upcoming reservations and their 61 guests, "$18,406.22 · matched" | code | Listings map to stable homes; reservations, guest contacts and USD opening balances import and reconcile against source totals before sign-off (`src/cabin/movein/`). MIGRATE-001 is done for the property register: exact source custody, normalized accepted rows and refused rows, resumable approval, guarded undo and durable dispositions (`tests/movein-register.test.mjs`, `docs/move-in.md`), exercised at 1440 and 390. Provider migration targets MIGRATE-002–004 and MIGRATE-007 remain partial. |
| 46 | Moving in | "Your channel listings and reviews stay where they are": Airbnb 5, Vrbo 4 and Booking.com 1 listings reconnected | code | Imported calendar links become scheduled connections on the same listings, and Cabin publishes its export links; nothing on the channels is moved (`src/cabin/movein/provider-records.ts`, `src/cabin/calendars.ts`). Channel API accounts and their approval states are contract: SYNC-002–004. |
| 47 | Moving in | Terminal chip: `curl -fsSL https://runeditrun.com/install.sh \| sh -s -- dev just-every/run-cabin`, then the comment `# Already have Node 22 or later? npx -y @runeditrun/rer dev just-every/run-cabin` | partial | The pinned verbs and strengthened source journey (`tests/launch.test.mjs`) pass Linux installation, setup and development, native owner sign-in and saved-product restart with normal child reaping and sufficient temporary disk. Clean macOS and owner-cloud receipts move to missing RUNTIME-002. RUNTIME-001 is done for current payment, channel, message, lock and report jobs: provider readback or assigned uncertain outcomes survive interruption without repeated effects. `tests/collection-support.mjs`, `tests/channel-agent.test.mjs`, `tests/lifecycle.test.mjs`, `tests/recovery-authority.test.mjs`, `tests/finance.test.mjs` and `tests/archive.test.mjs`; future provider jobs retain the inherited obligation in their own clauses. |
| 48 | Moving in | "Not yet: Channel messages, Expedia, hotel room types and built-in dynamic pricing." | — | Not a capability claim: names what Cabin does not do. |
| 49 | Closing | "Open source vacation rental software for hosts and managers" / "Free and open source, MIT licensed" | code | `LICENSE`, `src/cabin/`; public-source access at 40 homes and 25 staff and provider-owned fee disclosure (`docs/free-source.md`). OPEN-001 done. |
| 50 | Hero, actions | "Try the demo" | code | The link opens the hosted demo, https://demo.run-cabin.com/ (`src/site/shell/links.ts`), which each published release puts there: a visitor's own sample business for an hour, with no real mail, charges or locks (`deploy-demo.json`, `.github/workflows/run-demo.yml`, `DEMO.md`; `tests/demo.test.mjs`). SITE-002 stays partial until its hosted acceptance is recorded. Open the address before each site deploy: a build cannot tell whether the demo is up. |
| 51 | Moving in | "Going live: To email guests and let your team in, put Cabin on your own Cloudflare account with your domain and a mail provider." | — | Not a capability claim: names what a host needs. A copy on the host's computer sends no email until a mail provider is set up and nobody else can open it, as `/run` says (`src/base/run-site.ts`). |
| 52 | Run page, Managed | "Not on Managed yet: live channel calendars, card payments, incoming guest messages, AI drafts, smart locks and QuickBooks sync." | — | Not a capability claim: names what Managed does not do (`src/cabin/channels.ts` `MANAGED_LINE`). `src/site/pages.tsx` adds the line to Base's Run page. |

## Totals

| Status | Rows | Count |
|---|---|---|
| code | 1–16, 18–25, 27–46, 49, 50 | 46 |
| partial | 17, 26, 47 | 3 |
| not a claim | 48, 51, 52 | 3 |

49 claims: 46 code, 3 partial. Every partial row names a clause in `CONTRACT.md`; nothing on the page is outside the contract.

## Build priorities the page creates (nearest first)

The owner-selected browser-agent route for Airbnb, Vrbo and Booking.com (SYNC-002–004), with real listing proof for closure latency, action recovery, reservation extraction and guest messages (SYNC-006, SYNC-007, MESSAGE-001); the PriceLabs connection (PRICE-001); complete source-backed settlement/owner-statement acceptance for promotions (WEB-005); owner-portal view records (FIN-005, AUDIT-001); monthly lodging-tax filing with channel-collected tax separated (FIN-008); broader recovery orchestration and early-arrival promises (AGENT-001); the owner's smart-lock account for live code push (OPS-005).

## Contract progress beyond the homepage

DATA-003 is done: installation-owned booking, guest/thread, payout/ledger and media custody, declared provider sharing and immediate owner-controlled disconnection (`src/cabin/connections/`, `tests/data-custody.test.mjs`, `docs/data-custody.md`). This clause has no separate homepage claim row; the account-gated homepage statuses above are unchanged.

DATA-001 is done: versioned local and hosted backups preserve business evidence, exclude credentials and sessions, and restore with provider and reservation review fences; approved statement CSV/PDF and original media remain usable (`src/cabin/archive/`, `scripts/backup/`, `tests/archive.test.mjs`, `tests/hosted-backup.test.mjs`, `docs/portable-records.md`). It also has no separate homepage row. Channel partner APIs, live messaging/locks/pricing, authorized tax filing and eligible USD payouts still need outside accounts or provider outcomes, so those homepage rows remain partial or contract.

DATA-002 is done: exact erasure review covers guest identities, invited team members and properties; original files and source custody are withdrawn, dated legal documents move to owner-only holds, immutable accounting records have explicit retention reasons, and permanent receipts retain external-deletion steps. Email/SMS send boundaries reject erased contacts even after a later import. Public archive tests retain later-journal fencing, and product review, erasure, held signed-document download and receipts were exercised at 1440 and 390 (`src/cabin/privacy/`, `tests/privacy.test.mjs`, `tests/archive.test.mjs`, `docs/erasure.md`). This foundation has no separate homepage row. The remaining incomplete homepage rows still need channel partners, messaging registration, lock/pricing accounts, filing authorization or eligible USD payout evidence.

RES-002 is done beyond the homepage: priced native direct/phone/manual/channel stays retain their saved policy and source-linked revision history, with exact amendments, unit moves, reconciliation, balances, work, messages and access following the reservation (`src/cabin/reservations/`, `tests/reservations.test.mjs`, `docs/reservation-lifecycle.md`). Creation, extension/home transfer and cancellation were used at 1440 and 390. Remaining homepage rows 5, 12, 15, 16, 17, 26, 31, 35, 42 and 46 still need channel partners, messaging registration, live locks, authorized tax filing or eligible USD payout evidence; row 14 needs pricing-provider access. Their statuses remain unchanged.

SECURITY-001 is done beyond the homepage: encrypted owner-managed provider credentials, action/home limits, signed inbound checks, immediate revocation and minimized ordinary API/archive/AI outputs (`src/cabin/connections/`, `tests/security.test.mjs`, `docs/provider-security.md`). Settings were used to save, rotate and revoke a scoped connection at 1440 and 390. Provider-account and live-outcome gaps in the homepage rows remain unchanged; no connection or delivery is claimed merely because a credential was saved.

FIN-004 is done beyond the payout snapshot: reconciled ledger month-end, missing-source refusal, all four providers’ received settlement rows, frozen CSV/PDF and portal detail, exact approval, durable local-time review/release schedules and linked corrections/supplements (`src/cabin/finance/`, `src/cabin/owners/`, `tests/month-close.test.mjs`, `docs/monthly-close.md`). Hosted owner sign-in, clicked downloads, correction and automatic statement mail were exercised at 1440 and 390 with authenticated receipt. Rows 5 and 31 remain partial for FIN-002’s live-provider and eligible USD payout evidence; receiving a reviewed CSV is not a live channel connection.

OPEN-001 is done: anonymous public source, automatic local owner entry, 40 homes, 25 invited active staff and all 20 linked product areas, plus provider fee/source review before scoped owner authorization at 1440 and 390 (`LICENSE`, `src/cabin/people.ts`, `src/cabin/connections/`, `docs/free-source.md`). This proves free source and access; other incomplete PMS clauses and account-gated homepage claims retain their statuses.

WEB-001 is done beyond the homepage checkout snapshot: the host website, explicit public photo selection, native page editor, searchable exact prices and verified portable domain are implemented and used at 1440 and 390 (`src/cabin/website/`, `tests/website.test.mjs`, `docs/booking-website.md`). Homepage rows 5, 12, 15, 16, 17, 26, 31, 35, 42 and 46 still need the previously named channel partners, messaging registration, live locks, authorized filing or eligible USD payout evidence; row 14 needs pricing-provider access. No account-gated row changed status.

WEB-005 adds scoped coupons and paid gap-night, early/late and extra offers beyond the homepage returning-rate claim. Hosted signed gap and early-arrival acceptance, actual Stripe test charges/refunds, received authenticated mail and original-stay/access/cleaner/export updates were exercised at 1440 and 390. Its Status stays partial: source-complete owner-statement acceptance needs actual settlement records and eligible USD payout evidence, unavailable from the supplied AUD-settling test account. No account-gated homepage row changed status. All remaining partial/missing clause dependencies are listed in `docs/remaining-dependencies.md`.

19 October 2026, channel browser agent: the calendar core now connects isolated encrypted sessions, queues closures from booking/iCal/direct commits, records owner-only before/after evidence, pauses on security checks, and safely reopens verified closures after inventory release. Three public-door integration tests use real browsers and labeled synthetic local channel pages; Channels and the human profile viewer were exercised at 1440 and 390 (`docs/channel-agent.md`). No real channel was signed in. No homepage row changes status: rows 12/15/16/17/31/42/46 remain partial, as do the broader SYNC-002–004/006/007, MESSAGE-001/004, FIN-002 and MIGRATE-007 clauses. Reservation/message/payout extraction and live channel acceptance remain future work. The owner-selected browser route supersedes earlier partner-API dependencies in the historical notes above.

19 October 2026, second channel slice (SYNC-011): source-table reservation, guest-message and settled-payout reads now feed the native inventory/lifecycle, reviewed guest inbox and transaction importer; risk/session grants, terms handoff, source revision guards, screenshots and erasure/inactive restore are implemented (`docs/channel-agent.md`, `tests/channel-agent.test.mjs`). All three synthetic channel-edge origins were exercised with real browsers. Exact-approved browser replies, actual channel layouts and per-channel live acceptance still need owner host accounts. No homepage claim changes status; local host-page observations are neither guest delivery nor bank receipt.

FIN-007 is done (26 October): owner-consented Accounting OAuth and reviewed property class, owner vendor and account mappings synchronized nine native October journals to Sandbox Company US 86ae. The refund and expense reconcile within 371500 debit and credit cents; repeat retains each external identity once, and an external edit is flagged without overwrite or replacement. The redacted sandbox result is `evidence/fin-007-qbo-sandbox-2026-10-26.json`; native forms were used at 1440 and 390. Homepage copy is unchanged.

<!-- contract-status:FIN-008:start -->
FIN-008 · US occupancy, lodging and sales-tax obligations · partial.

Evidence: `src/cabin/taxes/`; `migrations/core/0029_taxes.sql`; `tests/taxes.test.mjs` — monthly lodging tax and quarterly jurisdiction reviews conserve monthly levies across boundaries, overlap, late refunds and restart, plus mail-disabled packet download, manual handoff, acknowledgement-gated filing, a single state payment and outstanding county liability; `tests/tax-periods-browser.mjs` — native quarterly review, frozen download and mail-disabled handoff, acknowledgement and payment forms, plus separate county phone review; `tests/archive.test.mjs` — frozen packet bytes, handoff fields, authority decision order and payment evidence survive installation restore; `docs/taxes.md`; `src/cabin/direct/`; `tests/direct.test.mjs`.

Remaining: Source-backed monthly and calendar-quarter reviews preserve separate state, county and city levies, documented channel collection, host liability and original ledger postings. Jurisdiction selection, stale and overlapping approval refusal, linked late-refund supplements, immutable monthly reviews and exact exports are implemented. Staff can download a frozen jurisdiction packet and record a manual handoff, authority acknowledgement and payment evidence with mail disabled. Filing status and unpaid balances are tracked per jurisdiction. Live authorized partner filing and remittance still require proof from actual direct and OTA stays in two jurisdictions with mixed collection, exemption and refund, separate accepted levies, statutory acknowledgments, payment and remaining-liability reconciliation. Other nonmonthly periods, differing taxable bases and automatic jurisdiction and rate lookup remain open.
<!-- contract-status:FIN-008:end -->

<!-- contract-status:PRICE-002:start -->
PRICE-002 · Per-channel markups and length-of-stay discounts · partial.

Evidence: `tests/direct.test.mjs` — “native saved channel pricing, direct length discounts and nightly floors preserve exact signed calculations” through `tests/pricing-support.mjs` (saved inputs, percentage and fixed adjustments, fee choices, direct 7-night and 28-night boundaries, cent rounding, floor conflicts, refused authority and stale terms, retained staff and signed snapshots after edits and restart); `tests/quotes-browser.test.mjs` — “native pricing settings and channel previews explain fees, direct discounts and floor conflicts” through `tests/pricing-browser.mjs` (native settings, staff channel estimates and public direct quotes); `docs/native-pricing.md`..

Remaining: Native calculation prerequisite uses explicitly saved native rates, not PRICE-001 provider integration. Still requires PRICE-001 provider-rate integration; acknowledged nightly prices and fee publication on Airbnb, Vrbo and Booking.com; OTA weekly and monthly discount publication and Booking.com rate plans; disclosure of unsupported provider publication combinations; externally booked reservation provenance; actual channel bookings and commission and payout reconciliation. Authorized Airbnb, Vrbo and Booking.com host listings and accounts are not held. Local previews are estimates only and prove no provider acknowledgment or payout.
<!-- contract-status:PRICE-002:end -->

<!-- contract-status:SYNC-010:start -->
SYNC-010 · Multiple connected accounts per channel and Airbnb co-hosting · partial.

Evidence: `tests/channel-agent.test.mjs` — “SYNC-011 RES-002 MESSAGE-001 FIN-002: browser reads all channels into native stays, one guest thread and matched settlements exactly once” via `tests/channel-agent-edge.mjs` and `tests/linked-channel-browser.mjs`: native account nicknames, listing ownership, equal source identities across accounts, reservation and message and payout attribution including replayed legacy history, duplicate mapping refusal, account revocation and stale completion fencing, surviving account and restart; `tests/archive.test.mjs` — “DATA-001: public CLI archive round trip refuses damaged or populated stores and respects erasure” via `tests/archive-records.mjs`: restored account and listing sessions inactive..

Remaining: Native owner-controlled account identity and account-wide session revocation are implemented without adding browser action authority. Existing profile identities and history are retained; an existing listing cannot move to another account without a reviewed remap. Remaining: owner-authorized two Airbnb and two Vrbo host accounts and a co-host listing; actual account authorization, owner-approved co-host grants and permission readback, full account monitoring and reviewed remapping, room and rate-plan ownership, review attribution, real booking and message and review and payout journeys, acknowledged account-specific stop-sell with SYNC-007 exceptions, unaffected-account rate exchange and live reauthorization without duplicates. Synthetic channel pages prove only the native foundation.
<!-- contract-status:SYNC-010:end -->

<!-- contract-status:SYNC-008:start -->
SYNC-008 · Inquiries, booking requests, special offers and alterations · partial.

Evidence: `src/cabin/inventory.ts`; `src/cabin/ui/requests.ts`; `tests/cabin.test.mjs` (line 178); `src/cabin/reservations/inquiries.ts`; `src/cabin/inbox/team/inquiries.ts`; `tests/reservations.test.mjs` — “source inquiries require exact reviewed identity, deduplicate replay and leave inventory and channel outcomes unchanged”; `tests/inbox.test.mjs` — “source inquiry deadlines reopen assigned team follow-up across restart without inventing channel expiry”; `tests/channel-agent.test.mjs` — “source inquiry intake reviews the exact thread and shows unresolved deadline handling in native reservations and inbox” via `tests/inquiries-browser.mjs`; `tests/quotes-archive.test.mjs` — “RES-006 / DATA-001: public archive restore retains quoted terms without reviving links, inventory holds or email” (retained inquiry deadline and quote; restored inquiry and conversation inactive)..

Remaining: Native source-linked inquiries retain dates, guests, USD quote and the original source deadline without allocating inventory. Exact source-thread review is owner-only under the standing conservative scope default; scoped delegation remains open. Approaching and locally elapsed deadlines reopen accountable MESSAGE-002 follow-up, with the channel outcome unresolved. Synthetic source-edge, restart, replay, erasure and native browser journeys do not prove authenticated channel receipt. Remaining: actual authenticated inquiry receipt; channel-acknowledged pre-approval, withdrawal, special-offer sending and re-sending, request acceptance and decline, provider-confirmed expiry, alteration acceptance and decline with downstream changes, saved automatic-preapproval criteria, automatic and manual overlap-decline journeys, and repeated Vrbo and Booking.com request acceptance. Whole-clause dependency: owner-authorized Airbnb, Vrbo and Booking.com test listings and sessions for every required channel acknowledgment. No new live channel action authority is introduced.
<!-- contract-status:SYNC-008:end -->

<!-- contract-status:BASE-AGENT-001:start -->
BASE-AGENT-001 · One MCP door per seed · done.

Evidence: `tests/agent-prompts.test.mjs` — “Specialist prompts and MCP transport agree under both policies without changing native state” (points 1–6, shared discovery conformance and all static prompts through modern and legacy MCP); `tests/agent-resources.test.mjs` — “Record resources match native role fields, fence policy and scope, and read back all three draft links” (declared resource family)..

Assessment: 
<!-- contract-status:BASE-AGENT-001:end -->

<!-- contract-status:BASE-AGENT-002:start -->
BASE-AGENT-002 · The seed's jobs are tools, through the UI's own actions · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: Only native CONTROL-002 draft verbs and visible record reads are adopted; broader rental agent work remains outside this door.
<!-- contract-status:BASE-AGENT-002:end -->

<!-- contract-status:BASE-AGENT-003:start -->
BASE-AGENT-003 · Records are resources · partial.

Evidence: `tests/agent-resources.test.mjs` — “Record resources match native role fields, fence policy and scope, and read back all three draft links” (points 1–4 and 6); “Archive resource history requires fresh Business and native admission, and never replays a saved read approval”; `agent-surface.json` — three draft resource fixtures in normal rer verify..

Remaining: Point 5 remains unproved: the pinned Base door has no grant byte-budget interface or file-byte accounting; JSON resources do not enforce byte budgets. Native resource inventory, role visibility, uniform missing-record refusal, draft readback and untrusted markers are implemented. Installation-owner-only three-draft mutations and existing provider, owner, account and device holds remain.
<!-- contract-status:BASE-AGENT-003:end -->

<!-- contract-status:BASE-AGENT-004:start -->
BASE-AGENT-004 · Business identity and short-lived, audience-bound tokens · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset); `tests/agent-sponsor-admission.test.mjs` — “Native sponsor offboarding and configured admission exclusions fence fresh Business agents across restart”.

Remaining: Negative admission now covers inactive and allow-list-excluded native sponsors. Successful multi-sponsor lifecycle, actual Business issuance and delivery, full consent propagation, unpairing across multiple sponsors and the broader token lifecycle remain unproved.
<!-- contract-status:BASE-AGENT-004:end -->

<!-- contract-status:BASE-AGENT-005:start -->
BASE-AGENT-005 · An agent acts as a person in a role, never more · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: No access/security tool is registered; native owner administration and multi-sponsor grant changes are unproved.
<!-- contract-status:BASE-AGENT-005:end -->

<!-- contract-status:BASE-AGENT-006:start -->
BASE-AGENT-006 · Every action declares its risk class · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: Only standard draft and standard/sensitive read classes; no provider spend or broader rental action classes are claimed.
<!-- contract-status:BASE-AGENT-006:end -->

<!-- contract-status:BASE-AGENT-007:start -->
BASE-AGENT-007 · The company's policy decides, at one chokepoint · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: CORE signed policy and named sponsor approvals only; independent reviewer and timed/dual-host lifecycle remain unproved.
<!-- contract-status:BASE-AGENT-007:end -->

<!-- contract-status:BASE-AGENT-008:start -->
BASE-AGENT-008 · Truthful attribution · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: Draft attribution only; provider content, queued lifecycle and native reviewer Undo are not exposed.
<!-- contract-status:BASE-AGENT-008:end -->

<!-- contract-status:BASE-AGENT-009:start -->
BASE-AGENT-009 · Every agent action is audited with its class and decision · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: CORE audit only; provider and queued lifecycle audit remain unproved.
<!-- contract-status:BASE-AGENT-009:end -->

<!-- contract-status:BASE-AGENT-010:start -->
BASE-AGENT-010 · Agents can follow changes · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: Undeclared events and subscriptions families: typed refusal, no public retained-event or streaming claim.
<!-- contract-status:BASE-AGENT-010:end -->

<!-- contract-status:BASE-AGENT-011:start -->
BASE-AGENT-011 · Limits are policy, and Pause stops everything · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: CORE Pause only; spend, byte budgets, mail edges, timed lifecycle and resource refresh are unproved.
<!-- contract-status:BASE-AGENT-011:end -->

<!-- contract-status:BASE-AGENT-012:start -->
BASE-AGENT-012 · Writes are idempotent and conflict-safe · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; normal rer verify — “Agent door conformance: 883/883 points passed.” (30 October 2026, CORE subset).

Remaining: Synchronous draft replay only; queued lifecycle and uncertain provider outcomes are not exposed.
<!-- contract-status:BASE-AGENT-012:end -->

<!-- contract-status:BASE-AGENT-013:start -->
BASE-AGENT-013 · Manifest, docs and the conformance journey · partial.

Evidence: `agent-surface.json`; `src/cabin/agent-door/`; `docs/company-agent-door.md`; `tests/agent-docs.test.mjs` — Public agent documentation matches MCP and computed class journeys without disclosing native data; `tests/agent-docs-browser.mjs` — public keyboard and responsive documentation journey; normal rer verify — CORE subset.

Remaining: Registry-generated documentation and class witnesses cover acceptance points 1–2 for the declared subset. Full conformance acceptance points 3–5 across the wider rental surface remain unproved. Undeclared events, prompts and subscriptions; unscoped multi-sponsor, mail, refresh, timed, dual-host, queued and owner-native administration families remain partial. Resource byte-budget and file-byte proof remain held on Base under BASE-AGENT-003.
<!-- contract-status:BASE-AGENT-013:end -->

<!-- contract-status:AGENT-007:start -->
AGENT-007 · Privacy-safe retained native event attribution · missing.

Evidence: none.

Remaining: Privacy-safe retained native event attribution after member email edits and completed reviewed erasure, including replay, refresh and restart under both policies, is unbuilt and unproved.
<!-- contract-status:AGENT-007:end -->

<!-- contract-status:AGENT-002:start -->
AGENT-002 · Close reservation-to-owner financial exceptions · partial.

Evidence: `src/cabin/finance/exceptions/`; `docs/financial-exceptions.md`; `tests/ledger.test.mjs` — “financial exception cases pursue split-payment fee and refund sources, reject and exactly approve a linked frozen-statement correction without inventing a distribution” (split settlement evidence, tracked missing fee, refund and bank records, rejected correction, exact approved open-period reversal and replacement, stale, duplicate and closed-period refusal, immutable original statement and linked adjustments, cash and accrual report reconciliation including a returned refund fee, imported frozen-statement source review and linked later-period adjustments, refusal of bank evidence until matched to this reservation, readable historical evidence after a reservation transfer with correction refusal, obsolete imported-statement and allocation refusal, restart and restricted authority); `tests/allocations.test.mjs` — “FIN-003: frozen revenue allocations explain commission bases, fixed fees, tax, reserves and multiple owners across amendments” via `tests/allocated-exceptions-support.mjs`: missing-fee correction binds two native payouts and the complete allocation journal group, recomputes split-owner cents under frozen terms, refuses approvals in earlier or frozen statement months even when open, and refuses unsupported, stale, closed and duplicate actions without posting, preserves original CSV and PDF, links both later owner adjustments and survives restart; `tests/financial-exceptions-browser.mjs` (native case forms, exact allocation preview and approval, keyboard, control-label audit and accessibility at 1440 and 390); `tests/archive.test.mjs` — “DATA-001: public CLI archive round trip refuses damaged or populated stores and respects erasure” via `tests/financial-exceptions-archive.mjs` (restored unallocated and allocated proposals inactive; fresh review retires them without posting)..

Remaining: Source-linked native cases and manually obtained provider records now support exact correction of unallocated native payout postings and an explicit missing fee on an unchanged already allocated native settlement, preserving gross, tax basis, frozen agreement, historical owner and entity and frozen statements. Allocated corrections reverse and replace the complete payout and allocation journal group, recompute owner interests, commission and reserves from the original terms, and link later-period adjustments for each owner without rewriting originals. Legacy imported frozen statements now enter exact source review and receive linked later-period adjustments without rewriting their files; unmatched bank statements cannot resolve a bank-record request. Remaining: automatic provider-record pursuit, other allocated correction types and transferred correction workflows, legacy statement commission and paid costs not posted to the ledger, processor-funded corrections, full source and bank completeness and verified actual owner distribution. FIN-002 and FIN-006 external settlement and authorized transfer dependencies remain; local matching and unexecuted plans are not distribution evidence. Ct approved the interim installation-owner-only boundary on 23 October 2026: exact local append-only corrections keep their reason and before and after evidence; no new accountant exposure, outbound request, refund, period reopening or payout authority. BLOCKED for actual distribution by FIN-006: a selected licensed US payout partner, authorized funded trust accounts, verified owner and vendor payees and fresh execution authority are not held. FIN-002 still needs complete eligible source settlements and actual bank receipts.
<!-- contract-status:AGENT-002:end -->

<!-- contract-status:FIN-002:start -->
FIN-002 · Payout reconciliation per reservation · partial.

Evidence: `src/cabin/finance/`; `tests/finance.test.mjs`; `tests/direct.test.mjs`; `tests/ledger.test.mjs` — “FIN-002: one bank deposit clears two stays and a refund in a reviewed provider payout batch”.

Remaining: Airbnb/Vrbo USD payout CSVs match stays with actual imported fees and unmatched review. In the trust ledger, accountants can preview the signed total of an imported provider batch, compare it to one bank deposit and approve a zero-difference match of the existing reservation journals for the designated account’s home and legal entity. The synthetic receipt test covers two stays and a refund, refusal of a one-cent difference and journal reuse, scope isolation, and reconciliation with no duplicate cash posting. A later receipt leaves earlier outstanding items intact. Browser and archive journeys exercise approval and preservation of the matched source records. Stripe test automatic USD payouts match direct payment intents; live USD acceptance still needs an eligible automatic USD payout (fleet test account settles AUD). Partner APIs, FX, live bank receipt acceptance and full exception closure remain later.
<!-- contract-status:FIN-002:end -->

<!-- contract-status:FIN-003:start -->
FIN-003 · Management agreements and expense allocation · done.

Evidence: `src/cabin/properties/terms.ts`; `src/cabin/finance/allocation-commands.ts`; `src/cabin/finance/cost-commands.ts`; `src/cabin/finance/allocation-statements.ts`; `src/cabin/work-orders/expenses.ts`; `src/cabin/blocks.ts`; `tests/allocations.test.mjs`; `docs/management-allocations.md`.

Assessment: Effective-dated frozen models select commission bases, fixed/percentage fees, cleaning, pass-through/tax responsibility, reserves and owner interests. Exact source-backed revenue and shared-invoice approval retains accountant-reviewed mappings and evidence, posts balanced owner/manager liabilities and feeds frozen statement totals. Desktop and phone product forms exercised.
<!-- contract-status:FIN-003:end -->

<!-- contract-status:CABIN-11:start -->
CABIN-11 · Move-in with preview, reconciliation and undo · done.

Evidence: `src/cabin/movein/`; `tests/movein.test.mjs`; `tests/movein-register.test.mjs`.

Assessment: The property register retains native edits on undo. Supported provider reports require explained reconciliation differences before sign-off.
<!-- contract-status:CABIN-11:end -->

<!-- contract-status:MIGRATE-001:start -->
MIGRATE-001 · Reviewed property-register move-in · done.

Evidence: `src/cabin/movein/csv.ts`; `src/cabin/movein/index.ts`; `src/cabin/movein/targets.ts`; `src/cabin/ui/movein.ts`; `tests/movein-register.test.mjs`; `tests/archive.test.mjs`; `docs/move-in.md`.

Assessment: Exact original CSV bytes and source fingerprint accompany normalized accepted rows and persisted per-row refusals. Owner-only immutable-plan approval publishes homes without users, inventory or funds. Commit-time collision/authority guards, resumable batches and durable journals support safe undo that preserves edits and dependent owner/tax/ledger/operational work. Erasure retires retained source and withdrawn previews. Product forms, reload, approval, native edit and retained undo dispositions exercised locally at 1440 and 390.
<!-- contract-status:MIGRATE-001:end -->

<!-- contract-status:MIGRATE-005:start -->
MIGRATE-005 · Migration from reservation source D · partial.

Evidence: `src/cabin/movein/providers/lodgify-native.ts`; `src/cabin/movein/providers/lodgify.ts`; `tests/movein.test.mjs`; `tests/movein-browser.mjs`; `docs/move-in-formats.md`.

Remaining: The documented Lodgify booking CSV imports past and future stays and guest contacts by stable booking and rental IDs, with supplemental owner terms, opening balances and feeds. A separate column-mapping form accepts listing and reconciled USD balance CSVs and preserves the chosen date order for review. The preview lists the handling of every CSV column and identifies missing artifacts. Imported stays require a home-specific schedule for automatic reminders and suppress historical messages. Refusals, reconciliation, replay protection, new Cabin guest links and installation isolation are tested with synthetic data. Property content and media, rates, messages, agreements, payment and refund history, tasks, website redirects and original guest links remain open.
<!-- contract-status:MIGRATE-005:end -->

<!-- contract-status:MIGRATE-006:start -->
MIGRATE-006 · Switching from automation and field-operations sources · partial.

Evidence: `src/cabin/movein/providers/hospitable.ts`; `tests/hospitable-movein.test.mjs`; `docs/move-in-formats.md`.

Remaining: Hospitable’s Full Reservation Details CSV imports homes, historical and future stays, and guest contacts with supplementary owner terms, opening USD balances and retained iCal links. Preview shows source-row refusals and named excluded columns. Automatic guest messaging for imported homes starts disabled pending explicit home configuration. Full acceptance still requires a permissioned account export and live cutover, Hospitable guest-message, automation, pricing, lock and statement history, Breezeway field-operations import, and the single-workflow and readiness journey.
<!-- contract-status:MIGRATE-006:end -->

<!-- contract-status:MIGRATE-007:start -->
MIGRATE-007 · CSV history, cutover rehearsal and accountable go-live · partial.

Evidence: `src/cabin/movein/reconcile.ts`; `src/cabin/movein/provider-import.ts`; `src/cabin/ui/movein.ts`; `tests/movein.test.mjs`; `tests/movein-uplisting.mjs`; `docs/move-in-formats.md`.

Remaining: Source versus saved reservation counts, future nights and opening owner balances; owner sign-off requires every difference and refused row accounted for. Stable listing IDs retain iCal links and imported holds; undo preserves edited/dependent data by refusing reversal. Uplisting Bookings Report imports local arrival and departure times, lists excluded source columns and pauses automatic messages until owner review. Full vendor history, live cutover and channel partner account reconnection remain open.
<!-- contract-status:MIGRATE-007:end -->

<!-- contract-status:PRICE-001:start -->
PRICE-001 · Revenue planner and dynamic pricing connections · partial.

Evidence: `src/cabin/pricing/`; `tests/direct.test.mjs` — “nightly rate CSV drafts need approval, flag limits and preserve signed direct quotes” through `tests/rate-planner.mjs` (property-scoped access, CSV source and field validation, floor and ceiling conflicts, exact audited approval, and unchanged signed prices); `tests/quotes-browser.test.mjs` (file upload, phone and desktop calendar layout, and publication); `tests/quotes-archive.test.mjs` (draft and published plan survive restore); `docs/native-pricing.md`.

Remaining: Live PriceLabs, Wheelhouse and Beyond adapters, stay restriction imports, stale feed alerts and acknowledged OTA publication remain open.
<!-- contract-status:PRICE-001:end -->

<!-- contract-status:OPS-008:start -->
OPS-008 · A day board of departures, arrivals and readiness · partial.

Evidence: `src/cabin/guest.ts`; `src/cabin/portal/stay.ts`; `src/cabin/ui/departures.ts`; `tests/guest-portal.test.mjs`; `src/cabin/ui/requests.ts`; `src/cabin/ui/readiness.ts`; `src/cabin/readiness.ts`; `src/cabin/ui/turnovers.ts`; `src/cabin/ui/calendar.ts`; `tests/readiness.test.mjs`; `tests/readiness-browser.test.mjs`; `tests/turnovers.test.mjs`; `tests/cabin.test.mjs`; `docs/day-board.md`.

Remaining: The chosen property-local day now lists all confirmed stay departures, scheduled checkout from the reservation/home, actual checkout time and source from guest confirmation or current cleaner and staff evidence, explicit unknowns and source links even without another arrival or turnover. Existing readiness cards show the next arrival, cleaner/window, locally generated code state and photos with the readiness summary. Multiple Eastern/Hawaii homes, unrecorded departures, cancellations, role limits and source links are asserted; desktop/phone day selection and navigation exercised at 1440/390. Selected-day declined non-direct stay requests now retain their historical reasons and exact request/overlap source links, including records older than the recent-request window. These are Cabin decisions. Verified guests can confirm checkout from their stay page once the stay has started. The board shows the first confirmation in the home's time zone with Guest portal as the source. Checkout hides door codes, arrival instructions and guide downloads from the guest portal. Tests cover retries after restart, refusal of another stay's session, the requirement to complete cleaning, photo and readiness checks, continued approval of unaffected calendar drafts, and retention of the checkout evidence after archive restore. Lock-event checkout, provider-confirmed access, channel-side declined or expired outcomes and the full five-home integrated acceptance journey remain open. Whole-clause acceptance needs real OTA accounts for externally acknowledged decisions and a connected lock provider for access confirmation. See `docs/lock-sandbox.md`.
<!-- contract-status:OPS-008:end -->

<!-- contract-status:AGENT-004:start -->
AGENT-004 · Optimize profitable occupancy without breaking readiness · partial.

Evidence: `src/cabin/direct/rules.ts`; `src/cabin/promotions/recommendations.ts`; `docs/promotions.md`; `tests/promotions.test.mjs` — Direct bookings shows forecast net and current inventory, cleaning and contribution blockers. Property-scoped approval rejects stale prices and saves one unsent draft across concurrent requests and restart. Sending and guest acceptance recheck current stay rules.

Remaining: Booking-pace and external pricing feeds, approved live channel rate publication, and end-to-end proof that a purchased recommendation updates operations and access and realizes owner net against its forecast.
<!-- contract-status:AGENT-004:end -->

<!-- contract-status:RES-004:start -->
RES-004 · Stay rules, fees and cancellation policies · partial.

Evidence: `tests/direct.test.mjs` — “direct booking enforces dated rates, notice, buffers, saved terms and checkout refusals” (effective date boundaries, weekday matching and fallback, exact nightly breakdown and total, advance notice, booking window, preparation buffers including linked physical rooms, stale terms, signed checkout and retained cancellation policy after restart); “a signed direct checkout receives Stripe test payment, verifies identity, holds a deposit and closes every channel export” (paid total and fees); “PAY-003 settles approved claims, rent refunds, saved cancellations and changes once with receipts and balanced tax and owner books” (saved cancellation settlement); `tests/quotes-browser.test.mjs` — “dated native rates and preparation settings govern the guest breakdown and refusal on desktop and phone” through `tests/direct-rules-browser.mjs` (native settings, priced breakdown and refusal at 1440 and 390); `tests/direct.test.mjs` — “RES-004: property weekdays govern guest checkout and staff quotes without changing confirmed stays” (manager form, property-scoped staff authorization, weekday refusals including stale guest checkout, valid guest checkout, pending quote revalidation and confirmed stay retention after restart); `tests/direct-rules-browser.mjs` (weekday settings and guest refusal at 1440 and 390, with refusal before Stripe setup); `tests/quotes-archive.test.mjs` (weekday settings and quoted terms survive restore); `docs/direct-bookings.md`.

Remaining: Native quotes and direct checkout support dated seasonal and weekday rates, notice, booking windows, preparation buffers and per-property check-in and checkout weekdays alongside the existing stay limits, gaps, occupancy, cleaning and extra-guest fees. Saved cancellation terms already exist and remain frozen. Still open: pet fees, effective-dated cancellation policy selection, inclusive fee and tax options, and consistent OTA rate and restriction publication with named unsupported restrictions and actual accepted channel readback. Authorized Airbnb, Vrbo and Booking.com host listings and sessions remain an external dependency; synthetic edges do not prove live publication. Per-channel adjustments and length discounts belong to PRICE-002.
<!-- contract-status:RES-004:end -->

<!-- contract-status:PRICE-003:start -->
PRICE-003 · One rate sent to every channel · partial.

Evidence: `tests/direct.test.mjs` — “PRICE-003 compares 60 nights, keeps assigned drift across reloads, and clears it on a matching public observation” (native schedule parity, dated rates and floors, deliberate markup and fees, scoped entry, durable assignment and fresh matching clearance); `tests/quotes-browser.test.mjs` — “the rate comparison fits desktop and phone and accepts a public price through the staff form” (including stale form refusal); `tests/archive.test.mjs` (observation and assignment round trip); `docs/native-pricing.md`..

Remaining: Live publication of rates, fees and restrictions to authorized channel listings, accepted price readback, automatic drift detection and one-step republish remain open.
<!-- contract-status:PRICE-003:end -->

<!-- contract-status:API-001:start -->
API-001 · Documented API, webhooks and Zapier automation · partial.

Evidence: `docs/reservation-api.md`; `src/cabin/http.ts`; `src/cabin/permissions/reservation-api.ts`; `src/cabin/reservations/commands.ts`; `tests/reservations.test.mjs` covers v1 manual direct reservations, concurrent retries, pagination, cross-home isolation, AUTH-002 property/action grants, revocation and offboarding; `tests/archive.test.mjs` covers reservation and retry receipt restore with fresh credentials.

Remaining: Other domain APIs, signed webhook delivery and replay, and live Zapier consumption remain open.
<!-- contract-status:API-001:end -->

<!-- contract-status:SYNC-006:start -->
SYNC-006 · Inventory holds, measured closure latency and double-booking prevention · partial.

Evidence: `src/cabin/inventory.ts`; `src/cabin/storage.ts`; `src/cabin/ical-export.ts`; `src/cabin/channel-agent/`; `src/cabin/ui/channels.ts`; `src/cabin/direct/stop-sell.ts`; `tests/cabin.test.mjs`; `tests/channel-agent.test.mjs` (SYNC-006 fake-clock browser receipts and direct checkout)..

Remaining: Version-guarded unit/night allocation, iCal exports and browser closure jobs are implemented. Channels measures inventory commit to browser confirmation for each tracked closure, assigns missing receipts after two minutes to the installation owner, and offers a durable per-home pause for new direct checkout. The synthetic browser test covers all three channels, a delayed confirmation across restart and a saved stay during stop-sell. Remaining: live API submission and confirmation timing, live channel evidence, public-door direct/OTA allocation race and assigned late-collision recovery.
<!-- contract-status:SYNC-006:end -->

<!-- contract-status:MESSAGE-001:start -->
MESSAGE-001 · Unified channel, SMS, email and WhatsApp inbox · partial.

Evidence: `src/cabin/inbox/threads.ts`; `src/cabin/inbox/inbound.ts`; `src/cabin/inbox/deliver.ts`; `src/cabin/inbox/adapters/twilio.ts`; `src/cabin/inbox/adapters/booking.ts`; `src/cabin/ui/inbox.ts`; `src/cabin/http.ts`; `tests/inbox.test.mjs` — “MESSAGE-001: reservation email attachments download once with exact bytes and obey property grants and erasure”.

Remaining: One thread per guest, keyed by the email (else phone) on their stays, joins every stay from any channel or direct, guest email routed to the install's address (Reply-To honored, quoted history left out, other addresses refused unread), the host's replies by email threaded under the guest's message, and submitted, sent, suppressed, unavailable and failed states. Twilio texts and Booking.com messages run through adapters tested only against documented-shape fixtures: texting waits on the owner's US A2P registration and Booking.com on a connectivity partner account, and the page says so. Reservation-matched guest email retains photos and PDFs for download by staff with inbox access to the message’s property. Multipart replay retains one copy of each file, and reviewed guest erasure removes the files and their download links. Remaining: full Airbnb and Vrbo messaging, WhatsApp, attachments from other channels, and inquiry and alteration actions.
<!-- contract-status:MESSAGE-001:end -->

<!-- contract-status:PAY-004:start -->
PAY-004 · Protection partners and chargeback casework · partial.

Evidence: `src/cabin/direct/chargebacks.ts`; `src/cabin/direct/chargeback-ui.ts`; `tests/direct.test.mjs` — synthetic dispute opened from reservation payments; review covers the UTC response deadline, signed agreements, guest correspondence and completed turnover evidence. Revising evidence or the deadline requires fresh approval. The approved JSON packet preserves evidence, photo bytes and the deadline across restart for manual submission; `tests/archive.test.mjs` verifies the same download after a public CLI export and import while reservation service stays paused.

Remaining: Partner enrollment, provider outcomes and reservation or owner adjustments remain open.
<!-- contract-status:PAY-004:end -->

<!-- contract-status:GUEST-003:start -->
GUEST-003 · Reviews and consented repeat-guest marketing · partial.

Evidence: `src/cabin/inbox/deliver.ts`; `src/cabin/guests/feedback.ts`; `src/cabin/issues/records.ts`; `tests/lifecycle.test.mjs` proves one post-checkout request, 14-day expiry, private rating and comment, and one Stay Recovery case for ratings of 1 or 2 with scoped host assignment and recorded resolution; `tests/archive.test.mjs` covers portable feedback and inactive links; `docs/lifecycle-messages.md`.

Remaining: Public channel review tracking and approved scheduled replies, consented Mailchimp sync and opt-out propagation, campaign attribution, and separately scheduled thank-you messages remain.
<!-- contract-status:GUEST-003:end -->

<!-- contract-status:SYNC-005:start -->
SYNC-005 · Listing content and distribution · partial.

Evidence: `src/cabin/listings/review.ts`; `src/cabin/ui/channels.ts`; `tests/listing-reviews.test.mjs`; `tests/archive.test.mjs`.

Remaining: Managers review property and booking-site content, preserve channel description overrides, and approve current revisions for per-channel JSON downloads using only selected gallery photos. The archive round trip retains the approved update and original photo bytes, and property erasure removes its listing review records. Live OTA publishing, supported fee mapping, provider acceptance and rejections, and approved Google Vacation Rentals connectivity and referrals remain open.
<!-- contract-status:SYNC-005:end -->

<!-- contract-status:FIN-009:start -->
FIN-009 · US owner and contractor tax reporting · partial.

Evidence: `src/cabin/taxes/workpapers.ts`; `src/cabin/taxes/workpapers-ui.ts`; `migrations/core/0070_1099_workpapers.sql`; `tests/taxes.test.mjs`; `tests/tax-periods-browser.mjs`. Explicit whole-portfolio grants guard the year-end review and accountant CSV. Paid evidence reconciles to export totals, unpaid invoices stay outside the workpaper, same-year reversals must match the original review, and frozen CSVs retain their exact bytes. The synthetic journey exercises desktop and phone, rejects cleaner and property-limited access, and checks isolation between installations. `docs/portable-records.md` documents workpaper data omitted from ordinary archives.

Remaining: Restricted W-9 and tax ID custody, authorized partner submission, acceptance and rejection, filing corrections, and recipient delivery remain open.
<!-- contract-status:FIN-009:end -->

<!-- contract-status:SYNC-007:start -->
SYNC-007 · Inspectable sync failures and safe recovery · partial.

Evidence: `tests/calendars-sync.test.mjs` exercises retained holds across restart, HTTP-date and fallback retries, a ten-attempt history, and a single confirmed recovery when a manual sync overlaps the due poll. Failed iCal reads retain existing holds and keep the assigned exception open until a successful read. `tests/archive.test.mjs` round-trips retry history and verifies explicit reconnection. See `src/cabin/channels.ts`, `src/cabin/ui/channels.ts`, `tests/cabin.test.mjs`, `src/cabin/channel-agent/`, `scripts/channel-agent/` and `tests/channel-agent.test.mjs`..

Remaining: Provider event ordering, push throttling, uncertain-write reconciliation and live channel proof remain pending.
<!-- contract-status:SYNC-007:end -->

<!-- contract-status:OPS-005:start -->
OPS-005 · Stay-bound smart-lock automation · partial.

Evidence: `src/cabin/codes.ts`; `src/cabin/dispatch.ts`; `src/cabin/locks.ts`; `src/cabin/guest.ts`; `tests/turnovers.test.mjs` (line 15); `src/cabin/locks/backup.ts`; `src/cabin/readiness/backup.ts`; `src/cabin/portal/stay.ts`; `tests/guest-portal.test.mjs` (OPS-005); `tests/archive.test.mjs` (DATA-001); `docs/backup.md`.

Remaining: Every confirmed stay gets a guest code valid check-in to check-out and each assigned turnover a cleaner code for its window, without staff action; windows move with the stay and codes are revoked on cancellation or reassignment; the guest sees theirs on a secret stay page. Codes are pushed through a Seam adapter tested only against Seam-shaped fixtures: the owner's lock account is not connected, so codes are set by hand and the page says so (unavailable on RER Managed until its provider relay). A human may approve early arrival from the inbox only after verified readiness, moving the guest and preceding cleaner windows with one confirmation (`src/cabin/inbox/arrival.ts`, `tests/replies.test.mjs`). Readiness lets a manager report an observed lock failure, assign one blocking repair per stay and home, and approve time-bound backup instructions in the verified guest portal. Repeated submissions reuse the open repair. A fresh report after closure creates a new blocking repair and requires fresh approval. Tests cover scoped assignment, release after agreement, identity and payment checks, and withdrawal on repair closure or cancellation. Portable archives retain the repair history and retired approval metadata. Private instructions require fresh approval after restore. Automatic battery/offline alerts and complete device verification are still open. Held-key read-only discovery on 23 October confirms one sandbox Schlage Encode; the provider list has no RemoteLock entry, so the required eight-family journey needs an authorized RemoteLock-capable connection outside this held route. Metadata is not provisioning proof; `docs/lock-sandbox.md`.
<!-- contract-status:OPS-005:end -->

<!-- contract-status:RES-005:start -->
RES-005 · Linked rooms and whole-property inventory · partial.

Evidence: `tests/cabin.test.mjs` — “linked physical rooms preserve independent capacity through source cancellation and whole-home sale” (explicit room assignment, independent room B, room and whole-home refusal, source cancellation, surviving holds, both room exports, exclusive checkout, blocks and retained source conflicts); `tests/quotes-browser.test.mjs` — “RES-006: staff issue and revise a quote, then a mobile or desktop guest signs and completes one checkout” (saved assignment, quote and checkout refusal before payment, source cancellation, signed whole-home checkout and both room exports; property, calendar, refusal, quote and confirmation screens at 1440 and 390); `tests/channel-agent.test.mjs` — “channel agent connects isolated profiles, closes other channels from an iCal booking, and safely reopens its own closures” (separate listing profiles on the same channel, duplicate listing refusal, both rooms closed on all three channels, acknowledged synthetic browser outcomes, isolated disconnect and reconnect, restart and refusal to reopen while another room holds capacity; native connection forms and outcomes at 1440 and 390 through `tests/linked-channel-browser.mjs`); `tests/quotes-archive.test.mjs` — “RES-006 / DATA-001: public archive restore retains quoted terms without reviving links, inventory holds or email” (physical assignments survive archive); `tests/reservations.test.mjs` — “RES-005: staff assign one free physical room for the entire stay” (staff forms, saved physical assignment after restart, room and whole-home blocks, exclusive checkout, property grants and competing bookings for the last room); `docs/shared-inventory.md`..

Remaining: Native physical-unit inventory and automatic room assignment for staff bookings are built. Still requires an authorized actual OTA room sale and cancellation, whole-home sale, accepted room closures and reconciled acknowledgments from every connected channel. Synthetic source calendars, browser edges and exports do not prove those receipts.
<!-- contract-status:RES-005:end -->

<!-- contract-status:SITE-002:start -->
SITE-002 · Hosted vacation-rental demo · partial.

Evidence: `src/demo.ts`; `src/cabin/demo/`; `src/modules/demo/`; `deploy-demo.json`; `.github/workflows/run-demo.yml`; `src/site/shell/links.ts`; `tests/demo.test.mjs`; `tests/demo-booking-browser.test.mjs`.

Remaining: Fictional rental data, demo effect suppression, a hosted-demo workflow and a direct homepage demo URL exist. In the local demo Worker, desktop and phone visitors can open Laurel Ridge Cabin from Calendar, sign its rental agreement and simulate payment. The booked nights close in that sandbox alone, with zero Stripe requests from the browser or Worker. Repeating confirmation retains one booking and receipt. Simulated receipts are ineligible for processor journals, provider refunds and tax filing evidence. Public host availability, scheduled sandbox expiry with storage/log/backup erasure and the full hosted visitor journey remain unverified.
<!-- contract-status:SITE-002:end -->

<!-- contract-status:GUEST-004:start -->
GUEST-004 · Automated host reviews of Airbnb guests · partial.

Evidence: `src/cabin/reservations/host-reviews.ts`; `src/cabin/reservations/host-reviews-ui.ts`; `tests/reservations.test.mjs` (frozen-clock Cron, Reservations forms, scoped home transfer and erasure); `tests/archive.test.mjs` (read-only restored history).

Remaining: Staff see Airbnb review deadlines and can pause preparation, edit and copy a draft, or record a review they submitted on Airbnb. Cabin prepares one draft per eligible reservation using its home's approved template, configured delay, star ratings and optional private note. A home transfer retires the previous home's draft. Remaining work includes a template pool, detecting reviews directly from Airbnb, authorized posting and acknowledgment, and assigning refused posts before the deadline.
<!-- contract-status:GUEST-004:end -->
