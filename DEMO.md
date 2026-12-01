# Cabin demo

`rer demo` runs a throwaway copy of Cabin signed in as the owner of **Blue Ridge
Getaways**, a sample rental business in western North Carolina: twelve homes
with their owners, addresses and commission terms, a manager, four cleaners (and
one whose access has ended), Airbnb and Booking.com calendars imported and approved
as those channels write them (Airbnb names every stay "Reserved", Booking.com sends
"CLOSED - Not available"), Vrbo and direct stays taken as requests with the guest's
name, guest names the manager added to most upcoming Airbnb stays, a Vrbo request
Cabin declined because it overlaps an Airbnb stay, guests' questions with drafted
replies, stays from three weeks back to four weeks ahead, turnovers finished with checklist
photos, assigned for this week and waiting for approval, owner statements
approved and in review, three calendar reviews waiting for a person (new
stays, a Booking.com stay that clashes with an Airbnb one, and a cancellation),
and a stay recovery case: a cleaner cancelled an upcoming turnover this morning,
and the manager proposed a free backup cleaner and a $40 guest credit within the
home's $75 limit. It waits for the owner's approval in the Calendar's Stay
recovery panel.
From the Calendar, **Book a sample stay** opens Laurel Ridge Cabin’s public
booking page. Use the suggested dates and sample guest details, sign the rental
agreement, then confirm the simulated payment. The confirmed reservation closes
the nights in your Calendar. Checkout stays inside your sandbox and needs no
card or payment-provider account.

The sample data is `src/demo.ts` with `src/cabin/demo/`, made by Cabin's own
commands; it runs once, after the owner exists.

The app and title read **Cabin Demo**. There is no demo bar and no mail outbox:
a sign-in invitation to a manager or cleaner reports as sent and nothing leaves.
Cabin makes no other outbound calls: calendars come in as pasted .ics files. The
demo's data lives in `.rer/demo/` and is deleted when it stops; the checkout's
`.wrangler/state` is never touched.

The hosted demo at https://demo.run-cabin.com gives each visitor their own copy
on rer's native Worker host (`deploy-demo.json`, `.github/workflows/run-demo.yml`).
A copy ends after 60 minutes, 15 idle minutes or on sign-out. Base's guide is
[DEMO.md at rer-v0.2.38](https://github.com/runeditrun/base/blob/rer-v0.2.38/default-seed/DEMO.md).
