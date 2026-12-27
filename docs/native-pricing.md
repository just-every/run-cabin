# Native saved pricing

In Direct bookings, open a home's **Pricing settings**. Save its nightly floor,
weekly percentage and monthly percentage. Then save each channel's percentage or
fixed USD nightly adjustment. Percentage adjustments can include cleaning and
extra-guest fees independently. Fixed adjustments exclude fees; selecting fees
with a fixed adjustment is refused before anything is saved. Changes require the
current home revision and an active human manager or owner.

### Nightly rate planner

In Direct bookings, open a home's **Nightly rate planner** and enter a source
label. Upload a CSV with the header `date,rate_usd` and one row per night, such
as `2030-06-15,185.50`. Save it as UTF-8. Cabin refuses additional columns and
names them in the error. The review calendar shows the file name, upload date,
and planned and current base amounts. Set the USD floor and ceiling and enter
individual overrides to resolve any flagged nights. Blank overrides restore the
original CSV amount.

When every amount is within the limits, approve and publish the draft. Direct
quotes use the approved amounts for the listed nights and the home's seasonal
or regular rates for other dates. A new publication replaces that home's
previous plan. You can revise the published rates as a fresh draft. The current
plan stays in effect while you review it. Activity records who published the
exact draft revision and when. Scoped managers need the property's Finance and
Reservations read grants to review the planner, and the grant for each action
they perform.

### Price calculation

Each night uses the published plan rate or the saved home rate, then the channel
adjustment, then the length discount. OTA previews use saved home rates and
estimate prices locally. Live price-provider connections and OTA publication
remain open under PRICE-001. Seven through 27 nights use weekly savings; 28 nights and above
use monthly savings instead. Length discounts affect rent only. Amounts round to
the nearest cent at each nightly step, with a half cent rounded up. The nightly
percentage discount amount is rounded before subtraction. Percentage
fee adjustments round each selected stay fee independently. Every final night
is at least the listing's saved floor. Published plan nights also honor the
plan floor. The plan ceiling applies to the base rate at publication. The
breakdown names every floor conflict and retains the requested and enforced amounts.

Existing private returning offers follow the length discount, with the floor
still enforced. Coupons follow the length calculation and are refused if any
night would cross its floor. Guests cannot choose a channel, supply a price or
override the server's saved calculation in a direct quote or checkout.

The staff channel preview shows rent, fees, lodging taxes and a guest total.
Its expected payout subtracts the explicitly entered channel commission from
rent and fees only; lodging taxes and the separate damage authorization are
excluded. Processor fees, provider-specific commission bases and actual payout
reconciliation remain outside this estimate. Direct has zero channel commission.

Public quotes, staff quote versions and signed direct stays retain the exact
calculation, including the base rate and dated-rate ID or published plan revision
per night, selected channel adjustment, included fee choices, weekly and monthly
percentages, chosen discount, floor,
requested and final amounts, home revision and pricing-policy revision.
A booking-settings edit retains these settings. A pricing edit invalidates
unsigned checkout and staff quote acceptance; it never reprices a signed stay.
Restart retains both signed calculations and earlier staff quote versions.

Airbnb, Vrbo and Booking.com rate publication, accepted readback, discount plans,
unsupported provider combinations, externally booked reservation provenance and
actual commission and payout reconciliation require the authorized provider
accounts. PRICE-002 remains partial until those original outcomes are proven.

## Compare a saved stay with new dates

Open **Reservations → Saved reservations** and select the stay. Check the
arrival, checkout and agreed amounts in **Reservation terms and history**.
The original direct quote keeps its own dates and prices. Each retained
version in **Guest quotes** also shows its own dates and guest count. A
combined fee on an older record does not establish a pet charge or permission
to bring a pet.

In **Direct bookings → Channel price preview**, choose **Direct** and enter
the new dates and guest count. Add the final nightly prices, cleaning and
extra guests, then the listed taxes. Checkout day adds no night. **Estimate
an optional pet fee** tries one amount per stay before tax. Each tax rounds
on the new subtotal. Clear the amount to remove the estimate. It stays in
the browser and never becomes a saved fee, quote or reservation term.

To try a different departure for the saved stay, open **Amend guest, dates,
home or price** and edit **Checkout**. **Change preview** compares dates and
entered amounts. It does not check availability, reprice nights or move a
turnover. Choose **Discard unsaved edits** to restore the saved values.

## Compare rates across channels

In **Direct bookings**, open **Compare rates across channels** and choose a home
and first night. The next 60 nights show the expected rate for every channel,
plus cleaning per stay and the fee per additional guest per night. The view
uses the native rate schedule, channel adjustments and saved nightly floor
before stay discounts, taxes and platform service fees.

Record the nightly rate and fee amounts from a public listing, along with its
URL. Cabin keeps the page address without query parameters or fragments and
refuses private Cabin links. Cabin compares all three amounts with the
expected amounts when you save.
An installation owner or a manager with access to the home can assign an open
discrepancy for follow-up. It stays open after a reload or a pricing settings
change. Saving a fresh matching observation clears it. If another staff member
updates the same observation first, Cabin asks you to review the latest price
before entering a new one. Cabin retains the latest observation for each home,
date and channel. Archives preserve that observation and its assignment. A
private or invalid source from older data is omitted on export.
