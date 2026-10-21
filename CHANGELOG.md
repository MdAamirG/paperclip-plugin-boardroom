# Changelog

All notable changes to this plugin are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.1] - 2026-10-21

### Added

- Follow-up work can be created as a sub-task of another issue of the company (`parentId`). The form proposes the issue the Room was opened from as the parent; the person can remove it or search for another one. The plugin checks that the parent exists in the Room's company before it creates anything (422 `parent_not_in_company`). The work list shows "Sub-task of <issue>". Without a parent, the issue is top-level as before.
- A sub-task is filed under its parent's project by default. The form sets the project to the parent's when a parent is proposed or picked (a project chosen afterwards is kept), and goes back to the Room's project when the parent is removed. The API does the same when `projectId` is absent. A sub-task always has its parent's project unless another project is named, as the host enforces; while a parent is set, the form's empty project choice reads "Same as parent task".

### Fixed

- "No project" in the create-work form is honoured. The form sent nothing, so the server filed the task under the Room's project anyway. It now sends `projectId: null`, which the API treats as no project; an absent `projectId` still means the default.
- A failed Turn shows the run's real error (the reason the host's run page shows), on one line and at most 500 characters, instead of only "Run failed".
- Turn markers read in Turn order after Stop. The skipped later Turns no longer show above the stopped Turn, or above a reply that an earlier Turn posted after the Stop.
- The per-agent cost table fits the side column: agent and spend columns, with short token counts and the Turn outcomes on lines under the agent's name (exact counts in tooltips).
- Every timestamp in the API is ISO 8601 UTC (`2026-10-21T09:51:15.830Z`). On a real host, timestamps came back as Postgres text in the server's time zone (`2026-10-21 09:51:15.83+00`), which some browsers cannot parse.
- The reply prompt asks for the reply text without a heading, a label such as "Message:", or the agent's name.
- Failed and skipped Turn markers keep their padding: the plugin's element reset no longer overrides its own class styles.
- README: how to upgrade an installed Boardroom.

### Known limits

- The plan document saved with follow-up work has no author (`createdByUserId` is empty): the host's plugin document call does not take an acting user. The issue's creator and the "Work created" activity entry still record the user.

## [0.1.0] - 2026-10-11

First release, published to npm as `paperclip-plugin-boardroom`. Checked by hand on a local Paperclip instance (see `docs/manual-check-0.1.0.md`); the fixes for that check are listed under Fixed.

### Fixed

- A multi-Turn Round no longer stops after the first Turn in a company that has no plugin configuration row (manual check F1). The host refuses worker calls made outside an invocation (a live agent reply, a job) for such a company. Settling a Turn now saves the outcome and reply at once and does the host-side work (activity entry, closing the session, starting the next Turn) from the next context the host accepts: a run event, a page request, or the sweep. The host's refusal is recognised by its error code and in all its wordings (including "company context is required"), and the next Turn never starts before the previous reply is saved. Adds migration `002_turn_host_pending.sql`.
- With no page open, a Round in a company without a plugin configuration row no longer stops after each posted reply (manual check F9). The host sends an agent's live reply just before its run-finished event, so the run event used to arrive while the reply was still being saved. It then found nothing it could finish, and the live reply was not allowed to do the host-side work. The run event now waits (bounded) for the reply to be saved, then finishes the Turn and starts the next one itself.
- A refused session start is only a skipped Turn when the host refused the agent itself (not invokable, paused, over budget, gone, company not active, skipped by its wake policy). Any other error fails the Turn with the real error text (F2).
- The page polls (5 s during a Round, 30 s otherwise, not while hidden) when the host's live stream is off, and the notice no longer tells the person to reload (F5).
- Markdown lists keep their bullets and numbers (F8).
- Stop while a Turn is still starting no longer lets that Turn's run start: the Turn is skipped as stopped and its session closed. A run whose send was in flight is cancelled once it exists, when the host offers the session-run cancel.
- A posted Turn whose reply the sweep had to recover (the worker stopped between settling the Turn and linking its Message) gets one "Turn posted" or "Turn failed" activity entry instead of two, and its session is closed.
- Stop during a Turn's send no longer reports that the cancel failed (and warns that the run may still be running) when a host with the session-run cancel refuses it because the run has not started yet. The run is cancelled a moment later, once the send returns.
- Stop during a Turn's send on a host without the session-run cancel no longer lets the run go on unnoticed. Stop answers `fallback` without a run id; the page waits for the run id (the worker announces the Room when the run starts, and the page keeps polling at the 5 s rate while it waits if live updates are off) and cancels the run through the board route. It warns when it cannot cancel the run, or when the run ended before it could. The page does the same when Stop answered `none` for a run that was still starting, so a failed host cancel in the worker is covered too. A run that is not cancelled keeps its reply, as when the page's cancel fails for a known run id.
- README: retries, known limits and access notes corrected after the manual check (F3, F4, F7).

### Added

- Rooms: durable, human-led discussions with a title, topic, optional project and linked issue, an Owner and up to 8 Participants; Participants can be edited between Rounds; a Room can be closed.
- Messages: attributed transcript with notes (no run starts), `@` mentions and "Ask all"; sends are safe to retry (idempotency key).
- Rounds and Turns: each addressed agent gets at most one Turn, run serially in a new agent session; Pause, Resume and Stop; a turn cap per Room (default 40) with an 80% warning; no automatic retries.
- Recovery: a once-a-minute sweep and host run events settle Turns whose live event was lost, without duplicating Messages.
- Cost visibility: per-Turn, per-agent and per-Room spend and tokens, with the turn cap state.
- Decision record on each Room.
- Follow-up work: create an ordinary issue from a Room (optional plan document, project, assignee, priority) or link an existing issue; a "From Room" chip on issues. A user assignee must be an active company member.
- Roles: viewer, operator, Room Owner, company owner and admin (see the README).
- Activity log entries for mutating actions, with the acting user in their details.

### Compatibility notes (0.x)

- Stop falls back to the board cancel route called from the page.
- Cost is attributed to the agent only.
- Activity entries name the plugin as actor, with the acting user in their details.
- Declares only capabilities that current hosts know, including `projects.read`.
