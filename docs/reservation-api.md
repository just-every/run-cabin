Use the Cabin v1 API to record manual direct reservations and read their status and dates. A reservation saved through the API appears in the same Reservations and Calendar views as one entered by staff. Cabin checks inventory and plans the normal turnover and scheduled work.

## Issue a credential for a home

1. As the installation owner, open **Properties & people**. Give a portfolio manager or reservation team member the specific home they need and select `reservations:read`, `reservation.create`, or both.
2. Invite the team member and have them sign in. Under **Reservation API credentials**, open **Issue credential for** that person. Select the home and give the integration a label.
3. Save the credential shown on the confirmation page in the integration’s secret store. Use the endpoint shown next to its label, with the origin of your Cabin installation. Send the credential in the `Authorization: Bearer <credential>` request header.

Each credential expires after 30 days. Select **Revoke credential** to stop it immediately. Changing the team member’s grant or deactivating them also invalidates existing credentials. Issue a new credential to rotate access, then revoke the previous one.

## Endpoints

All paths are relative to your Cabin installation.

| Method and path | Team action | Result |
| --- | --- | --- |
| `POST /api/cabin/v1/properties/{homeId}/reservations` | `reservation.create` | `201 Created` on the first successful request and `200 OK` on a replay. Both return the reservation and its path in the `Location` header. |
| `GET /api/cabin/v1/properties/{homeId}/reservations/{reservationId}` | `reservations:read` | `200 OK` with one reservation. |
| `GET /api/cabin/v1/properties/{homeId}/reservations?limit=50` | `reservations:read` | `200 OK` with `{ "reservations": [...], "next": null }`. Pass a non-null `next` as `after` on the next request. The limit ranges from 1 to 100 and defaults to 50. |

Each reservation response contains `id`, `propertyId`, `start`, `end`, `status`, and `sourceId`. The API provides manual direct stays only. Guest contact details, access codes, financial records and payments stay in Cabin’s existing authorized views.

## Create and retry a reservation

Send an `application/json` body with `sourceId`, `guestName`, `start`, `end`, and `policyName`. Dates are local to the home in `YYYY-MM-DD` format. Checkout is exclusive and a stay can cover 1 to 365 nights. Use a direct reservation reference that is unique within the home for `sourceId`.

Optional string fields are `guestEmail`, `guestPhone`, `arrivalTime` (local `HH:MM`), and `freeUntil` (an ISO timestamp in UTC). Optional integer fields are `rentCents`, `feesCents`, and `taxCents` in USD cents, plus `retainedBps` and `noShowBps` in basis points from 0 to 10,000. Omitted numbers default to zero.

For example, set the installation origin, home ID, and credential in your integration’s environment, then choose dates that are available in that home.

```sh
curl -fsS "$CABIN_ORIGIN/api/cabin/v1/properties/$CABIN_HOME_ID/reservations" \
  -H "Authorization: Bearer $CABIN_RESERVATION_CREDENTIAL" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: booking-desk-482' \
  --data '{
    "sourceId": "desk-482",
    "guestName": "Alex Morgan",
    "start": "2027-01-11",
    "end": "2027-01-14",
    "rentCents": 45000,
    "policyName": "Free cancellation",
    "retainedBps": 0,
    "noShowBps": 10000
  }'
```

Choose one `Idempotency-Key` per intended reservation. It accepts 1 to 128 visible ASCII characters excluding commas. On timeout, resend the same body and key. A successful retry returns the same reservation ID with its current dates and status. The key is scoped to the member and home and continues to work after credential rotation for that same member. Reusing a key with a different body returns `409 Conflict`. Use the workspace for amendments and cancellations.

Installation backups preserve reservations and their retry receipts. After restoring, issue a new credential for the same team member and home to retry an existing create.

Errors return a JSON object with an `error` message. Invalid inputs return `400`, missing or revoked credentials return `401`, and missing action grants return `403`. An ungranted home or a reservation outside the credential’s home returns `404`. Unavailable nights and duplicate source references within the home return `409`.
