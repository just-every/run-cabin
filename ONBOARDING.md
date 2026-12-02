# Cabin setup adapter

For product move-in, sign in as the owner and open **Move in** at
`/app/import`. Review a supported export and approve the exact import plan.
Use [Move in](docs/move-in.md) for formats and undo. Installation backups use
`rer import`, as described in [Run it locally](RUN-LOCALLY.md).

First-party setup runs through `rer setup`. To set up a fresh clone in one line,
run `npx -y @runeditrun/rer setup just-every/run-cabin`. Use `dev` in place of
`setup` to also start the app. Without Node, use
`curl -fsSL https://runeditrun.com/install.sh | sh -s -- setup just-every/run-cabin`.
Inside the checkout, the bare `rer setup` does the same. The public
command's flags, effects, state handling and exits are defined in
`SEED-COMMAND-CONTRACT.md`; use `RUN-LOCALLY.md` for the owner workflow. The
onboarding package supplies the shared lifecycle used by the command adapter.
It is not a separate first-party setup command.

## Edition-owned inputs

Cabin owns:

- `rer-setup.json`, the single source of setup fields, groups, defaults,
  managed secrets and ordered setup steps;
- `scripts/installer/local.mjs`, the declarative adapter for actual build,
  migration, start, health, owner, sign-in, deployment and portability behavior;
- `scripts/installer/ui/seed.mjs` and its background artwork, which describe
  the product presentation for setup surfaces;
- `src/branding.json`, which stores the app's actual name and color.

For installed app wording and business rules, see
[Adapt Cabin](docs/adapting.md).

The manifest declares application branding, the first owner, managed secrets
and optional mail and identity-provider settings. Local setup accepts the
owner-email flag and keeps mail suppressed. The installer answer for mail is
`later`. The local runtime binding is `development`. The adapter
defaults let an interrupted setup resume before saved installer answers exist.
The branding hook writes the name and colour before the build. See
[Adapting Cabin](docs/adapting.md) for the installed surfaces and workflow settings.

The adapter exports `install` and `commandAdapter`. The command adapter points
to the same root manifest and declares the real internal targets: build,
migrations, Vite development, production preview, verification, owner-account
deployment and local portability. Keep internal targets distinct from public
RER aliases to avoid recursive calls.

## Lifecycle and safety

RER validates answers before effects. Setup preserves an existing owner, data
and exact private settings on reruns; it does not create a second owner or
rotate secrets. It performs the real build and local migrations, prepares the
first owner through operator-auth.
The temporary local Worker stops before setup exits. Local tooling proves
installation ownership using the session secret, without sending mail.
Development and demo mail is silently suppressed.

The shared adapter lifecycle captures declared child commands, redacts
credential values from output and private logs, stops owned descendants on
failure or cancellation, and restores private settings after build. Adapter
hooks must use the shared command store for child work, report the actual
health endpoint, and preserve process cleanup. Never pass secrets as command
arguments, print generated values, or add sample providers or mock runtime
fallbacks.

Canonical local durable data is `.wrangler/state`; private settings and
installer records remain outside source control. State selection rejects
symlinks, unsafe overlap and ambiguous prior state. Preserve unclear bytes and
require explicit recovery. The declared portability policy verifies backups and restores them
atomically into an empty destination.
Every first-party seed verifies a complete local export/import/export round
trip across supported resources. Remote transfer requires complete resource
coverage; unsupported targets fail visibly.

Preserve applied migration history. Make schema changes with forward
migrations and verify transition and recovery for existing data. The edition
owns its real resource names, migration choices, auth behavior, data policy
and deployment inputs. Keep authorization in every private server handler and
keep server-only secrets out of client bundles.

For command flags, reset inventory, transfer exclusions, account credentials,
managed foreground server lifecycle, and verification boundaries, follow
`RUN-LOCALLY.md` and `SEED-COMMAND-CONTRACT.md`. Local checks do not prove
provider delivery or hosted acceptance.
