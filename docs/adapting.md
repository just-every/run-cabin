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
