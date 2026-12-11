from collections import Counter, defaultdict
from csv import DictWriter
from pathlib import Path
from shutil import copyfile
from xml.etree import ElementTree as ET
import json
import re
import sys

import lizard


ROOT = Path(__file__).resolve().parents[1]
LAB = Path(sys.argv[1]).resolve()
SCRATCH = LAB / 'scratch'
SOURCE = LAB / 'src'
TARGETS = {
    'Spring Boot': ('services/core-api/siare-core/src/main/java', {'.java'}),
    'Flask': ('services/content-ai/app', {'.py'}),
    'Express': ('services/progress-api/src', {'.ts'}),
    'Next.js': ('frontend/src', {'.ts', '.tsx', '.mjs', '.js'}),
}


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def read(path):
    return path.read_text(encoding='utf-8-sig', errors='replace') if path.is_file() else ''


def item_json(path):
    source = read(path)
    return json.loads(source) if source.strip() else None


def pct(hit, total):
    return round(100 * hit / total, 2) if total else None


def counts(total, fail, skip):
    return dict(reported=total, executed=total-skip, passed=total-fail-skip, failed=fail, skipped=skip)


def normalized_path(value):
    value = value.replace('\\', '/')
    for component in ('app/', 'frontend/', 'services/'):
        if value.lstrip('./').startswith(component):
            return value.lstrip('./')
        marker = '/' + component
        if marker in value:
            return component + value.rsplit(marker, 1)[-1]
    return Path(value).name


def test_maven():
    out, summaries = Counter(), []
    for path in sorted((SCRATCH / 'core').glob('TEST-*.xml')):
        attrs = ET.parse(path).getroot().attrib
        row = {k: int(attrs[k]) for k in ('tests', 'errors', 'failures', 'skipped')}
        out.update(row)
        summaries.append(dict(suite=attrs['name'], seconds=float(attrs['time']), **row))
    if not summaries:
        return None
    dump(ROOT / 'raw/surefire-suites.json', summaries)
    return counts(out['tests'], out['errors'] + out['failures'], out['skipped'])


def test_flask():
    log = read(SCRATCH / 'flask-run.log')
    ran = re.search(r'^Ran (\d+) tests? in ([\d.]+)s$', log, re.M)
    result = re.search(r'^(OK|FAILED)(?: \(([^\n]+)\))?$', log, re.M)
    if not (ran and result):
        return None
    status = dict((k, int(v)) for k, v in re.findall(r'(failures|errors|skipped|expected failures|unexpected successes)=(\d+)', result[2] or ''))
    dump(ROOT / 'raw/flask-suite.json', dict(seconds=float(ran[2]), status=result[1], details=status))
    lines = [line for line in log.splitlines() if re.match(r'^test_[\w]+ \(test_[\w]+\.[\w.]+\)(?: \.\.\. (?:ok|FAIL|ERROR))?$', line)]
    (ROOT / 'logs/flask-tests.log').write_text('\n'.join(lines + [ran[0], result[0]]) + '\n', encoding='utf-8')
    return counts(int(ran[1]), status.get('failures', 0) + status.get('errors', 0) + status.get('unexpected successes', 0), status.get('skipped', 0) + status.get('expected failures', 0))


def test_node(component, name='test'):
    raw = read(SCRATCH / component / f'{name}.tap')
    tally = dict((key, int(value)) for key, value in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$', raw, re.M))
    if not tally:
        return None
    lines = [line for line in raw.splitlines() if re.match(r'^(?:TAP version|(?:not )?ok |# (?:tests|pass|fail|skipped|cancelled|todo|duration_ms) |1\.\.)', line)]
    (ROOT / 'logs' / f'{component}-{name}.log').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    result = counts(tally['tests'], tally['fail'] + tally['cancelled'], tally['skipped'] + tally.get('todo', 0))
    result['passed'] = tally['pass']
    return result


def coverage_java():
    path = SCRATCH / 'core/jacoco.xml'
    if not path.is_file():
        return None
    tree = ET.parse(path).getroot()
    for name in ('csv', 'xml'):
        copyfile(path.with_suffix('.' + name), ROOT / 'coverage' / f'jacoco.{name}')
    data = {ctr.get('type'): (int(ctr.get('covered')), int(ctr.get('missed'))) for ctr in tree.findall('counter')}
    return {f'{unit.lower()}_pct': pct(covered, covered + missed) for unit, (covered, missed) in data.items()}


def coverage_flask():
    path = SCRATCH / 'flask/coverage.json'
    data = item_json(path)
    if not data:
        return None
    for name in ('json', 'xml'):
        if path.with_suffix('.' + name).is_file():
            copyfile(path.with_suffix('.' + name), ROOT / 'coverage' / f'flask.{name}')
    totals = data['totals']
    return {'line_pct': pct(totals['covered_lines'], totals['num_statements']), 'branch_pct': pct(totals['covered_branches'], totals['num_branches'])}


def coverage_node(component):
    path = SCRATCH / component / 'coverage.lcov'
    body = read(path)
    counts_by_key = Counter()
    for key, value in re.findall(r'^(LF|LH|BRF|BRH):(\d+)$', body, re.M):
        counts_by_key[key] += int(value)
    if not counts_by_key['LF']:
        return None
    (ROOT / 'coverage' / f'{component}.lcov').write_text(body.replace('/work/source/', ''), encoding='utf-8')
    return {'line_pct': pct(counts_by_key['LH'], counts_by_key['LF']), 'branch_pct': pct(counts_by_key['BRH'], counts_by_key['BRF'])}


def maintainability(component, folder, extensions, details):
    paths = sorted(p for p in (SOURCE / folder).rglob('*') if p.suffix in extensions)
    if component == 'Flask':
        paths.append(SOURCE / 'services/content-ai/wsgi.py')
    fragments = defaultdict(list)
    sizes = {}
    functions = []
    n = 8
    for i, path in enumerate(paths):
        data = read(path)
        rel = path.relative_to(SOURCE).as_posix()
        analysis = lizard.analyze_file.analyze_source_code(str(path), data)
        for function in analysis.function_list:
            functions.append(function.cyclomatic_complexity)
            details.append(dict(component=component, file=rel, line=function.start_line,
                                function=function.name, cc=function.cyclomatic_complexity))
        lines = [line.strip() for line in data.splitlines() if re.search(r'[\w\d]', line)
                 and not line.lstrip().startswith(('#', '//', '/*', '*', 'import ', 'package '))]
        sizes[i] = len(lines)
        for start in range(len(lines) - n + 1):
            fragments[tuple(lines[start:start + n])].append((i, start))
    duplicated = set()
    for locations in fragments.values():
        if len(locations) < 2:
            continue
        first, last = locations[0], locations[-1]
        if first[0] == last[0] and last[1] - first[1] < n:
            continue
        for i, start in locations:
            duplicated.update((i, line) for line in range(start, start + n))
    return dict(files=len(paths), analyzed_lines=sum(sizes.values()), duplicated_lines=len(duplicated),
                duplication_pct=pct(len(duplicated), sum(sizes.values())), functions=len(functions),
                cc_gt_15=sum(x > 15 for x in functions), max_cc=max(functions, default=None))


def lint():
    ruff = item_json(SCRATCH / 'ruff.json')
    bandit = item_json(SCRATCH / 'bandit.json')
    if ruff is not None:
        ruff = [dict(rule=i['code'], file=normalized_path(i['filename']), line=i['location']['row'],
                     message=i['message']) for i in ruff]
        dump(ROOT / 'raw/ruff.json', ruff)
    if bandit is not None:
        bandit = [dict(rule=i['test_id'], severity=i['issue_severity'], confidence=i['issue_confidence'],
                       file=normalized_path(i['filename']), line=i['line_number'], tag=i['test_name'],
                       cwe=i.get('issue_cwe', {}).get('id')) for i in bandit['results']]
        dump(ROOT / 'raw/bandit.json', bandit)
    npm = {}
    for name in ('frontend', 'progress-api'):
        data = item_json(SCRATCH / f'npm-{name}.json')
        if data and 'metadata' in data:
            dump(ROOT / 'raw' / f'npm-{name}.json', data)
            npm[name] = data['metadata']['vulnerabilities']
    return ruff, bandit, npm


def build_state():
    metadata = {}
    for name in ('build', 'typecheck'):
        path = SCRATCH / 'frontend' / f'{name}.exit'
        report = read(SCRATCH / 'frontend' / f'{name}.log')
        metadata[name] = int(read(path).strip()) == 0 if path.is_file() else None
        if report:
            safe = [line for line in report.splitlines() if re.search(r'Compiled|TypeScript|next build|tsc --noEmit|Error|Generating static pages|Collecting page data|Build error|failed|SIGKILL', line, re.I)]
            (ROOT / 'logs' / f'next-{name}.log').write_text('\n'.join(safe) + '\n', encoding='utf-8')
    for key, name in [('e2e', 'e2e'), ('e2e_landing', 'e2e-landing')]:
        result = item_json(SCRATCH / 'frontend' / f'{name}.json')
        if not (result and result.get('stats')):
            continue
        stats = result['stats']
        checks = []
        def visit(suites):
            for suite in suites:
                for spec in suite.get('specs', []):
                    statuses = [t['status'] for t in spec['tests']]
                    known_causes = set()
                    for test in spec['tests']:
                        for attempt in test['results']:
                            for failure in attempt.get('errors', []):
                                message = failure.get('message', '')
                                cause = next((c for c in ('Target crashed', 'Target page, context or browser has been closed', 'Timeout', 'strict mode violation') if c in message), 'assertion_or_other')
                                known_causes.add(cause)
                    checks.append(dict(file=spec['file'], title=spec['title'], ok=spec['ok'], statuses=statuses, causes=sorted(known_causes)))
                visit(suite.get('suites', []))
        visit(result['suites'])
        run_error = None
        if result.get('errors'):
            run_error = 'fixture_port_in_use' if any('already used' in e.get('message', '') for e in result['errors']) else 'runner_error'
        metadata[key] = {'passed': stats['expected'], 'failed': stats['unexpected'], 'skipped': stats['skipped'],
                         'flaky': stats['flaky'], 'seconds': stats['duration'] / 1000, 'runner_error': run_error,
                         'failure_causes': dict(Counter(cause for check in checks for cause in check['causes']))}
        suffix = name.removeprefix('e2e')
        dump(ROOT / 'raw' / f'playwright{suffix}.json', {'suites': checks, 'stats': metadata[key]})
    retry_log = read(SCRATCH / 'frontend/e2e-landing-retry.log')
    retry_exit = read(SCRATCH / 'frontend/e2e-landing-retry.exit')
    planned = re.search(r'Running (\d+) tests', retry_log)
    if planned and retry_exit.strip():
        checks = [dict(number=int(number), project=project, file=file, line=int(line), title=title,
                       status={'✓':'passed', '✘':'failed', '-':'skipped'}[status], display_duration=duration)
                  for status, number, project, file, line, title, duration in re.findall(
                      r'^\s*([✓✘-])\s+(\d+)\s+\[([^\]]+)\]\s+›\s+([^:\n]+):(\d+):\d+\s+›\s+(.+?)(?:\s+\(([\d.]+(?:ms|s|m))\))?\s*$', retry_log, re.M)]
        totals = Counter(check['status'] for check in checks)
        metadata['e2e_landing_retry'] = dict(passed=totals['passed'], failed=totals['failed'], skipped=totals['skipped'],
            unfinished=int(planned[1])-len(checks), planned=int(planned[1]), exit_code=int(retry_exit),
            runner_error='wall_timeout' if int(retry_exit) == 124 else None)
        dump(ROOT / 'raw/playwright-landing-retry.json', {'cases': checks, 'stats': metadata['e2e_landing_retry']})
    metadata['integration_oidc'] = test_node('frontend', 'integration-oidc')
    metadata['integration_activities'] = test_node('frontend', 'integration-activities')
    metadata['integration_nexo'] = test_node('frontend', 'integration-nexo')
    nexo_exit = read(SCRATCH / 'frontend/integration-nexo.exit').strip()
    if nexo_exit:
        metadata['nexo_exit'] = int(nexo_exit)
    smoke_path = SCRATCH / 'frontend/e2e-smoke.ndjson'
    smoke_exit = SCRATCH / 'frontend/e2e-smoke.exit'
    if smoke_path.is_file() and smoke_exit.is_file():
        events = [json.loads(line) for line in read(smoke_path).splitlines()]
        checks = [event for event in events if event['event'] == 'result']
        outcome = Counter(event['status'] for event in checks)
        metadata['e2e_smoke'] = {
            'passed': outcome['passed'], 'failed': outcome['failed'] + outcome['timedOut'],
            'skipped': outcome['skipped'], 'interrupted': outcome['interrupted'],
            'planned': next((event['tests'] for event in events if event['event'] == 'begin'), None),
            'exit_code': int(read(smoke_exit).strip()),
        }
        dump(ROOT / 'raw/playwright-smoke.json', {'cases': checks, 'stats': metadata['e2e_smoke']})
    return metadata


quality = {
    'Spring Boot': {'tests': test_maven(), 'coverage': coverage_java(), 'tool': 'Surefire, JaCoCo 0.8.13'},
    'Flask': {'tests': test_flask(), 'coverage': coverage_flask(), 'tool': 'unittest, coverage.py 7.18.0'},
    'Express': {'tests': test_node('progress'), 'coverage': coverage_node('progress'), 'tool': 'node:test, V8 sobre dist importado'},
    'Next.js': {'tests': test_node('frontend'), 'coverage': coverage_node('frontend'), 'tool': 'node:test, V8 sobre src importado'},
}
details = []
for component, args in TARGETS.items():
    quality[component]['maintainability'] = maintainability(component, *args, details)
with (ROOT / 'raw/complexity.csv').open('w', newline='', encoding='utf-8-sig') as handle:
    writer = DictWriter(handle, fieldnames=['component', 'file', 'line', 'function', 'cc'])
    writer.writeheader()
    writer.writerows(sorted(details, key=lambda item: (-item['cc'], item['file'], item['line'])))
ruff, bandit, npm = lint()
dump(ROOT / 'raw/quality.json', {'components': quality, 'next_verification': build_state(),
     'ruff': None if ruff is None else Counter(d['rule'] for d in ruff),
     'bandit': None if bandit is None else Counter(d['severity'] for d in bandit), 'npm': npm})
