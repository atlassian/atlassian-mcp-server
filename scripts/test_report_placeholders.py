"""Run with python3 -B scripts/test_report_placeholders.py."""
import importlib
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'skills' / 'atlassian-design'))


def main():
    for name in ('render_kit', 'render_kit_next'):
        kit = importlib.import_module(name)
        unfilled = kit.unfilled
        assert unfilled('<p>Missing {2}, {1}, and {2}</p>') == ['{1}', '{2}']
        for tag in ('script', 'style', 'pre', 'code', 'SCRIPT', 'STYLE', 'sCrIpT', 'sTyLe', 'PrE', 'CoDe'):
            html = f'<{tag} type="text/plain">\n{{3}}\n</{tag}> <p>{{1}}</p>'
            assert unfilled(html) == ['{1}'], (name, tag)
            assert unfilled(f'<{tag}>{{2}}</{tag}>') == [], (name, tag)
        assert unfilled('<p>&lt;script&gt;{4}&lt;/script&gt;</p>') == ['{4}']
        # Chained placeholder substitution must not re-scan already-inserted link HTML.
        rendered = kit.text({
            'text': 'See {0} and {1}',
            'links': [
                {'title': 'Fix format {1} handler', 'url': 'https://example.com/1', 'icon': 'task'},
                {'title': 'Second link', 'url': 'https://example.com/2', 'icon': 'page'},
            ],
        })
        assert 'Fix format {1} handler' in rendered, (name, rendered)
        assert 'title="Fix format <a ' not in rendered, (name, rendered)
        assert rendered.count('<a ') == 2, (name, rendered)
        # Missing out-of-range placeholder stays literal so unfilled() can report it.
        partial = kit.text({
            'text': 'See {0} and {2}',
            'links': [{'title': 'First link', 'url': 'https://example.com/1', 'icon': 'task'}],
        })
        assert unfilled(partial) == ['{2}'], (name, partial)
    print('Placeholder checks pass for both report kits.')


if __name__ == '__main__':
    main()
