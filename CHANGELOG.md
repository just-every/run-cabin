# Changelog

## 0.1.19 — 2027-01-02

In the **Amend guest, dates, home or price** form on a stay, **Change preview · not saved** now names the current home and the proposed home in full. You can compare them before you save. Both names stay visible while the dates need correcting. If you haven’t picked a different home, the preview says **Home unchanged** and names it.

**Check by hand first**

- The comparison is for display only. It doesn’t check availability, recalculate prices or move a turnover. Review the dates, guest and every agreed term and amount yourself.
- Two homes with the same name still look the same. **Current home** is the home that was saved when the page loaded, so reload the stay before comparing. If you see **Current home not listed**, find out why before saving.
- **A guest may still be waiting for a reply.** When email is suppressed, as in development mode, the Inbox can show a guest’s message as answered although nothing was sent. Open the thread and look for **Not sent: development mode sends no email**. Confirm delivery separately with the guest or your mail provider. This release doesn’t change that.

**Compare before saving**

1. Open the stay, then open **Amend guest, dates, home or price** and choose the new **Home**.
2. Read **Current home** and **Proposed home** in the preview. Compare the other fields with **Reservation terms and history**, including nights, last night, rent, fees, tax and total.
3. Choose **Save exact amendment** only for an agreed change. Otherwise choose **Discard unsaved edits** and reopen the stay to confirm the saved values.

No migrations or settings changes. Keep rer 0.2.282.

**Returning to v0.1.18.** Save or discard all open edits, then stop the app. Use the signed v0.1.18 release with its own lockfile, the same store and settings, and rer 0.2.282. There is no migration to undo. Don’t restore a backup or repeat earlier work. A restore would lose later work, and repeating work could apply it twice. Reopen the stay and check the home, dates and every term by hand. In v0.1.18 the preview says **Different home** without naming either home, and says nothing about the home while the dates are invalid.

## 0.1.18 — 2026-12-27

When the browser’s **Back** button restored a home or date change, folding **Amend guest, dates, home or price** could hide the unsaved edit. The folded summary now says **Unsaved home change**, **Unsaved date change** or **Unsaved home and date changes**. The label clears when you restore the saved home and dates. Nothing saves automatically. The booking stays unchanged until you save.

Rely on the label only for home changes and edits to valid original **Arrival** and **Checkout** dates. It doesn’t flag guest or price edits.

1. After **Back**, close the phone menu if needed and open the amendment even if there’s no label.
2. Compare every field with the saved home and **Reservation terms and history**. Check all terms and amounts, including nights, last night, rent, fees, tax and total.
3. Choose **Save exact amendment** only for an agreed change. To start over, choose **Discard unsaved edits** and reopen the stay to confirm the saved values.

The preview doesn’t check availability or recalculate rates. Pet fees remain estimates. In **Direct bookings**, “Saved.” after a price preview means Cabin added one activity log entry. No price or stay was saved.

No migrations or settings changes. Keep rer 0.2.282.

**Returning to v0.1.17.** Save or discard all open edits before stopping the app. Use the signed v0.1.17 release with the same store, settings and rer 0.2.282. Restoring a backup would lose later work. Reopen the stay and check every field, term and amount manually after **Back**. The folded summary in v0.1.17 can hide unsaved home and date changes.

## 0.1.17 — 2026-12-27

In v0.1.16, **Change preview · not saved** refreshed when the browser’s **Back** button restored edited dates. It now also refreshes when **Back** restores just the home, rent, fees or tax. Previously the preview could miss a home change or say “unchanged” beside an edited amount. Unsaved edits never change the booking.

1. After **Back**, close the phone menu if it’s open and reopen **Amend guest, dates, home or price** if needed.
2. Compare the fields with the saved home and **Reservation terms and history**. Look for **Different home** if you switched homes. For price edits, check each amount and the proposed total. Check the nights and last night against **Arrival** and **Checkout**.
3. To start over, choose **Discard unsaved edits** and reopen the stay. Confirm the saved values are back. Use **Save exact amendment** only for an agreed change.

The preview doesn’t check availability or recalculate rates. Pet fees remain estimates. In **Direct bookings**, “Saved.” after a price preview means Cabin added one activity log entry. No price or stay was saved.

No migrations or settings changes. Keep rer 0.2.282.

**Returning to v0.1.16.** Save or discard all open edits before stopping the app. Use the v0.1.16 source with the same store, settings and rer 0.2.282. No data change is needed. Restoring a backup would lose later work. After **Back**, check every field manually against the saved terms, including dates, home, rent, fees and tax. The preview can miss home or price edits again.

## 0.1.16 — 2026-12-27

When you change a stay's dates without saving, open another page and return with the browser's Back button, **Change preview** now counts the nights from the dates on screen. Until now it could show an old night count and an old last night beside your changed dates.

- **Only the preview was wrong.** It never changes the saved stay. The dates and amounts you type are proposed until you choose **Save exact amendment**.
- **After Back,** open **Amend guest, dates, home or price** again if it is closed. On a phone the menu can also come back open: close it first. Compare **Arrival** and **Checkout** with the number of nights and the last night. **Discard unsaved edits** brings the saved values back.
- **Still check by hand:** if you changed only the home, rent, fees or tax, the preview can say "unchanged" after Back while the field shows your edit. Read the fields themselves, or discard and enter the change again.
- **"Saved." after a price preview** in **Direct bookings** does not mean that a price or a stay was saved. The preview adds one entry to the activity log. This is the same as before.
- Pet amounts remain estimates.

Two test fixtures now stay within one local day when the checks run near midnight. This does not change the app.

No new migrations. Keep rer 0.2.282 and existing installation settings.

**Returning to v0.1.15.** First save or discard every open edit, because unsaved edits exist only in the browser. Stop the app, then use the v0.1.15 source with the same stores and settings. No data change is needed. **It brings the fault back:** after Back, count the nights yourself from **Arrival** and **Checkout**, or discard the edit. Do not import the backup for an ordinary return, because that loses later work.

## 0.1.15 — 2026-12-27

Keep saved nights, rates, fees and tax visible alongside unsaved departure and Direct previews. Optional pet estimates remain previews.

No new migrations. Keep rer 0.2.282 and existing installation settings.

## 0.1.14 — 2026-12-25

Pausing agents now also holds the preparation tokens you made for your own scripts. Until now a script could go on preparing drafts while agents were paused. A date is no longer masked because a door code has the digits of its year.

- **What stops while agents are paused:** the three commands of a preparation token, for calendar reviews, turnovers and owner statements. It holds for **Pause** under **Agents** and for **Stop all agent work** in your Business. Nothing is saved, and the script reads why. After **Resume** in the same place the same token works again.
- **When the link to your Business was ended,** every preparation token made before that is over for good. You can make a new one. **Let Cabin's AI go on** in the Inbox is only for this case and does not bring a token back.
- **Your own agent keys** from **Agent access → Make or stop a key** also end at once when the link is ended. Until now they worked on for up to 15 minutes, and so did a key made afterwards. The page for keys says so.
- **Agent access** shows for each token whether it is active, paused, ended, expired or revoked, and why. An expired token was shown as active before.
- **Dates:** with a door code such as 2026, dates in that year were shown as "[restricted]-10-12" to agents and to some team members. They stay whole now. The code itself is still masked everywhere else.
- What you and your team do in the app goes on while agents are paused.

**Who was affected.** Cabins from v0.1.1 to v0.1.13 with a preparation token under **Agent access**, linked to a Business or not. A token prepares drafts only: a person approved everything that went further. Your own agent keys exist since v0.1.12, and only a Cabin whose link to a Business was ended was affected there.

**What to check after the update**

- Under **Agent access**, read the state of each token and revoke those you no longer use. A token that is paused, or that ended with the link, can still read Cabin's records until you revoke it.
- If you ever paused or stopped agents, look at the calendar reviews, turnovers and owner statements that still wait for approval. Approve only what you expected.
- If the link to your Business was ended and you had a key of your own, look under **Agents** at what it did in the 15 minutes after that.
- If agents are paused now, your scripts are refused as soon as the update runs. Resume agents if you want them to go on.

There are no migrations.

**Returning to v0.1.13.** Use its source on the same stores. There are no migrations and no data change is needed. **It brings the fault back:** in v0.1.13 a preparation token prepares drafts while agents are paused, and one that had ended works again. Before you return, revoke the tokens under **Agent access**. If the link to your Business was ended, also stop your keys under **Make or stop a key**. A revoked token stays revoked after you update again, so make a new one then.

## 0.1.13 — 2026-12-25

Pausing or stopping agents now also stops Cabin's own AI. Until now it did not: Cabin went on writing AI drafts and sending automatic replies to guests.

- **What stops:** AI drafts, automatic guest replies, AI wording for stay recovery and the channel browser agent. It holds for **Pause** under **Agents**, for a pause in your Business and for **Stop** in your Business, and also for work that had already begun.
- **What guests get meanwhile:** each question waits in the Inbox with a template draft, and the responsible manager is told at once. An automatic reply that was waiting to go becomes a draft. Scheduled messages, templates, reminders and replies a person sends go on.
- **After Resume** Cabin takes up, once, each question nobody has answered. It checks your reply rule, its hours and the saved facts again. A guest you answered yourself gets nothing more from the AI.
- **After Stop in your Business** that Business can no longer resume this Cabin. The owner chooses **Let Cabin's AI go on** in the Inbox. This does not link the Business again.
- The Inbox, Stay recovery, Channels and Agents pages say why the AI stands still and what starts it again. Buttons for AI help say it too.

**Who was affected.** Installs you host yourself, linked to a Business or not, from v0.1.1 to v0.1.12, that had saved an AI key or ran the channel browser agent. With an automatic reply rule switched on, guests could get automatic replies while agents were paused or stopped. Cabin on Managed hosting has no AI of its own. An agent policy that ran out is not a stop, before or now.

**What to check after the update**

- If you ever paused or stopped agents, open the Inbox and read the automatic replies sent in that time.
- If agents are paused or stopped now, Cabin's AI stands still as soon as the update runs. Resume agents, or choose **Let Cabin's AI go on**, if you want it.
- While it is held, the channel browser agent closes no nights. Close the nights of new bookings on your other channels yourself.
- A reply handed to the mail or message provider before the Pause cannot be called back.

There are no migrations.

**Returning to v0.1.12.** To return to v0.1.12, use its source on the same stores. There are no migrations and no data change is needed. **It brings the fault back:** v0.1.12 writes AI drafts and sends automatic replies while agents are paused or stopped. Before you return, remove the AI key under **Inbox → Drafted replies** and stop the channel browser runner if you want the AI to stand still. Drafts that wait for a person stay drafts there. After you update again, Cabin takes them up once agents are resumed.

## 0.1.12 — 2026-12-24

An owner's statement now counts only the owner's money. Lodging tax has its own line, is not income and carries no commission. Your own agent can do the jobs of a rental month, and the first yes it needs no longer depends on mail.

- **Lodging tax.** Cabin sets apart the tax it knows from the signed quote, the saved price, a paid extra or an approved refund. Statement, owner portal, owner email, CSV and PDF show it. Tax inside a channel payout stays unknown: the statement says so and counts the payout in full.
- **A late day** on a paid booking can be charged to the saved card as rent, with its taxes and a receipt. The deposit is not touched.
- **Returns and deposits.** Record that a stay ended early or that something is not back. A deposit hold stays while something is open, and the owner is told when Stripe ends it.
- **Guest messages** for a listing marked as having no door code no longer mention a code or a lock.
- **Your own agent.** Under **Agent access → Make or stop a key**, make a key that looks only, or looks and works. No Business account is needed. A working key can keep listings, record returns, charge late days, refund, close a month and record owner payments, within your agent policy. Without a policy, money waits for you, and so do its first owner statement and its first automatic guest message.
- **Linked to a Business:** a request that waits reaches the owner there at once. Opening Cabin from the Business is enough to answer it, without mail. The owner can turn records brought in by agents off and on under **Agents**.
- **Erasing a person** also closes agent requests that name them. Nobody can approve those afterwards.

**Which past statements to look at again**

- **Statements you already sent are unchanged.** Look again at each home's approved statements that contain payments from your booking page, direct reservations or paid extras with lodging tax. Beside each one Cabin shows how much tax it counted as the owner's money and the commission taken on it.
- To put that right, choose **Correct lodging tax that earlier statements counted as owner money** when you prepare a later statement for the same home and owner. It takes the tax back, returns the commission and names the statement. The same tax is never corrected twice.
- If a guest gets back tax that an old statement gave the owner, the statement with that refund corrects that part by itself.
- Month closes approved before this update keep their balance and are not corrected automatically. Tax that an earlier split counted twice in the ledger stays there. Reverse it by hand.

**What to know**

- A draft statement from before the update that counted known tax cannot be approved. Prepare it again. Posting a statement with tax to Pantry or QuickBooks now needs a separate lodging tax account.
- A late charge covers at most 30 days and does not move the calendar. Refund it in Stripe. A part refund counts in full until the rest is returned. Late-day tax is not in the tax filing register.
- Everybody signs in once more before they answer an agent's request in a linked Cabin. The session that set Cabin up, or one from `rer signin`, reads and pauses but does not decide. Business requests that were still waiting are closed, so the agent asks again.
- A signed agreement stays with the owner until the end date chosen at the erasure. A backup made before an erasure still holds the person. With a later backup given as `--journal`, Cabin refuses the older one (`staged_validation`): import the later one by itself. Without `--journal`, an older backup brings the person back. The hosted restore has no such check, so delete hosted backups made before an erasure.

Nothing here is tax or accounting advice.

Six migrations, 0073 to 0078, add four tables. They change no home, booking, payment or statement, and the update mails nobody.

**Returning to v0.1.11.** v0.1.11 runs on the updated stores. Keep the six migrations. Before you go back, make a backup **with v0.1.12**, because v0.1.11 refuses `rer export` on the updated stores. Post approved statements that set lodging tax apart to Pantry or QuickBooks first, because v0.1.11 refuses them.

- **Local copy:** stop the app, return to the v0.1.11 source and start it on the same stores.
- **Hosted copy:** rer 0.2.282 refuses `rer deploy --put-back` across these migrations, and a deploy of v0.1.11 is refused for the same reason. The way back is to activate the recorded v0.1.11 Worker version in Cloudflare on the same database. Then make no further `rer deploy` until you serve v0.1.12 again. This was not tried on Cloudflare, so rehearse it on a separate environment before you update.
- **Linked to a Business:** v0.1.11 answers the next renewal of the same policy with 409 `policy_stale`, and agents stop when the policy they have runs out. Run this once on the database after v0.1.11 is live:

  ```sql
  UPDATE agent_door_state SET envelope=json_remove(envelope,'$.receipt_sha256') WHERE id=1;
  ```
- **Statements:** v0.1.11 counts lodging tax as the owner's money again, also in refunds and corrections. Do not approve statements with lodging tax there. Late-day payments stay unmatched. Statements sent by v0.1.12 keep their totals, but their CSV and PDF read differently until you return.
- **Agents:** your own keys answer 401 until you update again. Erasing works, but it does not close agent requests that name the person.

## 0.1.11 — 2026-12-22

Monthly statements now pay each owner the right amount after damage charges, refunds and card fees.

- **Damage charges** taken through Cabin now match their stay and go to the owner in full, without commission. A payout line with no home holds up only the homes it could belong to, and the refusal names the line.
- **Refunds.** A confirmed refund is deducted on its own line, less its commission, even before a payout contains it. It counts once when that payout arrives. A refund that is not confirmed, or a cancelled stay with money still to return, is listed as **Not certain yet** and is in no total. A statement that ends below zero carries its balance into the next one.
- **A goodwill refund** leaves the signed agreement, door code and waiting guest messages as they are. The refund plan lists what else changes before you approve it.
- **Card fees.** Choose whether the owner or the manager pays them under **Properties & people → Management agreements**. The statement, owner portal and owner email say who pays. The choice applies to new reservations only. Existing agreements keep charging the owner.
- An agent can prepare a statement from matched payouts: leave `lines` out of `cabin.statements.prepare`.

**What to know**

- Statements already sent stay exactly as they were. The first new statement can deduct refunds confirmed before this update that no payout has brought yet.
- If you already took a refund off by hand in an entered statement, Cabin does not know and deducts it again. Check the refund lines before you approve. Entered statements never add refunds themselves.
- Homes with a structured owner split name such refunds and carried balances without deducting them. The monthly ledger close deducts them.
- A balance below zero on a statement approved before this update is not carried forward.
- A stay whose agreement an earlier refund already reopened is not repaired. The guest must sign again.
- Stripe rows imported from a file need the Payment intent ID on every row, refunds included. Otherwise a refund can be deducted twice.
- Missing settlement evidence still blocks that home’s close. After a fee correction the close pays the right amount, but its fee line still shows the fee first imported.
- In Pantry and QuickBooks, a card fee the manager pays is booked against management income.
- When a home has money for two owners in one month, a person must prepare each statement with that owner’s email. The agent tool cannot choose the owner.

Nothing here is accounting advice. Ask your accountant who should receive damage money and who should pay card fees.

There are no migrations.

**Returning to v0.1.10.** To return to v0.1.10, use its source on the same stores. No data change is needed, but v0.1.10 ignores the refund, carried-balance and card-fee choices saved by this version. Check these first:

- Approved statements with a line that ends **not in a payout yet**. If that refund’s payout is not in a later approved statement, v0.1.10 deducts the refund again. Wait for that statement, or add the amount back by hand afterwards.
- Approved statements that end below zero and are not yet carried into a later one. v0.1.10 drops that balance.
- Statements with refunds, carried balances or manager-paid fees that are not in Pantry or QuickBooks yet. Post them first, because v0.1.10 refuses them.
- Homes where the manager pays card fees, and damage charges not yet in a statement. v0.1.10 charges the fee to the owner and takes commission on the damage charge.
- Draft statements. Prepare them again in v0.1.10.

## 0.1.10 — 2026-12-22

A home can now email its owner when a guest stay is booked, moved or cancelled.

- **It is off until a manager turns it on, home by home.** Open **Turnovers**, then the home under **Turnover settings by home**, and set **Email the property owner** to Yes. An agent sets `ownerBookingMail` in `home.settings`.
- The email gives the home, the check-in and check-out dates and times, and a link to the owner sign-in page. It never names the guest.
- Only changes made after you turn it on are sent. Blocks, holds, the owner’s own stays, stays that have ended and records you moved in send nothing. Nothing is sent while the owner agreement keeps the calendar private.
- It goes to the owner address saved on the property. Co-owners are not emailed, and an owner cannot confirm in Cabin that they will be there. Hosted email needs a mail provider.

There are no migrations.

**Returning to v0.1.9.** To return to v0.1.9, use its source on the same stores. No data change is needed. v0.1.9 sends no new owner emails. It keeps each home's choice without using it, so homes set to Yes start emailing again after a later upgrade. Let owner emails that are still waiting go out first, because v0.1.9 would add a staff link to them.

## 0.1.9 — 2026-12-16

- A paired Business can verify the configured active owner through Cabin’s signed, read-only status check. Verification leaves owner setup and access permissions unchanged.
- Cabin uses Base’s 0.2.223 status handler and grant verifier. The rer CLI stays at 0.2.193. There are no migrations.

## 0.1.8 — 2026-12-16

- Find Statements, Books, Lodging taxes, 1099 workpapers and Trust ledger under Money & taxes. The sidebar opens the group for the current page.
- Fold away Calendar filters to see more stays. The month view shows the month and year, and selected property and channel filters stay visible.
- No migrations. Cabin keeps rer 0.2.193.

## 0.1.7 — 2026-12-04

- Cabin pins rer 0.2.193 and refreshes the Base agent door conformance checks. The checks reread policy-bound results before retrying after a blocked operation.
- Mail-enabled owner smoke uses a mailbox verified on this installation through a fresh confirmed sign-in or a verified identity-provider installation claim. Confirm again after restore.
- Migration `0072_owner_mail_proof.sql` adds installation-local proof. Existing claim history does not establish mailbox proof.

## 0.1.6 — 2026-12-04

- Cabin pins rer 0.2.191. Deployment smoke uses the shared owner-mail proof to check sender acceptance. Explicitly disabled mail is reported as unrun.
- The inherited [agent instructions](AGENTS.md) include local setup, update, backup and restore commands. There are no migrations.

## 0.1.5 — 2026-12-04

- Cabin uses rer 0.2.190. Company setup answers give the agent a branded workspace and a direct-booking page with the company’s listings and house rules.
- The refreshed Base MCP door offers scoped rental records and prepares drafts for native review. The [agent catalogue](docs/agents.md) lists the six tools.
- [Agent instructions](AGENTS.md) inherit Base’s setup, adaptation and update workflow. This release has no migrations.

## 0.1.4 — 2026-12-03

- **First-run listings and house rules from `rer setup --answers`.** `rer setup --answers FILE` with a `company` object (`name`, `timeZone`, `address`, `about`, `offers`, `houseRules`) writes `src/first-run.json` and opens `/book` with the company's listings, nightly rates, amenities and house rules once as the installer, never over properties, direct homes or website settings the owner already created, and never in demo mode. `rer_first_run` is excluded from portable archives so backups restore cleanly.
- **Pin rer 0.2.179 and refresh deployment health.** Pinned `@runeditrun/rer` moves from `0.2.177` to `0.2.179`, and `src/base/deployment-health.ts` is refreshed so `/health` reports the deployed version.
- **Lobby product credit.** The installed Lobby continues to credit Cabin when a company rebrands `src/branding.json`.

## 0.1.3 — 2026-12-02

rer 0.2.177: restore holds restored staff until admitted

## 0.1.2 (1 Dec 2026)

- The workspace, owner portal and staff mail use the setup name. The workspace wordmark wraps on small screens.
- Pin rer 0.2.161 (from 0.2.134): `rer setup` then `rer deploy` publishes the setup name with no commit step.
- The company agent door and Business settings move to Base f2a1828c (rer 0.2.158): a Business token is refused until the Business's first signed policy binds it, linked executions keep only their decision's Business membership, and erasing a person retires them from the Business roster. Back up first; migrations `0070_agent_door_relay_privacy.sql` and `0071_business_retired.sql` apply forward only.

## 0.1.1 (27 Nov 2026)

**Back up first** (OPERATIONS.md: a local export, or the hosted backup), then pull, `pnpm install --frozen-lockfile` and `rer setup` locally or `rer deploy --environment <name>` hosted; the 23 new migrations apply in filename order.

- **Mail off.** `MAIL_PROVIDER=none` needs no sender or key and sends nothing; the owner signs in with `rer signin` from the deployment checkout. `MAIL_PROVIDER` and `MAIL_FROM` are public settings with empty defaults, so a deploy that sends mail names its provider with `MAIL_FROM` and `MAIL_API_KEY`. Pinned rer moves from 0.2.47 to 0.2.134, and Cabin starts from a fresh source checkout.
- **The company agent door.** Bounded reads and drafts, specialist prompts and generated agent documentation over one MCP door, with Business settings and people bound to native members.
- **Money.** Native QuickBooks synchronization of reviewed, frozen mappings; dated native rates and preparation rules; pricing floors enforced across discounts; quarterly tax reviews; allocated corrections refused in frozen statement periods.
- **Homes and channels.** Linked room listings share physical inventory; exact stay alternatives and durable provider interruption recovery; guest lock recovery.
- **People and access.** Member scopes, guest sessions, report sharing, inbox search and erasure of shared inquiry context.
- **The Run demo** redeploys on each published release.
- Migrations: 0022_ledger.sql, 0023_audit.sql, 0028_owner_operations.sql, 0029_taxes.sql, 0030_owner_blocks.sql, 0031_verification.sql, 0032_provider_sharing.sql, 0033_restore_review.sql, 0034_erasure.sql, 0035_provider_security.sql, 0036_booking_website.sql, 0057_member_scopes.sql, 0058_guest_sessions.sql, 0059_report_sharing.sql, 0061_page_reads.sql, 0062_inbox_search.sql, 0063_dependency_keys_sealed.sql, 0064_quickbooks.sql, 0065_agent_door.sql, 0066_business_settings.sql, 0067_business_people.sql, 0068_agent_people.sql, 0069_agent_door_refresh.sql.

### Also

- **Homepage.** The run site's homepage follows one stay end to end, on the page structure the owner approved on 17 October 2026: Megan Ortiz's Lake Loft stay from the booking that closes every channel, through her messages, the turnover, a cleaner who cancels the morning she arrives, the payout on the owner's statement and her next stay booked direct, then moving in from another system. Every drawing is HTML; the claims it makes are in `docs/CLAIMS.md`.

## 0.1.0 (18 Oct 2026)

Cabin's first release: vacation-rental operations for US hosts and property managers, a free, open source replacement for the day-to-day work of Guesty, Hostaway or OwnerRez. It runs on your own computer or in your own Cloudflare account, keeps every booking, guest and payout in your own database, is MIT licensed and charges nothing.

### What an owner gets

- **Homes and people.** Add homes with their owner and management commission, and managers and cleaners with separate access. Invite them to sign in (a hosted Cabin emails the invitation). Cleaners see only their own jobs and the Maintenance page.
- **Calendars both ways.** Paste each home's Airbnb, Vrbo and Booking.com calendar links. Cabin reads them every 15 to 60 minutes and shows when each last synced and any error. It publishes its own calendar link per channel, listing every night held anywhere else, direct bookings included. A request for nights already held is declined with the stay it overlaps, and a collision that arrives from two channels is shown in red as a double booking to resolve.
- **Direct bookings.** Each home can have a public booking page with your nightly rate, cleaning and extra-guest fees, minimum and maximum nights, gap rule and state or county lodging tax. Guests sign your rental agreement, pay by card through your own Stripe account, pass a Stripe Identity check if you require one, and have a separate damage deposit held on their card. The hold is released a set time after check-out, or you capture part of it with a reason. A guest can be marked checked out only once their check-in time has passed. The payment receipt itemizes nights, cleaning and taxes and states the hold as it is.
- **Turnovers and door codes.** Every reservation, from any channel or direct, creates its turnover between check-out and the next check-in. The home's cleaner is emailed the window, the address and their own door code, and a moved or cancelled stay re-emails or cancels it. Each stay gets a guest code for its dates. Cleaners tick the checklist and mark the home ready with its required photos from their phone. A job finished after the next guests' check-in stays done and is labelled late. A job reopened because its stay or check-out time changed says why and can be marked ready again.
- **Readiness and maintenance.** Readiness shows, for any day, which homes are ready for their next arrival, with the turnover, photos and door code. A cleaner can report a broken thing with photos: it becomes a task for the home's maintenance person, and a blocking task keeps the home not ready.
- **Guest inbox.** One thread per guest joins their stays and emails. Check-in details with the door code, a checkout reminder and a review request go out on time in the home's time zone. They move with the stay and are sent again only when their words change. Guest email routed to your own address arrives in the thread, and every guest message gets a drafted reply (from your own Anthropic key, or a template) that waits for you to send it.
- **Stay recovery.** When a cleaner cancels or a guest reports a problem, Cabin proposes a backup cleaner, a new door code and a credit within the limits you set. You approve it, or the owner's automatic limit applies, and the case stays open until the home is confirmed ready.
- **Owner statements and portal.** Import Airbnb and Vrbo payout CSVs (and Stripe test payouts); each line is matched to its stay. Prepare a monthly statement with expenses paid from owner funds, approve it, and Cabin freezes it and emails the owner a link. Owners sign in separately and see only their own homes, stays and approved statements.
- **Books.** Post each approved statement once to your own [Pantry](https://run-pantry.com) books with a scoped integration credential, with the matched booking, payout, fee and expense evidence attached. Posting again never posts twice, and revoking the credential in Pantry shows a broken connection. For QuickBooks, download a QuickBooks Online journal CSV or a QuickBooks Desktop IIF file and import it yourself.
- **Move in.** Import homes, reservations, guests, owner balances and channel links from Guesty, Hostaway or OwnerRez CSV reports, or a simple property list. You see a preview with each refused row before anything is saved, then reconcile, sign off, and undo if needed.
- **Agent access.** An owner-made key lets an assistant read and prepare work that only a signed-in person approves.
- **Your data.** Run Cabin with `npx -y @runeditrun/rer dev just-every/run-cabin`, or in your own Cloudflare account with `rer deploy` and your own mail provider. `rer export` and `rer import` back up and restore Cabin on your computer, and `rer run backup:hosted` saves and restores a hosted Cabin.
- Pinned `@runeditrun/rer` 0.2.47.

### Not in this release

The homepage describes some things Cabin does not do yet:

- **Pricing connections.** There is no PriceLabs or Wheelhouse connection, and no single price sent to every channel. Prices are set per home for direct bookings only.
- **QuickBooks sync.** QuickBooks gets export files that a person imports; nothing syncs to QuickBooks Online. Pantry is posted live.
- **Channel messages and partner APIs.** Airbnb, Vrbo and Booking.com messages do not arrive in the inbox, and requests cannot be answered inside the channels. Those need partner accounts. Calendars sync by iCal, so a channel can sell a night before it next reads Cabin's link. Cabin flags the double booking but cannot prevent it.
- **Texts in the inbox.** Twilio texting is built but stays off until you complete Twilio's US A2P registration and add your keys. Guest replies by text need a hosted Cabin.
- **Smart locks.** Door codes are set on the keypad by hand. Pushing them to a lock needs your Seam account.
- **Review replies, lodging-tax filing and trust accounting.** Cabin does not reply to reviews. It records tax-filing references but does not file or remit tax. Statements record what the owner is owed but do not move money. Live Stripe payout matching needs a paid automatic USD payout. Live Guesty, Hostaway or OwnerRez API move-in is not included.
- On RER Managed hosting, provider connections (Stripe, Pantry, channel links) say "not available yet". They work on your own computer and your own Cloudflare account.

### Back up first

Cabin holds guests, owners, bookings and photos. Make a backup before you change anything, and keep it private.

**On your computer**, in your `run-cabin` folder:

```sh
rer dev --stop
rer export --output exports/cabin-before-0.1.0.rer
```

**Hosted**, from the folder you deploy from, with its `.rer` folder and `.env.cabin`:

```sh
rer run backup:hosted -- --env-file .env.cabin --environment NAME
```

Leave out `--environment NAME` if you deployed without one. `rer export` saves only the copy on your computer and refuses a hosted address. The hosted backup is one SQL file in `exports/`, readable only by you, and it never prints a download link. [Back up and restore](docs/backup.md) shows how to restore either into a fresh copy.

**If you ran Cabin from `main` before this release**, back up as above, then `git pull` and `rer dev` on your computer, or `git pull` and `rer deploy --env-file .env.cabin` for a hosted copy. Migrations `0001` to `0021` apply in order, forward only, and keep your data.

### Known issues

- Changing a home's check-out or check-in time reopens any turnover already marked ready whose window it moves, including one for guests who have already left that day. The job says why and can be marked ready again.
- On your computer, `rer dev --as` cannot sign in a cleaner or manager saved with the address of one of rer's built-in personas (`cleaner@dev.localhost`, `manager@dev.localhost`); add them with another address. This is rer's, not Cabin's.

### Fixed before release

- **The calendar names every stay and turnover.** Month (four weeks from today) is the default view. Each bar shows the longest whole-word form of its guest and nights that fits, down to initials, and never a word cut mid-way or a blank bar; selecting a bar opens its details. Turnover chips sit in a lane under the stays with the cleaner and window ("Luis 11 am–Sat 4 pm"), a status dot, and an amber outline when the next guests arrive the same day. A declined request is a dashed red bar in its own lane. Bars for Airbnb and Booking.com calendar stays say **Reserved** or **Blocked** with the channel, since those calendars name no guest.
- **The demo looks like a real business.** Its calendar files are written as Airbnb and Booking.com write them; guest names come from Vrbo and direct requests and from guest details the manager entered. Homes have addresses, times, default cleaners and direct rates; a Vrbo request is declined by Cabin's own overlap check; turnovers, door codes and scheduled messages are made as on any commit; three guests' questions wait with drafted replies.
- **One solid button per decision.** Destructive actions (Deactivate access, Revoke agent access, Disconnect, Cancel hold, Undo) are red outline and secondary ones outline. Sign-in settings open inside the workspace, the guest stay page has the Cabin frame, file inputs look like the other fields, and direct booking settings, approved statements, later turnovers and reassignment fold until opened. The rail fits a 900 px window.

- **A turnover marked ready late stays ready, and a reopened one can be finished.** Marking a home ready after the next guests' check-in time used to say "Marked ready" while Cabin reopened the job in the same moment, and every later **Mark ready** failed with "Records or access changed". Now the job stays done: the cleaner is told at once that it finished after the check-in, the job shows it, and Readiness shows that arrival with "Cleaning finished after this arrival". A job reopened because its stay or check-out changed says when and why, and marking it ready again works: photos it already holds are reused instead of stored twice, and new ones are added after them. Marking ready and reopening can no longer happen in one save: the cleaner would be refused with the reason instead.
- **Claims say what the code does.** The homepage claims table (docs/CLAIMS.md) and CONTRACT.md quote the page's own words for QuickBooks ("the books sync to QuickBooks") and mark it partial: Cabin writes QuickBooks CSV/IIF export files, and nothing syncs. "No double bookings" and the statement card's cleaning line are also partial, and several evidence cells were corrected. The homepage is unchanged.
- **Hosted backup never shows a download link.** `rer run backup:hosted` no longer passes Wrangler's output through, which included a one-hour presigned link to the whole database. It downloads straight to an owner-only file (mode 600 from its first byte), refuses to overwrite one, and prints only the path, row count and size; a Wrangler failure is shown with every link's query string removed.
- **Payment receipts state the damage hold as it is.** The receipt is written after the hold step runs, so a same-day booking's receipt says "Held on card" instead of "Not held yet — authorization needed"; a hold Cabin is still placing reads "Being placed on your saved card", and only a hold that needs the guest asks for their authorization. Receipts itemize nights, cleaning, extra guests and taxes, and the inbox labels them "Direct booking · sent automatically".
- **Scheduled messages are re-sent only when their words change.** A new check-out time no longer sends a second, identical review request marked "These details changed"; a checkout reminder or check-in details whose time or door code changed still go out again, marked Updated.
- **Cleaners see their report was saved.** After **Report it**, the job page says "Reported" and where the manager sees it, and the job lists what that cleaner reported. Marking a home ready and closing a task confirm the same way.
- **The local Twilio card** no longer asks for a 127.0.0.1 webhook: it says guest replies by text need the hosted Cabin (a tunnel does not work, since Cabin checks Twilio's signature against its own address) and how to check outgoing texts locally.
- **One time zone**: Agent access, approval history, statements, calendar reviews and move-in jobs show times in the home's own zone with its label (EDT), like the rest of Cabin.
- **Check-out after check-in only**: a direct-booking guest can be marked checked out only once their check-in time has passed; before that the stay says when.
- **Guest booking pages**: availability no longer lists stays whose checkout day has come, and the quote says when the damage hold is placed (right after payment when arrival is within 48 hours).
- **Docs**: the install line explains the PATH line the installer prints and that it appends to your shell's startup file; Hosting lists every optional setting, including `CABIN_WORKER_NAME`; Statements drops a note about Run Edit Run's own test account; the double period after "a hosted install sends it" is gone.
- **Direct bookings take payment on new Stripe accounts.** Stripe API `2026-09-30.endive` refuses `payment_method_types`, so on an account created on that version every Checkout Cabin started (the $1 connection test and every guest booking) failed with HTTP 400 and no guest could pay. Every Stripe request Cabin makes (Checkout for the stay and the deposit, the deposit hold, its release and capture, Stripe Identity, payouts and balance reads) now sends the `Stripe-Version` Cabin is tested against, `2026-09-30.endive`, and names card through `allowed_payment_method_types`, so accounts on older and newer default versions behave the same.
- **Guest booking page**: when Stripe refuses a checkout the guest is told that nothing was charged and how long their dates stay held, and gets **Try payment again**. Stripe's reason and the advice to look in the Stripe Dashboard stay on the host's Direct bookings page.
- **Smart-lock (Seam) and texts (Twilio) cards** say where the private settings file is (`.dev.vars` in the Cabin folder) and how to restart (`rer dev --stop`, then `rer dev`). Hosted, they name the Worker and print the exact `rer deploy --environment NAME --set-secret NAME --env-file .env.cabin` command instead of sending you to the Cloudflare dashboard.
- **Hosted backup** works for an install.sh install: `rer run backup:hosted -- --env-file .env.cabin [--environment NAME]` saves the hosted database to a file only you can read, and `--restore` loads one into a fresh hosted environment ([Backup](/docs/backup#back-up-a-hosted-installation)).
- **Guest inbox**: a returning guest's message is matched to their upcoming stay once the earlier stay's check-out time has passed, so the drafted reply quotes the right check-in. When a home's check-out time (or a guest's door code) changes after check-in details went out, Cabin re-sends them marked **Updated:** with the corrected code hours, until check-out. Write a message yourself has a subject field.
- **Smaller fixes**: local Inbox no longer says guest email "now arrives" at an address a local Cabin cannot receive; local export links say channels cannot reach them; channel link fields link to Airbnb's, Vrbo's and Booking.com's own calendar-sync steps; Books' Pantry step points at Pantry (or says to connect it first) and QuickBooks exports confirm in their own words; cleaners see door-code guidance meant for them; Readiness reads "Your home is ready" for one home; the owner portal counts only guest stays not yet checked out.
- **Hosting docs**: stop the local app before deploying, and rerun a first deploy that stops on a Cloudflare error.
