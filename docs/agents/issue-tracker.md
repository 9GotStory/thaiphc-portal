# Issue tracker: GitHub (`9GotStory/thaiphc-portal`, with Local Markdown Offline Fallback)

Issues, specs, and vertical-slice tickets for `thaiphc-portal` use **single-repo GitHub Issues** on `9GotStory/thaiphc-portal` managed through the `gh` CLI. Local Markdown files under `.scratch/` are strictly an **Offline Fallback only** — never the primary tracker.

## Target Repository Safety Rules

- **Verify before operating:** before ANY GitHub Issues or Labels operation (reading, listing, creating, editing, commenting, labeling, assigning, or closing), confirm the Target Repository with:

  ```bash
  gh repo view --json nameWithOwner
  git remote -v
  ```

  Both must resolve to `9GotStory/thaiphc-portal`. If the resolved repository does not match `9GotStory/thaiphc-portal`, stop and confirm with the user first.

- **Explicit repository targeting:** pass `--repo 9GotStory/thaiphc-portal` explicitly on every `gh` Issues or Labels command (and use `repos/9GotStory/thaiphc-portal/...` in `gh api` paths) so fork or upstream defaults cannot misroute reads or writes.
- **Never write to upstream templates, skill repos, or sibling repos:** never file issues or create labels in `9GotStory/react-cf-d1-starter-template`, `mattpocock/skills`, `../thaiphc-data-connector/`, or any repository other than the confirmed `9GotStory/thaiphc-portal` target.
- **No automatic remote creation during bootstrap:** repository governance setup or bootstrap must never automatically create GitHub Issues or Labels on a remote repository.
- **Zero PII or secrets in issues:** never paste raw ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, unmasked citizen IDs, bank accounts, or real volunteer PII into GitHub Issues, PRs, or comments.

## Execution Discipline: One Issue per Session

- Implement **one issue per dedicated agent session** on a fresh branch created from clean `main`.
- Check native GitHub `blockedBy` dependencies before claiming or starting a sub-issue; only start tickets with `0` open blockers.
- Keep commits and PRs scoped strictly to the active issue's acceptance criteria.

## Conventions (GitHub)

- **Create an issue:** `gh issue create --repo 9GotStory/thaiphc-portal --title "..." --body "..."`. Use a heredoc or `--body-file` for multi-line bodies.
- **Read an issue:** `gh issue view <number> --repo 9GotStory/thaiphc-portal --json number,title,body,state,labels,comments`.
- **List issues:** `gh issue list --repo 9GotStory/thaiphc-portal --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent:** `gh issue create --repo 9GotStory/thaiphc-portal --parent <parent> ...`, or `gh issue edit <parent> --repo 9GotStory/thaiphc-portal --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/9GotStory/thaiphc-portal/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (numeric database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking:** use GitHub's **native issue dependencies** as the canonical, UI-visible representation. Add an edge with `gh issue create --repo 9GotStory/thaiphc-portal --blocked-by <n>,<n> ...` or `gh issue edit <child> --repo 9GotStory/thaiphc-portal --add-blocked-by <blocker>` (`gh` 2.94+). Older `gh`: `gh api --method POST repos/9GotStory/thaiphc-portal/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/9GotStory/thaiphc-portal/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Where dependencies are unavailable, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers:** `gh api repos/9GotStory/thaiphc-portal/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; `0` means startable). `gh issue view <n> --repo 9GotStory/thaiphc-portal --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue:** `gh issue comment <number> --repo 9GotStory/thaiphc-portal --body "..."`.
- **Apply / remove labels:** `gh issue edit <number> --repo 9GotStory/thaiphc-portal --add-label "..."` / `--remove-label "..."`.
- **Close:** post the explanation with `gh issue comment <number> --repo 9GotStory/thaiphc-portal --body "..."`, then `gh issue close <number> --repo 9GotStory/thaiphc-portal`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits `0`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` only if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues using `gh pr` equivalents (always with `--repo 9GotStory/thaiphc-portal`):

- **Read a PR:** `gh pr view <number> --repo 9GotStory/thaiphc-portal`, then `gh pr view <number> --repo 9GotStory/thaiphc-portal --comments`, and `gh pr diff <number> --repo 9GotStory/thaiphc-portal`.
- **Comment / label / close:** `gh pr comment <number> --repo 9GotStory/thaiphc-portal`, `gh pr edit <number> --repo 9GotStory/thaiphc-portal --add-label`/`--remove-label`, `gh pr close <number> --repo 9GotStory/thaiphc-portal`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42 --repo 9GotStory/thaiphc-portal` and fall back to `gh issue view 42 --repo 9GotStory/thaiphc-portal`.

## When a skill says "publish to the issue tracker"

After verifying `9GotStory/thaiphc-portal` as the Target Repository, create a GitHub Issue with `--repo 9GotStory/thaiphc-portal`. Only when operating completely offline without GitHub access, write under `.scratch/<feature-slug>/` instead (see **Offline Fallback: Local Markdown** below).

## When a skill says "fetch the relevant ticket"

Read the GitHub Issue on `9GotStory/thaiphc-portal` as in **Read an issue** above, or read the referenced `.scratch/` markdown file only when working in the Offline Fallback.

## Wayfinding operations (GitHub)

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets. Always verify `9GotStory/thaiphc-portal` and pass `--repo 9GotStory/thaiphc-portal` on every `gh` call.

- **Map:** a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body: `gh issue create --repo 9GotStory/thaiphc-portal --label wayfinder:map --title "..." --body "..."`.
- **Child ticket:** an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, assign the ticket to the driving dev.
- **Blocking:** see **Blocking** under Conventions.
- **Frontier query:** list the map's open children (`gh issue list --repo 9GotStory/thaiphc-portal --state open`, scoped to the map's sub-issues), drop any with an open blocker or an assignee; first in map order wins.
- **Claim:** `gh issue edit <n> --repo 9GotStory/thaiphc-portal --add-assignee @me`, the session's first write.
- **Resolve:** `gh issue comment <n> --repo 9GotStory/thaiphc-portal --body "<answer>"`, then `gh issue close <n> --repo 9GotStory/thaiphc-portal`, then append a context pointer (gist + link) to the map's Decisions-so-far.

## Offline Fallback: Local Markdown (`.scratch/`)

Use `.scratch/` **strictly as an Offline Fallback only** when GitHub API access is unavailable. Never commit `.scratch/` files to Git, and migrate active specs/tickets to GitHub Issues on `9GotStory/thaiphc-portal` once online. _(Historical `v1.1.0`–`v1.2.0` frontend-redesign specs and slices are preserved in closed archival GitHub Issue `#2`.)_

### Local conventions

- One feature per directory: `.scratch/<feature-slug>/`.
- The spec lives at `.scratch/<feature-slug>/spec.md`.
- Implementation issues are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file.
- Triage state is recorded as a `Status:` line near the top of each issue file (using the role strings in [triage-labels.md](./triage-labels.md)).
- Blocking dependencies are recorded as a `Blocked by: NN, NN` line near the top of the file. A ticket is unblocked when every referenced file has `Status: resolved` (or is closed).
- Comments and conversation history append to the bottom of the file under a `## Comments` heading.
- **Publish:** create a new file under `.scratch/<feature-slug>/` (creating the directory if needed).
- **Fetch:** read the file at the referenced path or issue number.

### Local wayfinding operations

Used by `/wayfinder` only when running with the Offline Fallback:

- **Map:** `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket:** `.scratch/<effort>/issues/<NN>-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records `research`/`prototype`/`grilling`/`task`; a `Status:` line records `claimed`/`resolved`.
- **Blocking:** a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier:** scan `.scratch/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim:** set `Status: claimed` and save before any work.
- **Resolve:** append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
