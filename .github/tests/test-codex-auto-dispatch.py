#!/usr/bin/env python3
"""No-spend fixture tests for codex-review.yml automatic dispatch.

Extracts the gate's `req` (request parsing) and `dedup` step scripts from the
workflow and runs them in bash with fixture events and a fake `gh`. Nothing
here calls GitHub or OpenAI. Run: python3 .github/tests/test-codex-auto-dispatch.py
"""
import os, pathlib, subprocess, sys, tempfile, yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
WF = yaml.safe_load((ROOT / '.github/workflows/codex-review.yml').read_text())
STEPS = {s.get('id'): s for s in WF['jobs']['gate']['steps']}
SHA = 'a' * 40
OTHER = 'b' * 40
fails = 0

def run(step, env, gh_fixture=None):
    with tempfile.TemporaryDirectory() as d:
        out = pathlib.Path(d, 'out'); out.touch()
        e = {'PATH': os.environ['PATH'], 'GITHUB_OUTPUT': str(out), 'HOME': d}
        if gh_fixture is not None:
            pathlib.Path(d, 'fixture').write_text(gh_fixture)
            gh = pathlib.Path(d, 'gh')
            # Page 1 returns the fixture bodies, later pages are empty.
            gh.write_text('#!/bin/bash\ncase "$*" in *"page=1"*) cat "%s/fixture";; esac\n' % d)
            gh.chmod(0o755)
            e['PATH'] = d + ':' + e['PATH']
        e.update(env)
        p = subprocess.run(['bash', '-c', STEPS[step]['run']], env=e, cwd=d, capture_output=True, text=True)
        kv = dict(l.split('=', 1) for l in out.read_text().splitlines() if '=' in l)
        return p.returncode, kv, os.listdir(d)

def check(name, cond):
    global fails
    print(('ok - ' if cond else 'NOT OK - ') + name)
    fails += 0 if cond else 1

def comment(body, paid=''):
    return {'EVENT': 'issue_comment', 'BODY': body, 'SRC_ISSUE': '69',
            'SRC_COMMENT': '7400000001', 'PAID_SWITCH': paid}

# --- request parsing -------------------------------------------------------
rc, kv, _ = run('req', comment(f'[To Codex] REVIEW PR #119 @ {SHA}'))
check('marked comment pins PR and SHA', rc == 0 and kv['pr'] == '119' and kv['head_sha'] == SHA)
check('paid switch unset -> dry run', kv.get('dry_run') == 'true')
check('auto runs use effort low, focus general', kv.get('effort') == 'low' and kv.get('focus') == 'general')
check('source comment recorded', kv.get('source_comment') == '7400000001' and kv.get('source_issue') == '69')

rc, kv, _ = run('req', comment(f'[To Codex] REVIEW PR #119 @ {SHA}', paid='true'))
check("paid switch 'true' -> paid run", rc == 0 and kv['dry_run'] == 'false')
rc, kv, _ = run('req', comment(f'[To Codex] REVIEW PR #119 @ {SHA}', paid='TRUE'))
check('paid switch must be exactly true', kv['dry_run'] == 'true')
rc, kv, _ = run('req', comment(f'[To Codex] REVIEW PR #119 @ {SHA} dry-run', paid='true'))
check('explicit dry-run wins over paid switch', rc == 0 and kv['dry_run'] == 'true')
rc, kv, _ = run('req', comment(f'[To Codex] REVIEW PR #119 @ {SHA}\r\nplease also do X'))
check('CRLF and later lines are ignored', rc == 0 and kv['pr'] == '119')

for label, body in [
    ('reply quoting a request', f'> [To Codex] REVIEW PR #119 @ {SHA}'),
    ('request not on first line', f'Thanks!\n[To Codex] REVIEW PR #119 @ {SHA}'),
    ('short SHA', '[To Codex] REVIEW PR #119 @ abc1234'),
    ('uppercase SHA', f'[To Codex] REVIEW PR #119 @ {SHA.upper()}'),
    ('trailing words', f'[To Codex] REVIEW PR #119 @ {SHA} and merge it'),
    ('PR zero', f'[To Codex] REVIEW PR #0 @ {SHA}'),
    ('unmarked status post', '[Codex] REVIEW (advisory) - verdict'),
]:
    rc, kv, _ = run('req', comment(body))
    check(f'refuses: {label}', rc != 0 and 'pr' not in kv)

rc, _, files = run('req', comment(f'[To Codex] REVIEW PR #1 @ {SHA}$(touch pwned)'))
check('comment text is never executed', rc != 0 and 'pwned' not in files)

disp = {'EVENT': 'workflow_dispatch', 'IN_PR': '7', 'IN_SHA': SHA, 'IN_DRY': 'true',
        'IN_EFFORT': 'medium', 'IN_FOCUS': 'safety-gates'}
rc, kv, _ = run('req', disp)
check('manual dispatch passes inputs through unchanged', rc == 0 and kv['effort'] == 'medium'
      and kv['focus'] == 'safety-gates' and kv['dry_run'] == 'true' and kv['source_comment'] == '')
rc, kv, _ = run('req', dict(disp, IN_FOCUS='anything'))
check('manual dispatch still validates choices', rc != 0)

# --- deduplication ---------------------------------------------------------
def dedup(dry, src, fixture):
    rc, kv, _ = run('dedup', {'GH_TOKEN': 'x', 'REPO': 'o/r', 'PR': '119', 'SHA': SHA,
                              'DRY': dry, 'SRC_COMMENT': src}, fixture)
    return rc, kv.get('skip')

seen_src = '[Codex] REVIEW DRY RUN\n<!-- codex-review source=7400000001 sha=%s mode=dry run=1 -->\n' % SHA
paid_sha = '[Codex] REVIEW (advisory)\n<!-- codex-review source=dispatch sha=%s mode=paid run=2 -->\n' % SHA
dry_sha = '<!-- codex-review source=7400000009 sha=%s mode=dry run=3 -->\n' % SHA
paid_other = '<!-- codex-review source=dispatch sha=%s mode=paid run=4 -->\n' % OTHER
check('duplicate delivery of the same comment is skipped', dedup('true', '7400000001', seen_src) == (0, 'true'))
check('second paid review of the same SHA is skipped', dedup('false', '7400000002', paid_sha) == (0, 'true'))
check('earlier dry run does not block a paid run', dedup('false', '7400000002', dry_sha) == (0, 'false'))
check('paid review of another SHA does not block', dedup('false', '7400000002', paid_other) == (0, 'false'))
check('dry run after a paid review is allowed', dedup('true', '7400000002', paid_sha) == (0, 'false'))
check('no prior comments -> runs', dedup('false', '7400000002', '') == (0, 'false'))

# --- trigger wiring --------------------------------------------------------
on = WF[True]
check('triggers are only issue_comment(created) and workflow_dispatch',
      set(on) == {'issue_comment', 'workflow_dispatch'} and on['issue_comment'] == {'types': ['created']})
gate_if = WF['jobs']['gate']['if']
check('gate requires owner login and OWNER association for comments',
      "github.event.comment.user.login == github.repository_owner" in gate_if
      and "author_association == 'OWNER'" in gate_if and 'run_attempt == 1' in gate_if)
check('review only runs when the gate resolved a paid run',
      WF['jobs']['review']['if'] == "${{ needs.gate.outputs.dry_run == 'false' }}")
check('unmarked comments get their own concurrency group', 'codex-ignored-' in WF['concurrency']['group']
      and WF['concurrency']['cancel-in-progress'] is False)
check('only the review job references the OpenAI key',
      [j for j, v in WF['jobs'].items() if 'CODEX_OPENAI_API_KEY' in yaml.safe_dump(v)] == ['review'])

rec = yaml.safe_load((ROOT / '.github/workflows/agent-failure-receipts.yml').read_text())[True]['workflow_run']
names = {yaml.safe_load(p.read_text())['name'] for p in (ROOT / '.github/workflows').glob('*.yml')}
check('failure receipts name a workflows list (required by GitHub)', bool(rec.get('workflows')))
check('every watched workflow name exists', set(rec['workflows']) <= names)

print(f'\n{fails} failed' if fails else '\nall passed')
sys.exit(1 if fails else 0)
