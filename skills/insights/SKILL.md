---
name: insights
description: Find tables and other resources in the Atlassian Insights data catalog, inspect dataset metadata or lineage, and answer data questions with bounded read-only SQL through Atlassian MCP v2.
---

# Atlassian Insights

Load [Teamwork Graph context](../teamwork-graph-context/SKILL.md) for site
selection, tool access, and source handling. Answer in the conversation. Use
Insights catalog records and query results as the evidence for the answer.

## Connect to the site

Use `getAccessibleAtlassianResources` and keep the selected site's `cloudId`
for every call. Insights requires OAuth 2.1 with
`read:insights:agent-interface`. If the operation is exposed directly, call
it directly. Otherwise, look up the named operation with `discover` on that
site. Use the returned name and schema with the advertised read runner
(`executeRead` or the client's `execute`). Pass `cloudId` alongside the
operation name and put its arguments in `inputs`.

## Find and inspect a resource

1. Use `searchInsightsResources` with the table name or business term.
   For SQL, filter to tables if the schema supports it. Use a small page
   and the `filters` object
   `{"operator":"exact","field":"entity_type","value":"table"}`.
   Start at page 1 and use the returned next page with the same query, filter,
   and limit if needed. Stop when the resource is identified or paging ends.
2. Compare title, description, integration, database, and schema. Ask the
   user to choose if several results still fit. Pass the matched resource's
   `id` to `getInsightsResource`. Use the full table name or verified
   database, schema, and table metadata. Use the selected resource's
   `integration` field as the integration ID for SQL.
3. For source or dependency questions, pass the resource ID to
   `getInsightsResourceLineage`. Start with one hop in each direction and
   expand only where the question calls for it.

## Run bounded SQL

Use `queryInsightsSql` with the integration ID and a SQL query.
Use the integration's dialect and verified table and column names. Run a
read-only `SELECT` with only the needed columns and filters for the requested
scope and time range. Use a small `LIMIT` for previews and aggregate in SQL
for totals. Inspect the result for errors or truncation. State the table and
query scope in the answer, and report any gaps that affect the conclusion.

If the tool is unavailable, identify the missing operation and explain what
it prevents. If catalog metadata explicitly denies query access, stop before
SQL. On a permission or policy denial, stop that operation and report the
affected site and resource or integration. Leave inaccessible data unknown.

## Catalog changes

The documented MCP v2 Insights operations are read-only. For a create or
update request, report that the change is unavailable through these tools.
Before any catalog write through a supported interface, show the site,
target, and exact proposed values or changes and wait for explicit
confirmation. A permission denial does not authorize switching interfaces.
