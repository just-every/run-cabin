# Fernleaf Field Services

Fernleaf is a fictional 40-person grounds-maintenance company in Portland,
Oregon. North crew covers St Johns, Central crew covers Buckman and East crew
covers Gateway. A dispatcher assigns jobs. The crew lead accepts the visit and
returns its checklist and photo. Each customer's ticket lets dispatch reconcile
the visit with the customer's own maintenance system.

Run this example in its own checkout with its own local database. Before its
first `rer dev`, apply these public source settings from that checkout:

```sh
cp examples/fernleaf-field-services/branding.json src/branding.json
cp examples/fernleaf-field-services/work-orders.json src/cabin/work-orders/defaults.json
node scripts/edition-authoring/cli.mjs lock
node scripts/edition-authoring/cli.mjs check
rer dev
```

Finish setup through the private link RER prints. If the container stalls during
setup, see [local launch recovery](../../RUN-LOCALLY.md#launch-with-one-command).
In **Move in**, paste `sites.csv` under the property-register import, review and
approve. In **Direct
bookings → Your booking website**, enter the brand, welcome introduction, search
description, and optional page from `customer-site.json`. Save and open `/book`
and `/book/pages/site-access` locally. The existing website editor stores this copy in
the database. Leave rental listings and payment providers disabled.

In **Properties & people**, give the North crew lead the
[maintenance grant](../../docs/team-access.md#try-a-narrow-maintenance-grant-locally)
for St Johns Commons. As dispatcher on **Maintenance**, create **Prune west
courtyard hedges** at St Johns Commons, use customer ticket `SJ-431`, assign
the crew lead, and clear the arrival block for routine grounds work. Add
**Check irrigation pressure** at Gateway Trades Campus with ticket `GT-217`.
Search by `sj-431` and download the matching references CSV. As crew lead,
accept and complete the first job using all three checks and a photo. The
Gateway task and its ticket are outside the grant.

Commit the branding, work-order settings, and regenerated source lock in your
adapted checkout. Before upgrading or moving, retain the exact business source revision and a
[private archive](../../docs/backup.md). In a restored copy, check the public
site copy, both tickets as owner, the retained photo, and the North crew lead's
grant. The new-work checklist comes from source. Existing orders retain the
checklist recorded when they were created.
