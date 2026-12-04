# Cabin: agent instructions

Cabin is a Run Edit Run seed at just-every/run-cabin with the run site run-cabin.com.
Run commands from the seed root. Use the exact `@runeditrun/rer` version in
`package.json` for package-mode seeds. For example, run
`npx -y --cache .rer-home/npm @runeditrun/rer@PIN dev` with the recorded pin.

## Launch for review

Run `rer dev` for a local look. It sets up a fresh checkout on its own.
Share the ready address and keep `RER_OPEN`, a sign-in credential, private to
the owner. Stop with `rer dev --stop` before building or verifying.

## Set up for a company

Run `rer install`, then `rer setup --answers PATH --non-interactive` with
a private mode-0600 JSON file keyed by `rer-setup.json`. Use the company's
approved details and owner mailbox. Keep answers, credentials and sign-in
links out of Git and logs. Use `rer dev` to check setup and sign-in locally.
Follow [bring-it-up](https://github.com/runeditrun/agent-harness/blob/main/skills/bring-it-up/SKILL.md)
for handover and owner approvals.

## Change, deploy and prove

Read `CONTRACT.md` and the seed notes below. Change the UI, rules, schema or
infrastructure to meet the company’s requirements. Run typecheck, the affected
journeys and `rer build`. Use the owner-approved account and settings for
`rer deploy`. After an authorized deployment, run `rer smoke` against that
environment and check the declared job and its cleanup. Use synthetic records
and local mail sinks during development. The owner handles provider sign-in
and payments.

## Take an update

Follow [take-update](https://github.com/runeditrun/agent-harness/blob/main/skills/take-update/SKILL.md)
to merge the release tag and rehearse schema changes on restored data.
For a rer pin move, run `node /path/to/base/foundation/pin-move.mjs --to VERSION`
from the seed root. Review the reported migrations and run the door tests.
Regenerate the edition source lock after the last source or documentation change.

## Agent door and data

Keep the shared [agent door](https://github.com/runeditrun/base/blob/main/modules/agent-door/ADOPTING.md)
and its declared conformance journey current with the rer pin. Enforce live
authority, scoped grants and consent at the server. Require native human
approval when the door declares it. Preserve audit and erasure guarantees.

Keep applied migrations byte-for-byte and put schema changes in new numbered
files. Back up before destructive work and rehearse restore in an empty
destination. Use the product’s signed-in move-in flow to review and reconcile
incoming records. Keep exports private and follow
[backup-and-restore](https://github.com/runeditrun/agent-harness/blob/main/skills/backup-and-restore/SKILL.md).
List new Markdown in `docs/site.json` as a page or GitHub-only file.

<!-- The sections above are Base's, regenerated from Base's foundation/template/AGENTS.md. Everything below is this seed's own and is kept as it is. -->

## Work on Cabin

- Pass setup answers from `rer-setup.json`. Include a `company` object with
  `name`, `timeZone`, `address`, `about`, `offers` and `houseRules` to publish
  the company's first booking page at `/book`. See [README.md](README.md)
  and [ONBOARDING.md](ONBOARDING.md). First-run content applies only to a
  fresh portfolio. Keep private details out of public listing content.
- Keep the seed ID `cabin` and project ID `just-every/run-cabin` when preparing
  a Cabin release. See [Adapt Cabin](docs/adapting.md) for company changes.
- Authorize every private server handler, including direct Start transport
  calls, with native sessions and role checks. Keep credentials and data
  access in server-only modules. Keep Queue and Cron handlers and named Worker
  exports in `src/server.ts`.
- Check the six declared MCP tools in `agent-surface.json`. Use
  [the agent catalogue](docs/agents.md) and
  [company agent access](docs/company-agent-door.md) for scopes and policy.
  Calendar, turnover and statement preparations require native approval before
  they can change live operations. Keep `rer_first_run` out of archives.

For contract status changes, regenerate and check the touched clause IDs with
`node src/base/contract-docs.mjs write|check --clauses IDS`.

Lander-Regenerate: node src/base/contract-docs.mjs write

Stage new files before refreshing the source lock. Run
`node scripts/edition-authoring/cli.mjs lock` and then
`node scripts/edition-authoring/cli.mjs check`.
