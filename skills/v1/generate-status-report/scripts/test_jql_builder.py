"""Tests for jql_builder.py.

Run with:
    python3 -m pytest skills/generate-status-report/scripts/test_jql_builder.py -v
or:
    python3 skills/generate-status-report/scripts/test_jql_builder.py
"""

import unittest
from jql_builder import (
    sanitize_jql_value,
    sanitize_jql_list,
    sanitize_order_by_clause,
    build_project_query,
    build_blocked_query,
    build_completed_query,
    build_in_progress_query,
    build_risk_query,
    build_unassigned_query,
)


class TestSanitizeJqlValue(unittest.TestCase):
    """Unit tests for sanitize_jql_value."""

    def test_valid_alphanumeric(self):
        self.assertEqual(sanitize_jql_value("PROJECT1"), "PROJECT1")

    def test_valid_with_hyphen_and_underscore(self):
        self.assertEqual(sanitize_jql_value("my-project_key"), "my-project_key")

    def test_valid_email(self):
        self.assertEqual(sanitize_jql_value("user@example.com"), "user@example.com")

    def test_empty_string_passthrough(self):
        self.assertEqual(sanitize_jql_value(""), "")

    def test_none_passthrough(self):
        self.assertIsNone(sanitize_jql_value(None))

    def test_rejects_double_quotes(self):
        # The safe_pattern regex rejects '"' before the escape branch is
        # reached, so inputs with double quotes raise ValueError.  The
        # caller is responsible for pre-stripping them if needed.
        with self.assertRaises(ValueError):
            sanitize_jql_value('value "quoted"')

    def test_rejects_comma(self):
        with self.assertRaises(ValueError):
            sanitize_jql_value("value1, value2")

    def test_rejects_semicolon(self):
        with self.assertRaises(ValueError):
            sanitize_jql_value("value; DROP TABLE")

    def test_rejects_single_quote(self):
        with self.assertRaises(ValueError):
            sanitize_jql_value("it's")

    def test_rejects_backtick(self):
        with self.assertRaises(ValueError):
            sanitize_jql_value("`shell`")


class TestSanitizeOrderByClause(unittest.TestCase):
    """Unit tests for sanitize_order_by_clause."""

    def test_single_field_no_direction(self):
        self.assertEqual(sanitize_order_by_clause("priority"), "priority")

    def test_single_field_desc(self):
        self.assertEqual(sanitize_order_by_clause("priority DESC"), "priority DESC")

    def test_single_field_asc(self):
        self.assertEqual(sanitize_order_by_clause("updated ASC"), "updated ASC")

    def test_case_insensitive_direction(self):
        self.assertEqual(sanitize_order_by_clause("priority desc"), "priority desc")

    def test_default_order_by_no_longer_raises(self):
        """Regression test for issue #258: default order_by must not raise ValueError."""
        result = sanitize_order_by_clause("priority DESC, updated DESC")
        self.assertEqual(result, "priority DESC, updated DESC")

    def test_multiple_fields(self):
        result = sanitize_order_by_clause("priority DESC, updated DESC, created ASC")
        self.assertEqual(result, "priority DESC, updated DESC, created ASC")

    def test_strips_whitespace_around_parts(self):
        result = sanitize_order_by_clause("  priority DESC  ,  updated DESC  ")
        self.assertEqual(result, "priority DESC, updated DESC")

    def test_dotted_field_name(self):
        result = sanitize_order_by_clause("cf.customfield_10001 ASC")
        self.assertEqual(result, "cf.customfield_10001 ASC")

    def test_empty_string_passthrough(self):
        self.assertEqual(sanitize_order_by_clause(""), "")

    def test_none_passthrough(self):
        self.assertIsNone(sanitize_order_by_clause(None))

    def test_rejects_semicolon_injection(self):
        with self.assertRaises(ValueError):
            sanitize_order_by_clause("priority; DROP TABLE issues")

    def test_rejects_sql_comment_injection(self):
        with self.assertRaises(ValueError):
            sanitize_order_by_clause("priority -- comment")

    def test_rejects_multiple_directions(self):
        with self.assertRaises(ValueError):
            sanitize_order_by_clause("priority DESC ASC")

    def test_rejects_empty_segment(self):
        # A trailing comma produces an empty segment after splitting
        with self.assertRaises(ValueError):
            sanitize_order_by_clause("priority DESC,")


class TestSanitizeJqlList(unittest.TestCase):
    """Unit tests for sanitize_jql_list."""

    def test_sanitizes_all_values(self):
        result = sanitize_jql_list(["Project A", "Project-B"])
        self.assertEqual(result, ["Project A", "Project-B"])

    def test_raises_on_invalid_value(self):
        with self.assertRaises(ValueError):
            sanitize_jql_list(["valid", "invalid; injection"])


class TestBuildProjectQuery(unittest.TestCase):
    """Unit tests for build_project_query."""

    def test_default_parameters(self):
        """Regression for issue #258: default call must not raise ValueError."""
        query = build_project_query("PROJ")
        self.assertIn('project = "PROJ"', query)
        self.assertIn("ORDER BY priority DESC, updated DESC", query)
        self.assertIn("status != Done", query)

    def test_with_statuses(self):
        query = build_project_query("PROJ", statuses=["To Do", "In Progress"])
        self.assertIn('status IN ("To Do", "In Progress")', query)

    def test_exclude_done_false(self):
        query = build_project_query("PROJ", exclude_done=False)
        self.assertNotIn("status != Done", query)

    def test_with_priorities(self):
        query = build_project_query("PROJ", priorities=["Highest", "High"])
        self.assertIn('priority IN ("Highest", "High")', query)

    def test_with_days_back(self):
        query = build_project_query("PROJ", days_back=7)
        self.assertIn("updated >= -7d", query)

    def test_with_assignee(self):
        query = build_project_query("PROJ", assignee="user@example.com")
        self.assertIn('assignee = "user@example.com"', query)

    def test_with_assignee_empty(self):
        query = build_project_query("PROJ", assignee="EMPTY")
        self.assertIn("assignee is EMPTY", query)

    def test_custom_order_by(self):
        query = build_project_query("PROJ", order_by="created ASC")
        self.assertIn("ORDER BY created ASC", query)

    def test_multi_field_order_by(self):
        query = build_project_query("PROJ", order_by="priority DESC, created ASC")
        self.assertIn("ORDER BY priority DESC, created ASC", query)

    def test_invalid_days_back_raises(self):
        with self.assertRaises(ValueError):
            build_project_query("PROJ", days_back=-1)

    def test_invalid_project_key_raises(self):
        with self.assertRaises(ValueError):
            build_project_query("PROJ; DROP TABLE")

    def test_no_order_by(self):
        query = build_project_query("PROJ", order_by="")
        self.assertNotIn("ORDER BY", query)


class TestBuildBlockedQuery(unittest.TestCase):

    def test_basic(self):
        query = build_blocked_query("PROJ")
        self.assertIn('project = "PROJ"', query)
        self.assertIn("status = Blocked", query)
        self.assertIn("ORDER BY priority DESC, created ASC", query)

    def test_high_priority_only(self):
        query = build_blocked_query("PROJ", high_priority_only=True)
        self.assertIn("priority IN (Highest, High)", query)


class TestBuildCompletedQuery(unittest.TestCase):

    def test_basic(self):
        query = build_completed_query("PROJ")
        self.assertIn('project = "PROJ"', query)
        self.assertIn("status = Done", query)
        self.assertIn("resolved >= -7d", query)

    def test_custom_days_back(self):
        query = build_completed_query("PROJ", days_back=14)
        self.assertIn("resolved >= -14d", query)

    def test_invalid_days_back(self):
        with self.assertRaises(ValueError):
            build_completed_query("PROJ", days_back=-5)


class TestBuildInProgressQuery(unittest.TestCase):

    def test_basic(self):
        query = build_in_progress_query("PROJ")
        self.assertIn('status IN ("In Progress", "In Review")', query)

    def test_with_priorities(self):
        query = build_in_progress_query("PROJ", priorities=["Highest"])
        self.assertIn('priority IN ("Highest")', query)


class TestBuildRiskQuery(unittest.TestCase):

    def test_basic(self):
        query = build_risk_query("PROJ")
        self.assertIn("status = Blocked", query)
        self.assertIn("duedate < now()", query)

    def test_exclude_overdue(self):
        query = build_risk_query("PROJ", include_overdue=False)
        # When include_overdue=False the WHERE clause should not contain
        # duedate conditions, but the fixed ORDER BY still uses duedate.
        self.assertNotIn("duedate < now()", query)


class TestBuildUnassignedQuery(unittest.TestCase):

    def test_basic(self):
        query = build_unassigned_query("PROJ")
        self.assertIn("assignee is EMPTY", query)
        self.assertIn("status != Done", query)

    def test_include_done(self):
        query = build_unassigned_query("PROJ", exclude_done=False)
        self.assertNotIn("status != Done", query)


if __name__ == "__main__":
    unittest.main(verbosity=2)
