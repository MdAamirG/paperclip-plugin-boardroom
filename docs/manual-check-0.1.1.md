# Manual check, 0.1.1

Status: **run on 2026-10-21 (local time), all checked items passed.** No 0.1.1 bug found. Steps were driven through the host and plugin HTTP APIs with curl (`/api/plugins/mdaamirg.boardroom/api/...` as the local board user). UI items were checked in headless Chromium (Playwright) with screenshots, not in a person's own browser. The run was done by an AI agent on the user's instruction.

- Paperclip version: `2026.1001.0+93.git.0f14d2612` (commit `0f14d261233c545aa6a8a38ec253c498a5130fff`, branch `boardroom-discussion-rooms`, clean), `local_trusted`, embedded Postgres, loopback port 3199, scratch `PAPERCLIP_HOME`. Telemetry was switched off. The host's native runner was switched off.
- Plugin: main `84ff4a2` (0.1.1), built with `pnpm build`, packed with `npm pack` (shasum `49e2c41e775b656c27437d5c478421bab51b4bc3`). It replaced the npm release 0.1.0 that was already installed (plugin id `f343ffc6-52b1-4182-976e-4961ddb21137`).
- Adapters used: `claude_local` x2 (Planner, Backend Engineer; Haiku) and `grok_local` (Reviewer, signed out on purpose, so each of its runs fails at once).
- Ids: company `002c6230-b1c8-41a7-877d-22a19852dce4` (prefix BOA). The existing Room from the 0.1.0 check is `a6dd4195-e79e-4e3b-a2fb-6149f50f9906` (closed). The new Room is `1f8acaa3-354d-44aa-bf30-13734ba46695` ("DNS cutover plan", linked to BOA-2).
- Runs started: 6. 4 were `claude_local` (one of them cancelled by Stop) and 2 were `grok_local` (both failed). Round 2 was not part of the plan: the test script read the wrong Round, so Stop was never pressed and the Round ran to the end. Round 3 was the Stop test.

| # | Step | Status | Evidence and notes |
| --- | --- | --- | --- |
| 1 | Upgrade 0.1.0 to 0.1.1 and keep the data. | passed | The host upgrade route was used (see "Upgrade method"). Result: `version: 0.1.1`, `status: ready`, `lastError: null`. Room `a6dd4195` still loads: all 12 Messages are present, with the same ids and the same text as before the upgrade. Its rounds and costs also load (all 200). The page renders, with no page errors. The only failed request is the known stream 501 (0.1.0 F5). The worker log is clean: it unloads, installs, then logs `Boardroom worker started` with `pluginVersion 0.1.1`. One Postgres notice, `schema "plugin_boardroom_79f8e138fc" already exists, skipping`, is harmless. The sweep job ran right after the upgrade. |
| 2 | Every timestamp is ISO 8601 UTC. | passed | Checked by script in each response: room list, room detail (`createdAt`, `updatedAt`, `closedAt`, `decisionAt`, `decision.at`, `participants[].addedAt`, `workLinks[].createdAt`), rounds (`createdAt`, `updatedAt`, `endedAt`, `turns[].startedAt`, `turns[].finishedAt`), messages and the work create response. 0 values were off format. Before the upgrade, the same endpoints gave 10 values like `2026-10-21 15:31:58.679539+05:30`. Server time zone: IST. |
| 3 | Child tasks. | passed | The UI form's "Parent task (optional)" showed `BOA-2 Audit current DNS records` (the Room's linked issue) and a "Remove parent" button. "Create" sent `parentId` = BOA-2's id. The host API `GET /api/issues/:id` for BOA-5 gives `parentId` = BOA-2, `originKind plugin:mdaamirg.boardroom`, `originId` = Room id. The work list shows "Sub-task of BOA-2" under BOA-5. API checks: a random UUID parent, a non-UUID parent and a real issue from another company each return 422 `parent_not_in_company`, and nothing is created. With no `parentId`, BOA-6 is created as top-level (`parent_id` null, `parent: null` in the response). |
| 4 | A failed Turn shows the real error. | passed | Reviewer Turn (run `b04d493b-dbb1-4c61-a22f-5199da88e332`). The marker reads "Reviewer could not answer (the Turn failed)", then the error: "Not signed in. To authenticate without a browser, run: grok login --device-code Alternatively, set the XAI_API_KEY environment variable or run `grok login` on a machine with a browser." This is `heartbeat_runs.error` (`error_code adapter_failed`) on one line, and it matches the host run page. |
| 5 | Turn order after Stop. | passed | Round 3: "Ask all" (Planner, Backend Engineer, Reviewer). The run tab clicked Stop and then "Stop Round" while Turn 2 (Backend Engineer, run `9fbcb397-5897-4768-a1f3-bfc46e10ba3c`) was `running`. The page called the plugin stop, then `POST /api/heartbeat-runs/:id/cancel` (200, run `cancelled`). The transcript shows the markers in Turn order: Planner's reply, "Backend Engineer could not answer (the Turn failed) Cancelled by a board operator", then "Reviewer was skipped, the Round was stopped". Note: Stop came 0.4 s after Turn 2 started. The case "Stop during Turn 1, and Turn 1 posts after the Stop" was not run. |
| 6 | Cost table fits the side column. | passed | The table fits at 1440, 1024 and 420 px wide, in both light and dark themes. A script found no child wider than the box and no page-wide horizontal scroll. Agent and Spend columns. Short counts (`17.3K in · 32K cached · 1.3K out`), with the exact counts in the tooltip (`17,277 in · 32,036 cached · 1,255 out`). The outcomes are on a line below each agent ("1 replied · 1 failed"). |
| 7 | Reply framing. | passed (small sample) | The 3 replies posted under 0.1.1 start with their text, with no label, heading or name. The reply prompt of these runs contains the new rule ("a label such as \"Message:\""). One 0.1.0 reply in Room `a6dd4195` (10:01:10Z) starts with `**Message:**`: that is the problem this rule fixes. |

## Upgrade method

The host upgrade route only takes `{ version }`. The route (`server/src/routes/plugins.ts`) passes that value to `lifecycle.upgrade`, which calls the loader's `upgradePlugin`. For a registry install (`packagePath` null), the loader runs `npm install <packageName>@<version> --prefix ~/.paperclip/plugins --save --ignore-scripts`. It checks that the manifest id is the same, and it refuses an upgrade that adds a capability. Then it stores the version and manifest, and it activates the plugin again. Activation runs the plugin's migrations, so a later release with new migrations gets them here. The version text is not checked, so a tarball works as an npm spec:

```bash
npm pack --pack-destination <dir>    # in the plugin repo
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"version":"file:<dir>/paperclip-plugin-boardroom-0.1.1.tgz"}' \
  http://localhost:3199/api/plugins/f343ffc6-52b1-4182-976e-4961ddb21137/upgrade
```

Answer: 200, `version 0.1.1`, `status ready`. The plugin's database schema, its rows and the plugin id did not change. No uninstall was needed, and no backup was restored. The newest automatic database backup before the upgrade was `paperclip-20261021-192120.sql.gz`.

Side effect: `~/.paperclip/plugins/package.json` now names the tarball (`"paperclip-plugin-boardroom": "file:../../../../private/tmp/.../paperclip-plugin-boardroom-0.1.1.tgz"`). It used to be `^0.1.0`. This folder is shared by every local Paperclip instance. Another instance that has Boardroom installed from npm will load the 0.1.1 files the next time it starts, although its database still says 0.1.0. The tarball is in a temporary folder. When 0.1.1 is on npm, run the upgrade with `{"version":"0.1.1"}`, not `{}`, to point the folder at the registry again (see below).

## README "To upgrade" section

What is accurate: `GET /api/plugins` returns an array, so the `jq` filter works. The route exists. It needs an instance admin and works without a login in `local_trusted` mode. Plugin data is kept. The board UI has no upgrade button: the UI's API client has `upgrade()`, but no page uses it.

Corrections:

1. **`-d '{}'` works for 0.1.0 to 0.1.1, but not for a later 0.x release.** With no version, the host runs `npm install paperclip-plugin-boardroom`. npm keeps the range already in `package.json`, which is `^0.1.0` after the first install. A test with another package (`ms`) showed this: npm upgrades to a newer version inside that range (2.1.1 to 2.1.3), but stays on the old version when the latest release is outside it (`is-number` stayed 6.0.0 while 7.0.0 is latest). `^0.1.0` does not include 0.2.0. So the next minor release will not be picked up, and the route still answers 200 with the old version. `{"version": "latest"}` or a pinned version always works (`is-number@latest` installed 7.0.0). Suggested README text: use `{"version":"latest"}` or the exact version, and check the `version` field in the answer.
2. When `package.json` names a tarball or a folder (as on this test instance), `{}` keeps that source (checked with `ms`). Pin a version in that case.
3. The local-path block below it is a fresh install. On an instance that already has Boardroom, it fails with 409 "Plugin already installed" (`plugin-registry.ts`). For a plugin installed from a local path, the upgrade is `POST /api/plugins/:id/upgrade` with `{}` after `pnpm build`: the loader reads the stored `packagePath` again. The README could say so.
4. In `authenticated` mode the curl commands need the admin's session cookie. "An instance admin" covers this, but no example shows it.

## Observations (not 0.1.1 regressions)

- O1 (minor, noise): each Turn start logs `ERROR host handler error ... "agents.list" ... unknown invocation scope` on the host. That is `hostAcceptsCalls()` testing whether calls are allowed from a live callback, and the plugin expects the refusal. It was in the 0.1.0 log too (16 times). The host logs it as ERROR, so it looks like a failure to someone reading the log.
- O2 (minor, noise): for a failed or cancelled Turn, closing the session logs `agents.sessions.close` → "Session not found" (host ERROR and plugin WARN). The host seems to have dropped the session already. This was in 0.1.0 too. It has no effect.
- O3 (minor, UI): the cost table's "Runs 3" counts runs that recorded cost. The Room had 6 runs (2 failed at once and 1 was cancelled, with no cost). This could surprise people. Spend reads "$0" (subscription) next to "$0.00" (no cost events), which is not the same style.
- O4 (cosmetic): in the failed and skipped markers, the text touches the red or grey left border. There is no padding.
- O5 (host): the live stream still answers 501, so the page polls (0.1.0 F5, as designed).
- A test company "Other Co (boundary test)" (`47654941-1ac4-4265-956a-700e91842ad0`, one issue) was created on the scratch instance for the foreign-parent check.

## Evidence

The screenshots and JSON are kept outside the repo, in the scratch folder `livetest-011/`. They are not committed.
- `01-existing-room-after-upgrade.png`, `pre-*.json` / `post-*.json`: step 1.
- `02-*.json`: step 2.
- `03a-work-form-parent-default.png`, `03b-work-list-subtask.png`, `03c-unknown-parent.txt`, `03d-no-parent.json`: step 3.
- `04a-failed-turn-marker.png`, `04b-host-run-page.png`, `04-rounds.json`: step 4.
- `05-turn-order-after-stop.png`, `05-rounds.json`, `05-stop-run.log`: step 5.
- `06-room2-cost-{light,dark}-{wide,mid,narrow}.png`: step 6.
- `07-messages.json`: step 7.
- `server-log-during-test.txt`: the host log for the whole run.

## Re-check after the sub-task project fix (41f821b)

The plugin was reloaded on the same instance from a fresh `npm pack` of main (upgrade route, `file:` tarball).

| Check | Result |
| --- | --- |
| "No project" (`projectId: null`) in a Room with a project | Pass: BOA-7 has no project. |
| No `projectId` in a Room with a project, no parent | Pass: BOA-8 has the Room's project, as before. |
| Sub-task of BOA-2, no `projectId`, Room without a project | Pass: BOA-9 has BOA-2's project and is shown as "Sub-task of BOA-2". |
| Create-work form in a Room without a project, default parent BOA-2 | Pass: the Project field shows BOA-2's project ("Website relaunch"). |
