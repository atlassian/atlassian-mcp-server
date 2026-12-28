"""Run with python3 -B scripts/test_jql_builder.py."""
from pathlib import Path
import sys
import unittest

sys.path.insert(
    0, str(Path(__file__).resolve().parents[1] / 'skills' / 'generate-status-report' / 'scripts')
)

from jql_builder import build_project_query


class TestProjectQuery(unittest.TestCase):
    def test_default_order_by(self):
        self.assertEqual(
            build_project_query('PROJ'),
            'project = "PROJ" AND status != Done ORDER BY priority DESC, updated DESC',
        )

    def test_custom_order_by(self):
        self.assertEqual(
            build_project_query('PROJ', order_by='updated asc,priority DESC, key'),
            'project = "PROJ" AND status != Done ORDER BY updated asc, priority DESC, key',
        )

    def test_single_field_order_by(self):
        self.assertEqual(
            build_project_query('PROJ', order_by='updated DESC'),
            'project = "PROJ" AND status != Done ORDER BY updated DESC',
        )

    def test_no_order_by(self):
        self.assertEqual(
            build_project_query('PROJ', order_by=''),
            'project = "PROJ" AND status != Done',
        )

    def test_invalid_order_by(self):
        for order_by in (
            'updated DESC; status = Done',
            'updated DESC OR status = Done',
            'updated DESC OR priority',
            'updated DESC, "priority"',
            'updated DESC, issue IN (PROJ-1)',
            'updated DESC,',
            'updated DESC, , priority',
        ):
            with self.subTest(order_by=order_by):
                with self.assertRaises(ValueError):
                    build_project_query('PROJ', order_by=order_by)

    def test_value_sanitization_unchanged(self):
        with self.assertRaises(ValueError):
            build_project_query('PROJ,OTHER')


if __name__ == '__main__':
    unittest.main()
