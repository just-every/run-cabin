# Adapt Cabin to a business

Launch the original checkout with `rer dev` and finish setup from its private
RER_OPEN link. Work in a fresh checkout or worktree so the trial gets its own
local D1 data and owner. See [first-launch recovery](../RUN-LOCALLY.md#first-launch-recovery)
for the pinned toolchain and Linux container recovery commands.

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
