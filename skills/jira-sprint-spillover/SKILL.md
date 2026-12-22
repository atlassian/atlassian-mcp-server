---
name: jira-sprint-spillover
description: >-
  List the unfinished work in a Jira sprint as a tentative spillover table, with
  each work item's assignee, reporter, priority and story points. Use when the
  user asks for a spillover list, carry-over list, what might spill into the
  next sprint, or a table of the In Progress and To Do work items in a sprint
  with their story points and owners, from a Jira project, board, sprint or
  Jira URL.
---

# Jira Sprint Spillover

Produce one table of a sprint's unfinished work, so a team can mark what is likely to carry
over into the next sprint and why. The output is a list for the team to review, not a
forecast: do not predict which work items will or will not finish.

This skill is read-only. Do not transition, reassign, re-estimate or move work items
between sprints unless the user explicitly asks for that after reviewing the table.

## Tool access

Call an operation directly when exposed. Otherwise, discover it when discovery is available
and use the matching runner and returned schema. If neither path exists, report the missing
capability. Use `searchJiraIssuesUsingJql` for the sprint query, and `listJiraBoards`,
`listJiraBoardSprints` and `getJiraBoardConfig` for board and sprint context when available.
Confirm exact parameters from the session schema.

## Get the scope

Do not guess the scope. If the user gives no project key, board, sprint or Jira URL, ask for
one. Then settle two things before querying:

- **Which sprint.** Default to the active sprint (`sprint in openSprints()`). For a named or
  past sprint, resolve its numeric id from the board's sprint list and use `sprint = <id>`.
  If a project has more than one active sprint, ask which board or sprint is meant.
- **Which statuses count as unfinished.** Default to the literal statuses `In Progress` and
  `To Do`. If the board uses other names for those columns, read the board configuration or
  ask the user, and use the status names it maps to those columns.

## Three mistakes to avoid

Each of these returns a plausible table that is wrong.

1. **Filter by status name, not status category.** The "In Progress" category also holds
   statuses such as In Review or Staging, and "To Do" can hold Blocked. Use
   `status in ("In Progress", "To Do")`, never `statusCategory in (...)`, unless the user
   asks for everything that is not done.
2. **Exclude epics.** An epic can match a sprint query through its children even though it
   is not sprint work. Add `AND issuetype != Epic`.
3. **Do not guess the story points field.** It is a custom field whose id differs per site,
   and a site can have both "Story Points" and "Story point estimate". Read one work item
   from the sprint with `view: "evidence"`, which maps custom fields under
   `fields.customFields`, and take the id of the field the board estimates with. If both
   fields hold values, ask which one the team uses.

## Query the sprint

```
project = <KEY>
  AND sprint in openSprints()          # or: sprint = <SPRINT_ID>
  AND status in ("In Progress", "To Do")
  AND issuetype != Epic
ORDER BY cf[<STORY_POINTS_FIELD_NUMBER>] DESC
```

Request only `summary`, `status`, `assignee`, `reporter`, `priority`, `issuetype` and the
story points field. Page with `nextPageToken` until `isLast` is true, so a long sprint is
not cut off at the first page.

Keep work items with no estimate. Show their story points as `-` and count them separately,
because unestimated work still carries over.

## Build the table

Sort by story points, highest first, then by key.

| Work item | Summary | Status | Assignee | Reporter | Priority | Story points | Reason for spillover |
| --- | --- | --- | --- | --- | --- | --- | --- |

- **Work item**: the key, linked to the work item's full URL.
- **Assignee**: display name, or `Unassigned`.
- **Reason for spillover**: leave empty. The team fills it in. Do not infer a reason from
  comments or history unless the user asks for that.

## Report the scope with the table

State these above or below the table, so the user can check the scope:

- the sprint name and dates, and the project or board it came from
- the statuses included
- the number of work items and the total story points
- the number of work items with no estimate
- anything left out or not checked, such as a second active sprint or a page that failed

If the query returns nothing, say so and give the JQL that ran. An empty result usually
means the status names differ from the defaults, not that the sprint is finished.
