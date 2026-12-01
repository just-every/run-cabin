# Departures on the readiness board

Open **Readiness** and choose a day. **Departures** lists every confirmed stay ending on that date at its own home, including stays with no next arrival or cleaning job. Cancelled stays and inventory blocks do not become guest departures.

Each departure shows its guest, channel and scheduled checkout in the home’s timezone. A reservation’s saved departure time takes precedence over the home’s default checkout time. Missing current departure evidence is labeled unknown. Links open the source reservation and any current turnover.

Guests can choose **Confirm checkout** from their verified stay page from scheduled check-in until the stay link expires. The first confirmation for the current reservation revision appears on the scheduled departure day in the home’s timezone with **Guest portal** as the source, even without a turnover. Confirming checkout hides the door code, arrival instructions and guide files from the stay page. If there is no guest confirmation, the board uses a cleaner observation or staff entry from the current turnover. The arrival and readiness cards below still require cleaning, photos and arrival attestations. Lock-event checkout and provider-confirmed access remain open parts of OPS-008.

`tests/readiness.test.mjs` exercises multiple homes across Eastern and Hawaii timezones, cleaner and staff records, an unrecorded departure without a next arrival, cancellation exclusion, source navigation and role limits through the public app and command doors.

`tests/guest-portal.test.mjs` exercises early checkout and the withdrawal of guest access details, refusal of another stay’s session, local display across the UTC date boundary, retries after restart, calendar draft approval and the separate cleaning and readiness requirements. The archive round trip in `tests/archive.test.mjs` also exercises checkout after the scheduled departure and checks that the imported day board still shows the original confirmation.

## Declined requests

The selected board also lists every declined non-direct stay request whose requested nights include the chosen property-local day (arrival inclusive, checkout exclusive). Each card retains the recorded reason and links to the exact request and the overlapping reservation when retained. Old request links open that record even after it leaves the twelve most recent requests. The recorded reason is historical: a later cancellation of the conflicting stay does not change the original decision. Direct requests, inventory blocks and accepted requests are excluded from this panel.

“Declined in Cabin” describes the local decision only. Channel-side declines and expired requests remain open OPS-008 requirements.
