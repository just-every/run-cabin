Every reservation turns itself over. When a stay is booked on Airbnb, Vrbo or Booking.com (through its calendar link or file) or taken directly in Cabin, Cabin makes its turnover between that guest's check-out and the next guest's check-in, issues the guest a door code for the stay and, once a cleaner is assigned, gives the cleaner their own code for up to six hours after check-out and emails them the window, address and code. The cleaner marks the home ready from their phone with photos, and **Readiness** shows the owner which homes are ready for their next guests.

## Set up each home once

Open **Turnovers** and, under **Turnover settings by home**, open a home:

- **Address the cleaner drives to**, the home's **Time zone**, and its **Check-out** and **Check-in** times (10 am and 4 pm unless you change them).
- **Default cleaner**: every new turnover at this home goes to them automatically. Leave it as "Nobody" to assign each one yourself.
- **Maintenance person**: who gets the home's maintenance tasks.
- **Checklist**, one item per line, and **Photos to mark ready** (1 to 12).
- **Smart-lock device ID** (optional): see [Door codes](#door-codes).
- **Do guests need a door code?** Choose **No** for a listing without a keypad or lock, such as equipment or a home where you meet the guest. Messages and pages then mention no code or lock.
- **Email the property owner**: off unless you choose it. The owner then gets an email with the dates whenever a guest stay at this home is booked, moved or cancelled. It never names the guest, and nothing is sent while the owner agreement keeps the calendar private.

Checklist and photo settings apply immediately to every unfinished turnover, including jobs already assigned. The cleaner gets an updated email and must reload an open form to use the new checklist. Completed jobs retain the requirements and photos they were completed with. Setting a default cleaner also assigns the home's turnovers that have no cleaner yet.

## What happens for each stay

- **A new stay** gets one turnover, from its check-out to the next check-in at that home (or the same day's check-in time when no next stay is booked yet). Stays that checked out before today start nothing.
- **A moved stay** (a channel changes the dates) moves its turnover window and codes, and so does the turnover before it. The cleaner gets an email that replaces the earlier one.
- **A new next arrival** updates the gap shown on a completed turnover too. Changing the preceding stay reopens its completed turnover, as does a check-out change that makes the earlier cleaning invalid. The job says when and why it was reopened, and the cleaner marks it ready again after that stay checks out. Photos already uploaded for the job are reused rather than stored twice.
- **Cleaning that runs late**: a job marked ready after the next guests' check-in time stays done. The cleaner is told at once that it finished after the check-in; the job shows it, and **Readiness** shows that arrival as not ready with "Cleaning finished after this arrival".
- **A cancelled stay** cancels its turnover and both its codes, and the cleaner is told.
- **Reassigning** a turnover (choose **Reassign to** on the job) gives the new cleaner fresh digits and an email; the old cleaner's code stops working and they are told it is no longer theirs.

Each turnover shows its window, the stay before and after it, its cleaner and whether their email went out. Without a mail provider (or in development, which never sends mail) the job says the email was not sent; the cleaner still sees it when they sign in.

You can also prepare a turnover by hand for review (or an agent can): approving it replaces the stay's open turnover. A stay never has two turnovers waiting.

## Door codes

Each stay's guest code works from check-in to check-out; each cleaner's code starts at check-out and expires six hours later, or at the next arrival if earlier. Completing the turnover revokes the cleaner's code immediately. A long gap before the next booking does not leave the cleaner's code active for days. If cleaning will happen later, arrange separate access with the manager. No two codes at a home overlap with the same digits. Guests see their code on their stay page: copy the **Guest stay page** link from the turnover and send it to the guest. A cancelled stay's page says so and shows no code.

Cabin connects to smart locks through Seam, a service that links your lock maker's account to Cabin. You can use a keypad manually without Seam: leave the device ID empty, enter the displayed code with its start and end times, and remove it when revoked or when cleaning is done.

To connect an automatic lock on your own installation:

1. Open the [Seam dashboard](https://console.seam.co/), create a workspace for real devices, and connect the lock maker's account. Follow [Seam's connection guide](https://www.seam.co/guides/how-to-connect-a-smart-lock-to-your-app). A sandbox workspace uses virtual locks and does not operate the real door.
2. Open the connected lock in that workspace and copy its **device_id** into this home's **Smart-lock device ID** field. This is Seam's ID, not the manufacturer's serial number. The [device list reference](https://www.seam.co/docs/api/devices/list) shows the ID returned for each connected device.
3. In Seam's **Developer → API Keys**, create an API key for the same workspace. Locally, open `.dev.vars` in your Cabin folder (the folder you run `rer dev` in, for example `run-cabin/.dev.vars`; `open -e .dev.vars` opens it on a Mac), add the line `SEAM_API_KEY=your-key`, save, and restart with `rer dev --stop` then `rer dev`. On your own Cloudflare deployment, add the same line to `.env.cabin` and run `rer deploy --set-secret SEAM_API_KEY --env-file .env.cabin` from the Cabin folder you deployed from, adding the `--environment` you deployed with (the page names your Worker and prints the exact command). This changes only that secret, without rebuilding, and later deploys from `.env.cabin` keep it. Use rer rather than the Cloudflare dashboard. Keep the key private; only the device ID belongs in the turnover form.
4. Save the home settings. The setup status says whether the account and device ID are configured. Each job's code shows whether Seam accepted it or why the request failed. An accepted code is not a tested door: try it on the physical keypad during its allowed hours, then check expiry/removal on the lock.

On RER Managed hosting, live lock push is not available yet because it needs a provider relay. Use manual keypad setup there.

## What the cleaner does

The cleaner signs in on their phone and opens **Turnovers**, where they see only their own jobs: the window, the address (tap for directions) and their door code. For each job they:

1. After the stay's scheduled check-out in the home's time zone, choose **Guests have left** when they find the home empty: Cabin records the actual check-out time (a manager can also choose **Record check-out now**). Both departure recording and **Mark ready** are refused before that check-out, even through a direct request.
2. Tick every checklist item.
3. Add the home's photos (at least the number the home asks for, up to 12). Phone photos are shrunk to fit before they upload.
4. Write a short note and choose **Mark ready**.

A job cannot be marked ready before the preceding stay's check-out, with an item unticked or too few photos, and it cannot be marked ready twice without being reopened by a changed stay. If something is broken, they choose **Report something broken** on the job, say what is wrong, add photos and say whether the next guests can arrive. That becomes a maintenance task.

## Maintenance

**Maintenance** lists open and closed tasks. A cleaner's report goes to the home's maintenance person, who is emailed; you can add a task by hand, assign or reassign it, and close it with what was done and photos. The assignee can close it from their phone. An open task marked as blocking keeps the home from being ready.

## Readiness

**Readiness** answers "are my homes ready for Saturday?" Choose a day: each home shows its next arrival on or after it, the turnover before that arrival with its cleaner and photos, the guest's door code, and any blocking task. A home is **Ready** only when that turnover is done with its photos and nothing blocks it; when Cabin has no turnover before an arrival (the first stay it knows of), the home shows **Not known yet**, never ready.

Photos are private: only you, your managers, the job's cleaner and a task's assignee or reporter can open them.
