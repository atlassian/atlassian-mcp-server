"""Run with python3 -B scripts/test_jql_builder.py."""
from pathlib import Path
import sys

sys.path.insert(
    0,
    str(Path(__file__).resolve().parents[1] / 'skills' / 'generate-status-report' / 'scripts'),
)

import jql_builder


def expect_value_error(fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except ValueError:
        return
    raise AssertionError(f'Expected ValueError for {fn.__name__}({args!r}, {kwargs!r})')


def main():
    # days_back=0 must be included rather than silently dropped.
    q0 = jql_builder.build_project_query('PROJ', days_back=0, order_by='')
    assert 'updated >= -0d' in q0, q0

    # days_back=None must omit the updated filter.
    q_none = jql_builder.build_project_query('PROJ', days_back=None, order_by='')
    assert 'updated >=' not in q_none, q_none

    # Boolean values must be rejected even though bool subclasses int.
    for bad in (True, False, -1, 1.5, '7'):
        expect_value_error(jql_builder.build_project_query, 'PROJ', days_back=bad, order_by='')
        expect_value_error(jql_builder.build_completed_query, 'PROJ', days_back=bad)

    # Valid non-negative integer works in build_completed_query too.
    assert 'resolved >= -0d' in jql_builder.build_completed_query('PROJ', days_back=0)
    assert 'resolved >= -7d' in jql_builder.build_completed_query('PROJ', days_back=7)
    print('jql_builder days_back checks pass.')


if __name__ == '__main__':
    main()
