# Maintain an adapted Cabin

Keep your business settings and fixtures in a commit of their own. Record the
upstream revision you started from and retain the exact source revision used by
each installation backup. An archive carries business records. Git carries the
code, configuration defaults and migrations needed to interpret those records.

## Rehearse an upgrade

1. Stop writes and save a [private backup](backup.md). Record `git rev-parse HEAD`
   alongside it. Keep the private deployment and setup inputs available separately.
2. Fetch the desired Cabin release from your upstream remote. Review the
   [changelog](../CHANGELOG.md), dependency pins and migrations between your
   recorded base and the release. From your adapted branch, use a sibling
   worktree to test the merge without sharing local settings or D1 state.

   ```sh
   git fetch upstream tag v0.1.1
   git worktree add --detach ../cabin-upgrade "$(git rev-parse HEAD)"
   cd ../cabin-upgrade
   git merge --no-commit --no-ff v0.1.1
   ```

3. Review `git diff --name-only --diff-filter=U`. Resolve shared source by
   combining the upstream changes with your business behavior. Keep the lockfile
   that matches the merged dependency pins. Preserve the names and bytes of
   applied migrations, and add new forward migrations for further schema changes.
   Resolve the actual source files before regenerating the edition locks.

   ```sh
   git add <resolved-files>
   node scripts/edition-authoring/cli.mjs lock
   node scripts/edition-authoring/cli.mjs check
   git add -u
   git diff --cached --check
   ```

   If the merge reports no changes, verify the current revision as-is. If a
   staged merge must be abandoned, use `git merge --abort` in the trial worktree.
4. In an empty worktree at the **pre-upgrade adapted revision**, restore the
   matching backup using the [restore procedure](backup.md#restore). Stop that
   app, then advance that same worktree to the resolved merge commit and launch
   it to apply forward migrations. This exercises the actual upgrade path on
   representative data. Check the owner and a narrow team grant against that
   data. Run the affected tests and `rer verify` with the app stopped.
5. Keep the pre-upgrade archive and revision until the upgraded installation passes
   readback. To roll back after a migration, restore that archive into an empty
   checkout at its original revision. A Git switch alone leaves the newer data in
   place.

Use the remote name configured for upstream Cabin. The commands above use
`upstream` and the real 0.1.1 tag as examples. Keep archives and private settings
outside worktrees and Git.
