# Atlas Robotics field housing

Atlas Robotics is a fictional 120-person warehouse robotics startup in Berlin.
Its deployment engineers rotate through a small set of furnished apartments
while commissioning robots at U.S. customer warehouses. Operations uses Cabin
for apartment calendars and handovers. Finance uses the **Cost center** on
each apartment to reconcile the lodging register against rollout budgets.

From the root of a Cabin checkout containing this example, use a separate
worktree for the trial:

```sh
git worktree add --detach ../cabin-atlas HEAD
cd ../cabin-atlas
cp examples/atlas-robotics/branding.json src/branding.json
cp examples/atlas-robotics/profile.json src/cabin/profile.json
rer dev
```

1. Open the app's private **RER_OPEN** link and finish setup if prompted. Check
   the installed Lobby at `/` and the workspace at `/app` for the Atlas name
   and blue accent. The workspace footer and **Properties & people** explain
   the field-housing use.
2. In **Properties & people**, add **West Loop Deployment Flat**. Use
   **Atlas Field Operations**, `field-ops@atlas-robotics.example`, **0%**
   commission and cost center **US-MW-042**. Add a second flat with a different
   cost center. The list shows both values. Search for `us-mw-042` and download
   the property CSV. The export should contain the matching flat and its cost
   center.
3. Open **Turnovers** and expand the flat's setup. **Photos to mark ready**
   starts at **3** for new homes. Atlas asks its handover team to photograph the
   kitchen, sleeping area and entry before marking the flat ready. Set the
   home's time zone to **Central** for Chicago and save its settings.

Stop the trial with `rer dev --stop` in the worktree. Copy the two files into
your own Cabin fork to adopt the same settings. See the field limits,
CSV permissions and source lock steps in the
[Cabin adaptation guide](../../docs/adapting.md).
