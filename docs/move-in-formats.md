Each profile follows the columns of a specific report. The importer accepts UTF-8 CSV, semicolon CSV, and TSV, preserves IDs as strings, and reports physical source line numbers. XLSX/PDF must first be exported or saved as CSV. No spreadsheet formulas are evaluated.

Upload the reports together. Add a `cabin-cutover-PROVIDER.csv` if the reports lack required information. This is **Cabin's operator-supplied cutover inventory**. Check owners, management agreements, financial balances and retained channel feeds against the source account before supplying them.

## Native report profiles

### Guesty

From Reservations, customize the report and download CSV. Include `Listing ID`, `Listing's nickname` (or `Listing's title`), `Confirmation code`, `Guest's name`, `Check-in`, `Check-out`, `Integration`, and `Status`. Include the documented guest contact columns `Guest's email` and `Guest's phone` when available. `Reservation ID` is accepted when present; otherwise `Confirmation code` supplies the source reservation identity. Straight and curly apostrophes and letter case are accepted. `Check-in date` / `Check-out date` are documented alternate date labels. [Reservations report](https://help.guesty.com/hc/en-gb/articles/9370076145437-Setting-up-a-reservations-report), [guest/contact/date columns](https://help.guesty.com/hc/en-gb/articles/33981954569245-Red-Sky-Travel-Insurance), [reservation ID in guest CSV](https://help.guesty.com/hc/en-gb/articles/39922410694429-Pilot-Adding-multiple-guests-to-a-reservation).

A properties report with `Listing ID` and `Nickname` / `Title` also imports vacant homes. The supplied fixture uses those display columns. Guesty explicitly documents adding `Listing ID` to properties reports. Owner stays are excluded from its reservations report; they must be handled separately. Include `Currency` when exporting financial data, although reservation money is not imported as owner debt. [Property ID export](https://help.guesty.com/hc/en-gb/articles/9365078554653-Locating-a-Guesty-property-ID).

### Hostaway

Use **Financial Reporting > Rental Activity > Download report > Reservations report**, which is one row per reservation. Its documented CSV columns include `Reservation ID`, `Guest name`, `Channel name`, `Reservation status`, `Payment method`, `Paid`, `Arrival date`, `Departure date`, `Listing name`, and `Reservation date`. These are the fixture's exact headers. Do not upload the reservation-line-items variant: one reservation would appear repeatedly. The separate Reservations > Download Report export is configurable and is not the profile used here. [Rental Activity CSV fields](https://support.hostaway.com/hc/en-us/articles/1260801381250-Financial-Reporting-Rental-Activity), [other reservation export](https://support.hostaway.com/hc/en-us/articles/360021922293-Reservations-Download-Reservations-via-CSV).

The report lacks stable listing IDs and guest contact columns. Match `Listing name` exactly to one supplemental home, supplying its real Hostaway listing ID there. Duplicate names are refused. Guest names import; missing email/phone remain empty. Native `new` and `modified` mean confirmed; `cancelled` means canceled. `ownerStay`, pending/payment/verification states and inquiries are refused. Account-defined financial formulas do not establish a portable opening owner balance. [API statuses and owner statement formulas](https://api.hostaway.com/documentation).

### Hospitable

In Hospitable, go to **Metrics → Exports → Reservations & Financials**. Select the properties and dates you are moving, including past stays and cancellations where available. Keep `uuid`, `property_id`, `property_name`, `checkin_date`, `checkout_date`, `platform`, and `status`. Under **+Columns**, enable `guest_first_name` and `guest_last_name`. Include `guest_uuid`, `guest_email`, `guest_phone`, and `code` to retain the available guest and channel references. Request the export by email and upload the **Full Reservation Details** CSV. The KPI CSV contains summary totals. [Hospitable export instructions and field list](https://help.hospitable.com/en/articles/5651284-reservations-financials-export).

In Cabin, choose **Move in → Hospitable**, set the cutover date, and upload the report with `cabin-cutover-hospitable.csv`. Use `hospitable` in `Provider` and the report's `property_id` as `Listing ID` for the home, balance, and link rows. Preview, review the refusals and reconciled totals, then import the accepted records. Excel date serials and ISO dates are accepted. Cabin imports `accepted` stays as confirmed and `cancelled` stays as canceled when included in the report. Manual stays use Cabin's direct channel. Blank contact details are allowed. Use the cutover file for verified ownership, opening USD balances, and retained iCal links. The report's `payout` does not establish an opening balance.

**Columns excluded from import** lists each unmapped column and its populated row count. Keep the original CSV to retrieve guest counts, reservation times, property time zones, listing and thread IDs, payout currency and financial details. Cabin uses the imported calendar dates to calculate nights and the cutover file for opening balances. Automatic guest messages for imported homes start disabled. Verify each home’s time zone and check-in and checkout times, then turn off Hospitable’s guest messages before enabling home schedules in Cabin’s **Inbox**.

### OwnerRez

Use **Reports > Stay Reports > Date Range > Export**, covering the future stay window. This report includes booking, property, guest and contact information. Its [official PDF example](https://uc.orez.io/w/files/bbd5254243074a5da22b0c5360db4f0b) provides these exact display headers, used as the synthetic CSV header projection:

```text
Booking #,Property,Owner,Arrival,Check-In,Departure,Check-Out,Cleaning Date,Events,Guest,Phone,Email,N,A,C,P,Door Code,Tags,Other Fields
```

The importer reads `Booking #`, `Property`, `Arrival`, `Departure`, `Guest`, `Phone`, and `Email`. Dates accept ISO or the example's US `MM/DD/YYYY`. `Booking #` retains the displayed `ORB` prefix. Property names must match exactly one supplemental home containing the real property ID. This report has no channel/status columns: provide verified `Channel` and `Status` in a supplemental reservation row for every booking. `Events` means arriving/departing/staying, not booking confirmation. Blocked-off time is refused. [Report/export instructions](https://www.ownerrez.com/support/articles/stay-date-range).

The OwnerRez fixture's canceled booking represents a report snapshot followed by a cancellation verified in the cutover inventory; cancellation is explicitly supplemental, not a fabricated native report column. For a current-only report, canceled reservations absent from the source report cannot be recovered by this import.

### Lodgify

Open **Reservations** in Lodgify and click the download icon at the bottom of the left panel. In Cabin, choose **Move in → Lodgify**, upload that original booking CSV and `cabin-cutover-lodgify-native.csv`, then select **Preview exports** and review the rows before importing. Supply one cutover home per `House_Id` with its owner and commission, plus reconciled USD opening balances and any iCal links you want to retain. [Lodgify booking report instructions and sample headers](https://help.lodgify.com/hc/en-us/articles/360002880733-Download-an-Excel-file-of-your-bookings).

Cabin uses `Id` for the booking, `House_Id` and `HouseName` for the rental, `Name`, `Email` and `Phone` for the guest, and `DateArrival` and `DateDeparture` for day-first `DD/MM/YYYY` dates (ISO dates also work). Blank guest email or phone is allowed. `SourceText` takes precedence over `Source` so that a row marked `Manual,Airbnb` imports as Airbnb. Blank `SourceText` with a manual or website source maps to direct. `Type` must be `Booking`. `Booked` imports as confirmed. Lodgify can report canceled bookings and rejected or expired requests as `Declined`. Check the reason in Lodgify. For a verified cancellation, add a `reservation` row to the cutover file with its `Reservation ID` and `Status` set to `Cancelled`. Open and tentative records, unresolved declines, unsupported channels, and duplicates appear in the review. Apply requires at least one accepted reservation. [Lodgify booking and quote statuses](https://help.lodgify.com/hc/en-us/articles/360002852314-What-is-a-quote-status).

Expand **Source mapping & fingerprint** in the preview to see how Cabin handles every uploaded column. Cabin derives nights from the dates. It excludes booking creation time, price, outstanding guest balance, currency, promotion code, guest country, IP address, IP country and any unrecognized columns. Keep the source booking and payment reports for reconciliation. Save listing content, media, rates, guest messages, agreements, refunds, tasks, website and domain redirects, and original guest booking links separately. Keep the original export under your own retention policy because Cabin saves the reviewed plan without storing the raw booking report.

One preview accepts at most 500 source rows across the booking report and supplemental files, with at most 100 homes. If your report exceeds that limit, filter it in Lodgify before download. Plan separate batches around distinct rentals and their cutover rows because Move in refuses homes that already exist in Cabin.

Review the imported stays and sign off before switching messaging systems. Stop Lodgify automations before saving a lifecycle schedule for each imported home in Cabin’s **Inbox**. Imported stays start with automatic messages paused. A home schedule can enable reminders for active and future stays. Cabin skips messages for stays that ended before import and skips automatic confirmation, payment, signature and identity messages on imported stays.
### Lodgify with custom column mapping

In Lodgify, open **Reservations** and use the download icon to export upcoming and historical bookings. In Cabin's **Move in** page, choose **Import Lodgify CSVs** and select the files together. Choose **Map CSV columns** and check the report type, original column headings and date order before preview. ISO `YYYY-MM-DD` works for each file. For slash dates, select day-first or month-first to match your export. [Lodgify booking export instructions](https://help.lodgify.com/hc/en-us/articles/360002880733-Download-an-Excel-file-of-your-bookings).

| Report type | What to map |
| --- | --- |
| Reservations and guest contacts | Map the reservation ID, arrival, departure, guest name and either listing ID or an exact, unique listing name. Common headings include `Id`, `DateArrival`, `DateDeparture`, `Name`, `House_Id` and `HouseName`. Map guest email, phone and channel reference when available. Map `Status` and `Source` or supply verified status and channel in cutover reservation rows. The example export carries manually recorded channels in `SourceText`, which can be mapped as Channel detail. Map `Type` as Reservation type when present to exclude rows other than bookings. |
| Listings | Map listing ID and name. Use an inventory CSV to include rentals without bookings. Map owner name, owner email and commission percent together when verified in that file, or supply the terms as cutover home rows. |
| Reconciled opening owner balances | Prepare a CSV from reviewed owner statements and payments. Map a unique balance ID, listing ID, owner email, signed amount in decimal USD, currency and cutover date. Include explicit zero balances. You can also use cutover balance rows. |

Lodgify `Booked` stays block Cabin's calendar. Cancellations import as history. Tentative stays and unsupported booking types appear as refusals. Confirm each supplied channel and use the same stable listing IDs in every file. Guest contacts are stored with their reservation. Reconcile statement periods, payments and any already paid amounts before preparing an opening balance file. [Lodgify owner statement instructions](https://help.lodgify.com/hc/en-us/articles/360013613860-Create-and-manage-owner-statements).

Check **Columns excluded from import** on the preview for unmapped headings by file. Keep the original exports for those values. Cabin refuses conflicting rows with the same reservation ID and refuses name-only matches when the listing name is ambiguous. Correct those rows or map the stable listing ID and preview again.

Imported opening balances are retained for cutover reconciliation in **Move in**. For Lodgify homes, automatic guest messages start off. After turning off the old schedule, open **Inbox → Lifecycle messages by home** and enable the messages you want Cabin to send.
### Uplisting

In Uplisting, open **Insights → Reports → Access the old booking reports**. Select **Bookings**, choose the properties and date range, include canceled bookings, and request the report. Download the CSV from the report email. In Cabin, select **Uplisting** in **Move in**, set the cutover date, and upload the original CSV with a `cabin-cutover-uplisting.csv` file. Use the exact `Property ID` from the report for each home's owner terms, reconciled USD opening balance, and retained iCal links. [Uplisting Bookings Report and sample](https://support.uplisting.io/en/article/bookings-report-gx8vj/)

Cabin maps `Property ID` and `Property name` to the home and `Booking ID` to the source reservation. It imports local `Check in` and `Check out` dates, `Arrival time` and `Departure time` to the minute, `Guest name`, `Guest email`, `Guest phone`, `Status`, `Channel name` and `Confirmation code` where supplied. `Uplisting` maps to a direct booking. `Vrbo (HomeAway)` and `HomeAway` map to Vrbo. Review each home's time zone in Cabin before enabling timed operations.

Review refused rows for missing home mappings, conflicting booking IDs, unknown channels, invalid dates or times, and populated `Multi-unit name` values. A later duplicate cannot substitute for a refused first row. Map multi-unit bookings to individual units separately before blocking inventory.

The preview lists excluded columns by file, including any extra report columns. Keep the original CSV for booking creation dates, reported night and party counts, direct booking sources, currency, prices, fees, taxes, discounts, payouts and notes. Cabin saves the plan and its exclusions. The original report remains with you. Supply owner opening balances separately from the booking amounts.

Automatic guest messages start paused for imported Uplisting stays. After retiring the previous scheduler and confirming the guest's preferences, the installation owner can enable automatic messages for an active stay in **Inbox → Guest lifecycle preference**.

## Cabin supplemental cutover CSV

The filename must start with `cabin-cutover` and end in `.csv` or `.tsv`. Every row supplies `Provider` (`guesty`, `hostaway`, `ownerrez`, `lodgify`, `hospitable`, or `uplisting`) and `Record type`. Header order is arbitrary; unused columns may be blank.

| Record type | Required columns | Meaning |
| --- | --- | --- |
| `home` | `Listing ID`, `Listing name`, `Owner name`, `Owner email`, `Commission percent` | Verified source ID and current management terms. `18.50` means 18.5%, stored as 1850 basis points. No `%` sign. |
| `reservation` | `Reservation ID`. Provide missing `Channel` and `Status`, or `Status=Cancelled` for a verified Lodgify decline. | Supplements an existing native row. Optional `Channel reference` and `iCal UID` preserve source matching keys. |
| `balance` | `Balance ID`, `Listing ID`, `Owner email`, `Opening balance`, `Currency`, `As of` | Unique reconciled ledger line. Amount is signed decimal USD, at most two decimals, without symbols/grouping. `As of` must equal the chosen cutover date. Include explicit zero balances. |
| `link` | `Listing ID`, `Channel`, `iCal URL` | Existing channel export feed to retain. One per home/channel. Uses Cabin's shared public HTTPS URL validation. |

Supported channels are Airbnb, Vrbo, Booking.com, and direct stays. Links support the first three. Channel identifiers documented by providers (such as `airbnbOfficial`, `airbnb2`, `homeaway`, `bookingcom`) map to those channels. Unknown channels are refused, never treated as direct. Supplemental `confirmed` / `cancelled` statuses must be verified by the operator. Supplemental status/channel may fill missing values but cannot override conflicting native values.

This file is necessary because neither a guest's outstanding payment nor a booking's owner revenue is the reconciled amount owed to an owner at cutover. Use source owner statements/remittance records and account for amounts already paid, reserves, expenses and dates. Guesty provides separate owner statement/payment exports; OwnerRez provides PM Owner Statement Summary exports; Hostaway's statement totals depend on selected formulas and event basis. These formats are not silently treated as the same ledger. [Guesty owner payments](https://help.guesty.com/hc/en-gb/articles/9370464544541-Exporting-payments-made-to-an-owner), [OwnerRez statement summary](https://www.ownerrez.com/support/articles/owner-statement-summary), [Hostaway financial report meanings](https://support.hostaway.com/hc/en-us/articles/360059839593-Financial-Reporting-Common-Questions).

Retain the original **channel export** URL that was imported into the former PMS. A former PMS's own export URL is a different feed and may stop when that account closes. Hostaway exposes listing iCal links separately, and iCal connections chiefly synchronize availability. OwnerRez standard export URLs and custom links have different revocation behavior. Guesty's imported-calendar API stores external feed URL and name. Native API channel connections are not recreated by retaining an iCal URL. [Hostaway iCal setup](https://support.hostaway.com/hc/en-us/articles/360002562334-Custom-iCal-Setup-Sync-and-Limitations), [OwnerRez iCal](https://www.ownerrez.com/support/articles/custom-ical-links), [Guesty imported calendars](https://open-api-docs.guesty.com/reference/importedcalendaropenapicontroller_getimportedcalendars).

## Reconciliation and limits

Move in lists the populated columns that Cabin skips in each native report. Use the original exports to retain those fields.

Initial limit: 100 homes, 500 nonempty data rows across all uploads, 20 files and 2 MB combined. Source reservation totals include valid and refused native rows. Future nights include parseable confirmed spans from `max(arrival, cutover)` up to the exclusive checkout date. Supplemental OwnerRez status determines whether those source nights are confirmed. Source owner balance totals include every parseable USD balance line, even one later refused for identity/date validation. Decimal conversion and sums must fit exact integer cents. Non-USD lines are refused without conversion.

Native rows retain `{file,row}` provenance. Reports without guest IDs get a deliberately source-scoped `reservation:ID:guest` identity. Equal guest names are never evidence that two contacts are the same person. Dates are property-local calendar dates; UTC timestamps must not simply be sliced to obtain stay dates. Imported bookings retain cancellation status and optional channel reference/iCal UID, allowing the lifecycle layer to detect conflicts and avoid duplicating later calendar events.

## Offline API response adapters

[The recorded API adapter](https://github.com/just-every/run-cabin/blob/main/src/cabin/movein/providers/recorded-api.ts) exports the pure `adaptRecordedApi` function, taking a provider and recorded responses. It performs no fetches and accepts no credentials. Its harness object contains separate `listings`, `reservations`, optional `guests`, `ownerStatements`, and `importedCalendars` response payloads. JSON is deliberately **not** accepted by the application upload path. These fixtures are synthetic response-shaped projections of official schemas, not captures from real accounts and not an application fallback.

| Provider | Documented response shapes used |
| --- | --- |
| Guesty | Listings `{results,fields,limit}` (the listing endpoint's prose describes this envelope, though its response schema also shows a bare array; adapter accepts both). V3 search `{results:[{reservationId,guestId,status,source,confirmationCode,checkInDateLocalized,checkOutDateLocalized,stay:[{listingId,...}]}],pagination:{skip,limit,hasMore}}`. Guest detail `{_id,firstName,lastName,fullName,email,phone,returningGuest}`. |
| Hostaway | `{status:'success',result:[...]}` for listings/reservations. Listings `{id,name}`. Reservations `{id,listingMapId,channelName,channelReservationId,guestName,guestEmail,phone,arrivalDate,departureDate,status}`. Guest contacts are embedded in reservations; no standalone guests endpoint is invented. |
| OwnerRez | Lists `{items:[...],limit,offset,next_page_url?}`. Property `{id,name,owner_id,currency_code}`; booking `{id,property_id,guest_id,arrival,departure,type,status,listing_site,platform_reservation_number?}`; guest `{id,first_name,last_name,email_addresses:[{address,is_default}],phones:[{number,is_default}]}`. |

[Guesty listing reference](https://open-api-docs.guesty.com/reference/propertieslistinglist), [V3 reservation search](https://open-api-docs.guesty.com/reference/reservationsopenapicontroller_searchreservations), [guest detail](https://open-api-docs.guesty.com/reference/guestsopenapicontroller_getguest), [Hostaway API](https://api.hostaway.com/documentation), [OwnerRez current OpenAPI](https://api.ownerrez.com/openapi/v2.json), [OwnerRez pagination](https://www.ownerrez.com/support/articles/api-pagination-etags).

Guesty owner statement response `{results,count,limit,skip,total}` contains `id`, `ownerId`, `listings`, `currency`, `endingBalance`, `dueToOwner`, and `minimumAccountBalance`, among other metadata. The adapter preserves statement evidence but does not allocate owner-level balances across properties or confuse funds due with reserves. Its optional imported-calendar fixture array holds individual documented calendar response objects `{id,listingId,name,url,...}`; names are user-defined, so the adapter does not infer channel from them. [Owner statements API](https://open-api-docs.guesty.com/reference/ownerstatementscontroller_list).

Hostaway's statement detail response wraps `summaryDataJson` entries containing `formulaName` and `totalValue`. It uses configurable formulas, so it produces a warning rather than an invented balance. OwnerRez's current public v2 OpenAPI exposes owners (including `last_owner_statement_id`) but no owner-statement balance or retained feed URL endpoint. These require explicit cutover evidence. Empty OwnerRez fields/collections can be absent, including `items` on an empty result. Direct bookings may lack an OTA reservation number and listing site; absence is not permission to guess. [OwnerRez omission rules](https://www.ownerrez.com/support/articles/api-response-format).

The API adapter refuses Guesty multi-segment stays rather than assigning all nights to the first home. It also refuses OwnerRez `owner`, `block`, `quote_hold` and `linked_availability` types and unsupported pending statuses. Guesty V3 avoids building a new integration around the deprecated legacy reservation API. [OwnerRez availability types](https://www.ownerrez.com/support/articles/api-webhooks), [Guesty deprecation](https://open-api-docs.guesty.com/changelog/2026-07-30).

## Synthetic bundles and reproducing evidence

[The native CSV bundles](https://github.com/just-every/run-cabin/tree/main/tests/fixtures/movein) include the report and a Cabin cutover CSV. The Guesty, Hostaway, and OwnerRez fixtures each have two homes, three reservations, and no refusals. The Lodgify booking report has 17 data rows, with 10 accepted stays and seven refusals. The Hospitable report contains 17 reservation rows and imports nine stays. The Uplisting fixture is a synthetic Bookings Report and cutover CSV. `calendar.example.com` links are reserved-domain examples.

The synthetic Lodgify bundle includes a booking report, a rental inventory, a reconciled balance CSV and supplemental owner terms for one rental. At the same cutover it has 2 homes, 3 reservations, 3 future nights and 2 opening balance lines totaling USD 1275.49.

[API harness fixtures](https://github.com/just-every/run-cabin/tree/main/tests/fixtures/movein/api) contain recorded-response examples for Guesty, Hostaway and OwnerRez. From the application root, run:

```sh
node --test tests/movein.test.mjs tests/hospitable-movein.test.mjs
```

The adapter tests check synthetic response shapes. The public flow tests cover upload, preview, apply, reconciliation, sign-off and undo against the test database.
