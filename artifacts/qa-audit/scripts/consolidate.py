from collections import Counter, defaultdict
from csv import DictReader, writer
from datetime import datetime
from hashlib import sha256
from math import floor, ceil
from pathlib import Path
from statistics import mean
from zoneinfo import ZoneInfo
import json
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'raw'
REPORTS = ROOT / 'reports'
RUN = sys.argv[1]
FOLLOWUP = sys.argv[2] if len(sys.argv) > 2 else None
BOGOTA = ZoneInfo('America/Bogota')
LAB = 'siare-qa-v100-20261203'
CONCURRENCY = [10, 25, 50, 100]


def load(name, default=None):
    path = RAW / name
    return json.loads(path.read_text(encoding='utf-8-sig')) if path.is_file() else default


def read_lines(name):
    path = RAW / name
    return path.read_text(encoding='utf-8-sig').splitlines() if path.is_file() else []


def ndjson(name, run=RUN):
    path = RAW / name
    if not path.is_file():
        return []
    content = path.read_text(encoding='utf-8-sig')
    records = []
    lines = content.splitlines()
    if lines and not content.endswith('\n') and not (RAW / f'persistence-{run}.tsv').exists():
        lines.pop()
    for line in lines:
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError:
            if line.strip():
                raise ValueError(f'NDJSON malformado en {name}, fila {len(records) + 1}') from None
    return records


def quantile(values, q):
    if not values:
        return None
    values = sorted(values)
    index = (len(values) - 1) * q
    return round(values[floor(index)] + (values[ceil(index)] - values[floor(index)]) * (index % 1), 3)


def peak_in_flight(rows):
    boundaries = [(r['start_ms'], 1) for r in rows] + [(r['end_ms'], -1) for r in rows]
    peak = active = 0
    for _, delta in sorted(boundaries):
        active += delta
        peak = max(peak, active)
    return peak


def scenario(start, end, rows):
    n = len(rows)
    good = sum(r['ok'] for r in rows)
    latency = [r['latency_ms'] for r in rows]
    durations_ok = [r['latency_ms'] for r in rows if r['ok']]
    status = Counter(str(r['status']) for r in rows if r['status'] is not None)
    classes = Counter(f'{int(k) // 100}xx' for k in status for _ in range(status[k]))
    elapsed = (max(r['end_ms'] for r in rows) - min(r['start_ms'] for r in rows)) / 1000 if rows else None
    spread = max(r['start_ms'] for r in rows) - min(r['start_ms'] for r in rows) if rows else None
    return dict(name=start['name'], vus=start['vus'], vus_used=len({r['vu'] for r in rows}),
                mode=start['mode'], planned=start['planned'], requests=n, successful=good, failed=n-good,
                peak_in_flight=peak_in_flight(rows), start_utc=start['utc'], end_utc=end.get('utc'),
                complete=bool(end), duration_s=round(elapsed, 4) if elapsed else None,
                first_to_last_start_ms=round(spread, 3) if spread is not None else None,
                rps=round(n / elapsed, 3) if elapsed else None,
                success_rps=round(good / elapsed, 3) if elapsed else None,
                error_pct=round(100 * (n-good)/n, 3) if n else None,
                mean_ms=round(mean(latency), 3) if latency else None,
                min_ms=round(min(latency), 3) if latency else None,
                max_ms=round(max(latency), 3) if latency else None,
                p50_ms=quantile(latency, .50), p90_ms=quantile(latency, .90),
                p95_ms=quantile(latency, .95), p99_ms=quantile(latency, .99),
                success_p95_ms=quantile(durations_ok, .95), status=dict(sorted(status.items())),
                http_2xx=classes['2xx'], http_4xx=classes['4xx'], http_5xx=classes['5xx'], rate_429=status['429'],
                timeouts=sum(r['error'] == 'timeout' for r in rows), transport=sum(r['error'] == 'transport' for r in rows))


def to_mib(value):
    factor = {'B': 2**-20, 'KiB': 2**-10, 'MiB': 1, 'GiB': 2**10, 'TiB': 2**20}
    match = re.fullmatch(r'([\d.]+)([A-Za-z]+)', value.strip())
    return round(float(match[1]) * factor[match[2]], 3) if match else None


def statistics(run=RUN):
    sample = defaultdict(list)
    for batch in ndjson(f'docker-stats-{run}.ndjson', run):
        for value in batch['samples']:
            if not value['Name'].startswith(LAB + '-') or '/' not in value['MemUsage']:
                continue
            name = value['Name'][len(LAB)+1:].removesuffix('-1')
            memory, limit = map(to_mib, value['MemUsage'].split('/', 1))
            sample[name].append(dict(start_utc=batch['start_utc'], end_utc=batch['end_utc'],
                                     cpu_pct=float(value['CPUPerc'].removesuffix('%')),
                                     memory_mib=memory, limit_mib=limit))
    return dict(sample)


def read_run(run):
    requests = defaultdict(list)
    starts, ends = {}, {}
    for record in ndjson(f'http-{run}.ndjson', run):
        kind = record['kind']
        if kind == 'request':
            requests[record['scenario']].append(record)
        elif kind == 'scenario_start':
            starts[record['name']] = record
        elif kind == 'scenario_end':
            ends[record['name']] = record
    return requests, starts, ends


requests, starts, ends = read_run(RUN)
scenarios = {k: scenario(start, ends.get(k, {}), requests[k]) for k, start in starts.items()}
sessions = Counter((r['method'], r['path'], r['expected'][0], r['ok']) for r in requests['sesiones'])
session_checks = [dict(method=method, path=path, expected=expected, count=count, ok=ok)
                  for (method, path, expected, ok), count in sorted(sessions.items())]
negatives = [dict(case=r['sequence'] + 1, method=r['method'], path=r['path'], expected=r['expected'][0],
                  observed=r['status'], ok=r['ok']) for r in sorted(requests['negativas'], key=lambda x: x['sequence'])]
stats = statistics()
resources = {name: dict(samples=len(rows), peak_cpu_pct=max(r['cpu_pct'] for r in rows),
                        mean_cpu_pct=round(mean(r['cpu_pct'] for r in rows), 3), peak_memory_mib=max(r['memory_mib'] for r in rows),
                        mean_memory_mib=round(mean(r['memory_mib'] for r in rows), 3), limit_mib=rows[0]['limit_mib'])
             for name, rows in stats.items() if rows}
followup = None
if FOLLOWUP:
    follow_requests, follow_starts, follow_ends = read_run(FOLLOWUP)
    followup = {'run': FOLLOWUP, 'pids_limit': 320, 'scenarios': {
        k: scenario(start, follow_ends.get(k, {}), follow_requests[k]) for k, start in follow_starts.items()}}
    follow_before, follow_after = read_lines('followup-lab-before.txt'), read_lines('followup-lab-after.txt')
    followup['restarts_unchanged'] = None if not (follow_before and follow_after) else (
        sorted(follow_before) == sorted(follow_after) and len(follow_after) == 4 and all(r.endswith(' 0 running healthy') for r in follow_after))
    followup['cgroup'] = read_lines('followup-core-cgroups.txt')
    followup['stat_observations'] = {k: len(v) for k, v in statistics(FOLLOWUP).items()}
for item in scenarios.values():
    if not item['end_utc']:
        continue
    start, end = map(datetime.fromisoformat, [item['start_utc'], item['end_utc']])
    item['observed_samples_overlapping'] = {
        k: sum(datetime.fromisoformat(row['end_utc']) >= start and datetime.fromisoformat(row['start_utc']) <= end for row in rows)
        for k, rows in stats.items()
    }

persistence = {}
for line in DictReader(read_lines(f'persistence-{RUN}.tsv'), delimiter='\t'):
    persistence[line['scope']] = {k: int(v) if v not in (None, 'NULL') else None for k, v in line.items() if k != 'scope'}
before, after = load('original-before.json'), load('original-after.json')
original_same = None if not (before and after) else (
    sorted(before['containers']) == sorted(after['containers']) and len(after['containers']) == 9
    and before['http'] == after['http'] and len(after['http']) == 3 and all(x.startswith('200 ') for x in after['http']))
lab_before, lab_after = read_lines('lab-before.txt'), read_lines('lab-after.txt')
restarts = None if not (lab_before and lab_after) else (
    sorted(lab_before) == sorted(lab_after) and len(lab_after) == 4 and all(r.endswith(' 0 running healthy') for r in lab_after))
quality = load('quality.json', {'components': {}, 'next_verification': {}})
matrix = []


def mark(label, passed, evidence):
    matrix.append(dict(requirement=label, status='NO EVALUADO' if passed is None else 'PASS' if passed else 'FAIL', evidence=evidence))


def observed(name):
    return scenarios.get(name) if scenarios.get(name, {}).get('complete') else None


def target(name, label, n):
    result = observed(name)
    mark(label, None if result is None else result['requests'] == n and result['successful'] == n,
         'Sin relatoría final' if result is None else f"{result['successful']}/{result['requests']} correctas · HTTP {result['status']}")
    return result


reg = target('registro_funcional', '100 registros válidos exitosos', 100)
auth = target('login_funcional', '100 autenticaciones válidas exitosas', 100)
main = [reg, auth, observed('sesiones'), observed('negativas')]
mark('Cero HTTP 5xx funcionales', None if not all(main) else not any(r['http_5xx'] for r in main),
     'Serie funcional, sesión y negativas')
persist = persistence.get('functional')
all_persist = persistence.get('all_synthetic')
mark('Persistencia en MySQL', None if not (persist and reg) else persist['row_count'] == reg['successful'] == 100,
     'Conteos SELECT por prefijo de corrida y cohorte')
expected_records = sum(r['status'] == 201 and r['path'] == '/auth/register' for rows in requests.values() for r in rows)
mark('Cero duplicados de correo e ID en las cuentas sintéticas', None if not all_persist else
     all_persist['row_count'] == all_persist['distinct_email'] == all_persist['distinct_id'] == expected_records,
     f'{expected_records} respuestas 201 en el tráfico capturado')
mark('Argon2id y hashes distintos de las cuentas funcionales', None if not persist else persist['row_count'] == persist['argon2id'] == persist['distinct_hash'] == 100,
     'Comparación de prefijo y COUNT DISTINCT dentro de MySQL')
for method, path, code, description in [
    ('GET', '/users/me', 200, 'Acceso protegido con identidad de cada cuenta'),
    ('GET', '/users/me/identity', 200, 'Identidad y rol USER activos'),
    ('GET', '/users/me/sessions', 200, 'Una sesión por cuenta con ID coherente'),
    ('POST', '/auth/logout', 200, 'Cierre de sesión'),
    ('GET', '/users/me', 401, 'Revocación del acceso tras cierre'),
    ('POST', '/auth/refresh', 401, 'Revocación del refresh tras cierre'),
]:
    passed = sessions[(method, path, code, True)]
    mark(description, None if not observed('sesiones') else passed == 100, f'{passed}/100 · {method} {path} → {code}')
for label, index in [('Usuario inexistente', 1), ('Acceso sin sesión', 2), ('Contraseña que viola política de registro', 3),
                     ('Contraseña de login incorrecta', 4), ('Registro duplicado', 5), ('Usuario común sin permisos de administración', 6)]:
    result = next((n for n in negatives if n['case'] == index), None)
    mark(label, None if not result else result['ok'], f"HTTP {result['observed']} esperado {result['expected']}" if result else 'Sin respuesta registrada')
for operation in ('registro', 'login'):
    for vu in CONCURRENCY:
        name = f'{operation}_{vu}'
        result = observed(name)
        mark(f'Carga {operation} · {vu} VU', None if result is None else result['requests'] == 100 and result['vus_used'] == vu,
             'Verifica ejecución del escenario' if result is None else f"{result['requests']} peticiones, {result['peak_in_flight']} en vuelo, {result['rate_429']} HTTP 429")
burst = observed('login_rafaga_100')
mark('Ráfaga coordinada de 100 autenticaciones', None if not burst else burst['requests'] == burst['peak_in_flight'] == 100,
     'Inicio con compuerta común de Node.js')
mark('p95 funcional inferior a 2.000 ms', None if not (reg and auth) else max(reg['p95_ms'], auth['p95_ms']) < 2000,
     'Registro y login válidos, temporización del cliente HTTP')
load_results = [observed(f'{operation}_{vu}') for operation in ('registro', 'login') for vu in CONCURRENCY] + [burst]
mark('p95 exitoso bajo carga inferior a 2.000 ms', None if not all(load_results) or any(r['success_p95_ms'] is None for r in load_results)
     else max(r['success_p95_ms'] for r in load_results) < 2000, 'Subconjunto exitoso de los nueve escenarios; no mide aceptación')
mark('Muestreo de CPU y RAM del laboratorio', len(resources) == 4 if resources else None,
     f'{sum(r["samples"] for r in resources.values())} observaciones de contenedor')
mark('Cero reinicios inesperados durante carga', restarts, 'Comparación de ID, contador y estado de cuatro servicios aislados')
mark('Instalación original operativa y sin recreaciones', original_same, 'IDs, digests, salud, inicio, reinicios y tres GET de solo lectura')
browser = load('browser-verification.json')
mark('Verificación en navegador del HTML y portada original', None if browser is None else all(p['status'] == 200 for p in browser['original_public_get']) and browser['mobile_report']['figures'] == 12,
     'Chromium en viewport móvil y consultas GET al puerto 3100')
if followup:
    labels = ('registro_100', 'login_100', 'login_rafaga_100')
    measured = [followup['scenarios'].get(label) for label in labels]
    mark('Repetición de tres escenarios de 100 VU con 320 PID', None if not all(r and r['complete'] for r in measured) else all(r['requests'] == 100 for r in measured),
         f'Corrida {FOLLOWUP}, comparación con la pasada de 128 PID')
    mark('Cero reinicios inesperados durante la repetición', followup['restarts_unchanged'], 'IDs y reinicios dentro de la segunda corrida')
    mark('p95 exitoso inferior a 2.000 ms en repetición a 100 VU', None if not all(r and r['complete'] and r['success_p95_ms'] is not None for r in measured) else max(r['success_p95_ms'] for r in measured) < 2000,
         'Serie de contraste con 320 PID')
for component, result in quality['components'].items():
    tests, coverage = result['tests'], result['coverage']
    mark(f'Suite principal · {component}', None if tests is None else tests['failed'] == 0 and tests['executed'] > 0,
         'Sin conteo' if tests is None else f"{tests['passed']} aprobadas, {tests['failed']} fallidas, {tests['skipped']} omitidas")
    mark(f'Cobertura de líneas ≥ 80 % · {component}', None if coverage is None else coverage['line_pct'] >= 80,
         'Sin cobertura' if coverage is None else f"{coverage['line_pct']} % · {result['tool']}")
next_result = quality['next_verification']
mark('Compilación de producción · Next.js', next_result.get('build'), 'npm run build')
mark('Comprobación TypeScript · Next.js', next_result.get('typecheck'), 'npm run typecheck')
e2e = next_result.get('e2e')
mark('Playwright completo de release · Next.js', None if not e2e or not (e2e['passed'] or e2e['failed']) else e2e['failed'] == 0,
     'El fixture registró un conflicto de puerto en el resumen final' if (e2e or {}).get('runner_error') == 'fixture_port_in_use' else 'Fixture local y Chromium')
landing = next_result.get('e2e_landing_retry') or next_result.get('e2e_landing')
mark('Playwright de portada · Next.js', None if not landing else landing['failed'] == 0 and landing['passed'] == 12,
     'Sin resultado' if not landing else f"{landing['passed']} aprobadas, {landing['failed']} fallidas, {landing['skipped']} omitidas, {landing.get('unfinished', 0)} sin resultado terminal")
smoke = next_result.get('e2e_smoke')
mark('Playwright acotado a validaciones de acceso', None if not smoke else smoke['planned'] == smoke['passed'] and smoke['exit_code'] == 0,
     'Sin resultado' if not smoke else f"{smoke['passed']}/{smoke['planned']} aprobadas en desktop y móvil")
for key, label in [('integration_activities','BFF de actividades'), ('integration_oidc','BFF OIDC'), ('integration_nexo','BFF Nexo')]:
    data = next_result.get(key)
    mark(f'Integración local · {label}', None if not data else data['failed'] == 0 and data['passed'] > 0,
         f"{data['passed']} aprobadas, {data['failed']} fallidas" if data else 'Sin resultado terminal')
mark('Ruff y Bandit · Flask', True if quality.get('ruff') is not None and quality.get('bandit') is not None else None, 'Resultados originales por regla en raw/')
mark('Avisos npm · Express y Next.js', True if len(quality.get('npm', {})) == 2 else None, 'Auditorías con lockfiles de la etiqueta')
mark('ESLint · Express y Next.js', None, 'Los package.json de la etiqueta carecen de ESLint y sus respectivas configuraciones')
mark('Integración Cassandra y ClickHouse · Express', None, 'Suite de Express con adaptadores simulados en esta corrida')
mark('Entrega SMTP y OIDC con proveedores externos', None, 'La ruta publicitada de registro local crea la cuenta directamente; red interna durante QA')

date = (datetime.fromisoformat(next(iter(starts.values()))['utc']).astimezone(BOGOTA).isoformat() if starts else '2026-12-03')
span_s = ((datetime.fromisoformat(list(ends.values())[-1]['utc']) - datetime.fromisoformat(next(iter(starts.values()))['utc'])).total_seconds()
          if starts and ends else None)
consolidated = dict(run=RUN, started_bogota=date, http_wall_seconds=span_s,
                    ref='v1.0.0', commit='dc396c5616e1a679605cc3c2b3e2147fdaa3794a',
                    worktree_branch='feature/automated-installer', worktree_head='3547125cd330aab719644703a8a32bd18d747be2',
                    jar_sha256=next(iter(read_lines('core-jar.sha256')), None), host=load('host.json'),
                    scenarios=scenarios, session_checks=session_checks, negative_cases=negatives, persistence=persistence,
                    container_resources=resources, quality=quality, matrix=matrix, browser=browser, followup=followup,
                    runtime_diagnostics={'core_cgroup': read_lines('core-cgroups.txt')}, original={'before': before, 'after': after},
                    lab={'before': lab_before, 'after': lab_after})
(REPORTS / 'resultados.json').write_text(json.dumps(consolidated, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
with (REPORTS / 'resultados.csv').open('w', newline='', encoding='utf-8-sig') as file:
    csv = writer(file)
    csv.writerow(['categoria', 'elemento', 'metrica', 'valor', 'unidad'])
    for category, data in [('HTTP', scenarios), ('HTTP_repeticion', followup['scenarios'] if followup else {}), ('recursos', resources), ('persistencia', persistence)]:
        for item, values in data.items():
            for metric, value in values.items():
                if value is None or isinstance(value, (int, float)):
                    unit = next((suffix for suffix in ('pct', 'ms', 'mib', 's', 'rps') if metric == suffix or metric.endswith('_' + suffix)), '')
                    csv.writerow([category, item, metric, value, {'pct': '%', 'mib': 'MiB', 'rps': 'solicitudes/s'}.get(unit, unit)])
            for code, count in values.get('status', {}).items():
                csv.writerow([category, item, f'HTTP {code}', count, 'solicitudes'])
    for component, item in quality['components'].items():
        for group in ('tests', 'coverage', 'maintainability'):
            for metric, value in (item[group] or {}).items():
                csv.writerow([group, component, metric, value, '%' if metric.endswith('_pct') else ''])
    for row in matrix:
        csv.writerow(['aceptacion', row['requirement'], 'estado', row['status'], ''])

manifest = []
for dir_name in ('raw', 'logs', 'coverage'):
    for path in sorted((ROOT / dir_name).iterdir()):
        if path.is_file():
            manifest.append(f'{sha256(path.read_bytes()).hexdigest()}  {path.relative_to(ROOT).as_posix()}')
(REPORTS / 'evidencia.sha256').write_text('\n'.join(manifest) + '\n', encoding='utf-8')
