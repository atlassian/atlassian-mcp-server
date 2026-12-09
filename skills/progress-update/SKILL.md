---
name: progress-update
description: "Write and post a grounded progress update to a Jira issue from a per-ticket work log that accumulates across agent sessions. Use when asked to: update the Jira ticket with what we did, post a progress comment, write a standup-style update on a ticket, add what changed this session to an issue, or move a ticket forward with an accurate summary. Composes Done / In flight / Blocked / Next from verified work-log entries and git history, diffs against the last posted update, shows the exact text for human approval, then posts via the Atlassian MCP write_jira tools. Use for progress update, update ticket, post progress, what did we do update, jira update, ticket comment, log progress."
---

# Progress Update

Post a progress comment to a Jira issue that reflects what was actually done —
not a guess. The difference between this and asking an agent to "add a comment"
is grounding: updates are composed from a per-ticket **work log** that any
session can append to, diffed against the last posted update, and approved by
the human before anything is written to Jira.

## Tool access

Call an operation directly when its exact name is in the current tool list.
Otherwise, if discovery and execution tools are available, discover the
operation and use the returned read/write runner and schema. This skill needs:
`read_jira` (issue + comments), `write_jira` (comment, transition). Never
invent an operation name.

## Work log (cross-session memory)

Each ticket has a running log at `.tracker/<KEY>.md` in the working repo
(gitignored by default). Whenever work on a ticket happens in a session —
code changed, decisions made, blockers hit, next steps planned — append a
dated entry:

```
## 2026-12-09 14:32
- fixed off-by-one in the retry backoff (commit a1b2c3d)
- decision: keep the 30s timeout; 10s caused flaky CI
```

Rules for logging:
- Facts only, with commit/PR/branch refs where they exist.
- Append as work happens, not retroactively from memory.
- Never log credentials, customer data, or anything not safe for the ticket's
  permission scope.

If the log is missing or empty, offer to reconstruct from git history
(`git log --since`, current branch, open PR) and show the reconstruction for
approval before posting anything.

## Workflow

### 1. Read the ticket

Fetch the issue with status and recent comments (fields: summary, status,
assignee, comment). Note the last progress comment you (or this workflow)
posted — its date is the diff baseline.

### 2. Compose

From work-log entries newer than the baseline, compose:

```
## Progress — <date range>

**Done**
- <change, with commit/PR refs>

**In flight**
- <what is mid-work, and what remains>

**Blocked / needs decision**
- <only if real>

**Next**
- <planned next steps>
```

Omit empty sections. One line per item. Under ~15 lines; long detail belongs
in the linked commits. Audience is a teammate who has not seen the session:
name files and behaviors, not agent-internal steps.

Render for Jira Cloud using the ADF structure the write_jira schema requires
(headings, bullet lists, code marks). If the schema accepts markdown, use it
as-is.

### 3. Confirm, then post

Show the human the exact composed text. Post only after they agree. After
posting, append a `posted: <date>` marker line to the work log so the next
update diffs from here.

### 4. Transition (optional, only if asked)

If the human also asked to move the ticket ("and move it to In Review"):
list transitions, map the words to a real transition by `to.name`
(in-progress -> "In Progress", in-review -> "In Review", done -> "Done";
show options when ambiguous), show `current -> target`, confirm, fire, and
re-read the issue to verify. If a transition returns 400 while the
transition list reports no required fields, retry once including
`"fields": {"resolution": {"name": "Done"}}` — Jira Server/DC close
workflows commonly require a resolution that the transition metadata does
not surface.

## Safety

- Reads never need confirmation. Every comment or transition shows the exact
  payload and requires an explicit yes.
- Default mutation is a comment. Never rewrite the description unless
  explicitly asked.
- On 401/403: stop and name which credential or scope failed; do not retry
  with guesses.
- Tokens never appear in logs, comments, or command output.
