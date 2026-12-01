# Brightpath Physio

Brightpath is a fictional Leeds group with 30 physiotherapists across City
Centre (10), Headingley (8), Roundhay (7) and Horsforth (5). Its facilities lead
needs one register of faults and evidence across the four sites. The clinic
teams use it for equipment and buildings. Their patient appointments, records
and billing belong in their clinical systems.

## Try it locally

Use a fresh checkout of this revision. From its root, copy the two example files
before the first run:

```sh
cp examples/brightpath-physio/branding.json src/branding.json
cp examples/brightpath-physio/customization.json src/cabin/customization.json
rer dev
```

For toolchain or container recovery, see [Run it locally](../../RUN-LOCALLY.md).
Open the private RER_OPEN link and finish setup if prompted. The workspace opens
at **Facilities maintenance**. The signed-in surfaces use Brightpath’s name and
blue accent. RER_SITE is the seed’s marketing and documentation server.

1. Open **Move in → Property-register CSV · homes only**. Paste
   [clinics.csv](clinics.csv), preview it and approve the exact import. Cabin's
   property records represent clinic sites. Use **Properties & people** for
   site details and team grants.
2. Open **Facilities maintenance**. Add a task for Brightpath Headingley titled
   “Treatment plinth height control stuck”, choose **Treatment equipment**, and
   keep **Blocks use of the affected room or equipment** checked. The task
   displays its equipment category in the list. Try adding a non-blocking
   **Building services** task too.
3. Filter by **Treatment equipment** and select **Download tasks (CSV)**. The
   CSV has the same matching rows and includes their clinic and equipment
   category. Clear the filter to download the full register your role can see.
4. Find the blocking task and select **Accept work**, then open **Complete
   work with evidence**. Tick the checklist, write a brief repair note and
   attach a photo of the equipment. The task stays open until the designated
   inspector selects **Record inspection** with an acceptance decision. The
   installation owner is the facilities lead and defaults to inspector. A
   manager can choose another active inspector in **Work order settings**
   before acceptance.

For a scoped manager trial, grant **Operations read** on one clinic and
compare its CSV with the owner’s. Use fictional issue notes and photographs of
equipment without people or patient labels. This example reuses Cabin’s
facilities workflow. Its other modules still use vacation-rental terminology
and US financial conventions.
