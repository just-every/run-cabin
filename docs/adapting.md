# Adapt Cabin to your business

Start a fresh checkout with [the local launch guide](../RUN-LOCALLY.md) so
you can compare your changes with a working Cabin. Then try the
[Atlas Robotics example](../examples/atlas-robotics/README.md) in a separate
worktree or copy its public settings into your fork. The example uses U.S.
field housing because Cabin's property time zones and statement currency are
currently U.S. time zones and USD.

| Where | What to change |
| --- | --- |
| [`src/branding.json`](../src/branding.json) | Set `name` and the six-digit hex `primaryColor` before first setup. RER defaults `APP_NAME` and `PRIMARY_COLOR` from this file. The installed Lobby, sign-in and workspace share these values. For an existing installation, pass the new two values as `APP_NAME` and `PRIMARY_COLOR` in a private setup answers file if you rerun setup. RER otherwise reuses its saved answers. |
| [`src/cabin/profile.json`](../src/cabin/profile.json) | Set `propertyRegisterIntro` and `workspaceFooter` to your wording in **Properties & people** and the workspace footer. |
| [`src/cabin/profile.json`](../src/cabin/profile.json) | Set `propertyReferenceLabel` to the label of an optional property reference, such as Cost center. Leave the setting out to hide the field. |
| [`src/cabin/profile.json`](../src/cabin/profile.json) | Set `turnoverPhotosRequired` to an integer from 1 to 12. Cabin starts at 1 by default. Override the photo count for each home in **Turnovers**. |

Keep public settings in these files and private inputs in RER's private
settings. Stop and restart `rer dev` after changing the files so you can
verify the installed Lobby, sign-in and workspace. The development run site
has its own URL and separate marketing pages.

## Check the property register

The installation owner sets the reference in the same create or edit form as
the property name. The value is optional and up to 80 characters. In
`property.save`, use `registerReference`. Omit it to retain an existing
value, or submit an empty string or null to clear it. Existing properties
start with an empty reference. Hiding the field retains its stored values.

Search in **Properties & people** by property name, property owner name or
email, or the configured reference. The case-insensitive search filters both
the list and its CSV download at `/api/cabin/properties.csv?q=...`. Installation
owners and portfolio managers with `owners:read` and `finance:read` can download
their allowed properties, including commissions. The export uses a fixed **Register reference** column when the
field is enabled, so copies work across installations with different labels.
Paste the original download into **Move in → Property-register CSV** to
preview and import its properties. Use `rer export` for a complete
installation backup, including stored references when the field is hidden.

## Check the turnover rule

Set up a home and confirm the photo default shown in **Turnovers**. Create a
test stay and inspect the generated turnover. The photos rule sets the
minimum evidence required to mark the job ready. Homes with a saved photo
count keep it, including on later settings saves that omit the photo count.
Completed jobs keep their recorded requirements.

## Verify your fork

Stop dev first. Run the package scripts through RER or use the checkout's
pinned Node and pnpm directly. The focused register and turnover checks are:

```sh
node --test --test-concurrency=1 tests/property-register.test.mjs tests/turnovers.test.mjs
rer run typecheck
rer verify
```

If you run a browser test directly and Playwright reports a missing browser,
install the checkout's pinned headless Chromium with
`pnpm exec playwright install chromium-headless-shell`.

If you add a forward migration, run `rer build`, then
`rer run delivery:spec` and `rer run check:deployment-spec` to refresh and
check the generated deployment specification.

After the final source edit, stage any new files and regenerate and check
the edition source lock as described in [AGENTS.md](../AGENTS.md#lander-regenerate).

## Brightpath facilities workflow

| Change | Where to set it | Where to see it |
| --- | --- | --- |
| Installed name and accent | `src/branding.json` (`name` and six-digit hex `primaryColor`) | Lobby, sign-in, setup and workspace |
| Workspace copy and optional maintenance landing page | `workspace` in `src/cabin/customization.json` | Workspace footer and `/app` |
| Maintenance labels and description | `maintenance` in the same file | Maintenance form and work register |
| One optional category | `maintenance.category.label` and `maintenance.category.options` | Add a task, turnover reports, work order settings, list, category filter and CSV |
| Inspection at creation | `maintenance.inspectBlockingByDefault` | A new blocking task requires sign-off from the installation owner by default |
| Property time zone | `propertyTimeZone.id` (IANA ID) and `propertyTimeZone.label` | Property settings and local timestamps |

Use the [Brightpath files](../examples/brightpath-physio/README.md) as working
examples of the config. An empty customization object keeps Cabin’s standard
copy and workflow. Change the branding file before first setup. For an installation
that already has saved setup answers, pass `APP_NAME` and `PRIMARY_COLOR`
explicitly in a private setup answers file when rerunning setup. For development
of the other options, restart `rer dev` after copying the files.

Category option keys are stored in the work record, so keep keys stable when
editing labels. If you retire an option, its stored key remains visible on
existing tasks and those tasks can be reclassified before acceptance.
Records without a category remain available in the full register and export.
Use `category` with the stored key in the query string
on both `/app/maintenance` and `/api/cabin/maintenance.csv`, or use the form.
The CSV uses the same filter, property grants and server-side task records.
The owner and managers with operations read access can download this report.
It contains the property name, task title, category label when available,
status, blocking flag and report time. Move in accepts property and reservation
source files and rejects this report. To transfer the full task record,
including the stored category key and inspection evidence, use
[`rer export` and `rer import`](backup.md).
Apply the same customization to the destination checkout to restore the
configured labels and defaults alongside those records.

The inspection default applies when work is first raised. Existing work keeps
its recorded inspection settings. A manager can adjust the inspector in work
order settings before accepting the work.

The seed's run site has its own copy, assets and build. These settings are
for the installed workspace. For a deeper adaptation, follow the task
through `task.raise` in `src/cabin/maintenance.ts`, the `WorkOrder` record
in `src/cabin/work-orders/types.ts`, the authenticated routes in
`src/cabin/http.ts` and the register in `src/cabin/work-orders/register.ts`.
Verify a create and a read through the product routes, then check an
unauthenticated request and a narrower team grant. Work orders live in the
existing D1 JSON records and travel with the installation archive.

From the unchanged generic checkout, run the [development checks](../README.md#development).
The work-order suite runs the Brightpath configuration alongside the default
one. Before committing source or documentation changes, stage new files and
run the source lock commands in [AGENTS.md](../AGENTS.md#lander-regenerate).
