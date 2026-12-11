from html import escape
from pathlib import Path
from textwrap import dedent
import json

from matplotlib import get_data_path
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'reports'
DATA = json.loads((REPORTS / 'resultados.json').read_text(encoding='utf-8'))
CHARTS = json.loads((REPORTS / 'graficas.json').read_text(encoding='utf-8'))
QUALITY = DATA['quality']
DATE = DATA['started_bogota'][:10]
INK = '#202124'
GRAY = '#555b63'
ORANGE = '#f58136'
PALE = '#f0f1f2'
R = DATA['scenarios']
REG, LOG = R.get('registro_funcional', {}), R.get('login_funcional', {})
LOAD = [(k, v) for k, v in R.items() if k == 'login_rafaga_100' or k.rsplit('_', 1)[-1] in ('10', '25', '50', '100')]
PERSIST = DATA['persistence'].get('functional', {})
FOLLOWUP = DATA.get('followup') or {}
MATRIX = DATA['matrix']
HOST = DATA['host'] or {}


def fmt(value, digits=0):
    if value is None:
        return '—'
    return f'{value:,.{digits}f}'.replace(',', ' ').replace('.', ',')


def ratio(row):
    return f"{row['successful']}/{row['requests']}" if row.get('requests') else '—'


def verdict(label):
    return next(row['status'] for row in MATRIX if row['requirement'] == label)


def time_label(key):
    return {'registro_funcional': 'Registro funcional', 'login_funcional': 'Login funcional', 'negativas': 'Negativas',
            'sesiones': 'Sesiones', 'login_rafaga_100': 'Login · ráfaga', 'registro_preparacion_rafaga': 'Preparación de ráfaga'}.get(key, key.replace('registro_', 'Registro · ').replace('login_', 'Login · '))


def introductory():
    if not (REG.get('complete') and LOG.get('complete')):
        return 'La serie funcional queda pendiente de cierre. Las secciones siguientes muestran únicamente observaciones registradas.'
    return (f'SIARE completó {ratio(REG)} registros y {ratio(LOG)} autenticaciones en las series funcionales. '
            f'El p95 fue de {fmt(REG.get("p95_ms"))} ms para registro y de {fmt(LOG.get("p95_ms"))} ms para login. '
            f'MySQL devolvió {fmt(PERSIST.get("row_count"))} filas funcionales.')


def concurrency_text():
    done = [row for _, row in LOAD if row['complete']]
    if not done:
        return 'La evidencia de concurrencia está pendiente.'
    refused = sum(row['rate_429'] for row in done)
    total = sum(row['requests'] for row in done)
    burst = R.get('login_rafaga_100', {})
    peak = f" En la ráfaga hubo {fmt(burst.get('peak_in_flight'))} peticiones simultáneas desde el cliente y {fmt(burst.get('rate_429'))} respuestas HTTP 429." if burst.get('complete') else ''
    return f'En {len(done)} escenarios de carga, {refused} de {total} solicitudes recibieron HTTP 429.{peak}'


def bottlenecks():
    return ('La etiqueta limita el cómputo Argon2id a dos operaciones simultáneas con admisión inmediata y registra intentos en MySQL con un contador global bloqueado por transacción. '
            'Son puntos de contención plausibles según el código. El HTTP 429 por sí solo no atribuye cada rechazo a un mecanismo. '
            'La JVM, el cliente y las suites compartieron los cuatro procesadores asignados a Docker. La campaña usa muestras cortas de 100 solicitudes por nivel y una ráfaga. '
            'La latencia mide el ciclo HTTP del cliente, incluida la lectura de respuesta. El throughput total incluye los rechazos. La capacidad aceptada se informa como solicitudes exitosas por segundo.')


def follow_rows():
    out = []
    for key in ('registro_100', 'login_100', 'login_rafaga_100'):
        for pids, result in [(128, R.get(key)), (320, FOLLOWUP.get('scenarios', {}).get(key))]:
            if result and result['complete']:
                out.append([time_label(key), pids, result['peak_in_flight'], ratio(result), result['rate_429'], result['timeouts'],
                            fmt(result['success_rps'], 1), fmt(result['success_p95_ms'], 1)])
    return out


def cgroup_note():
    msg = ('La primera pasada de Spring tuvo un límite de 128 PID. Alcanzó ese máximo y el kernel contó 97 rechazos de creación de tareas. '
           'La JVM registró «unable to create native thread» y el cgroup no registró OOM de memoria. El límite de procesos del laboratorio coincidió con la primera ráfaga y confunde la estimación a mayor concurrencia.')
    if FOLLOWUP.get('cgroup'):
        cg = FOLLOWUP['cgroup']
        peak = cg[cg.index('pids.peak') + 1] if 'pids.peak' in cg else 'no disponible'
        events = cg[cg.index('pids.events') + 1].split()[-1] if 'pids.events' in cg else 'no disponible'
        msg += f' En la repetición con 320 PID, el pico fue {peak} y el cgroup registró {events} rechazos de creación de tareas. Se mantuvieron los límites de CPU, RAM y autenticación.'
    return msg


def follow_summary():
    register = FOLLOWUP.get('scenarios', {}).get('registro_100', {})
    login = FOLLOWUP.get('scenarios', {}).get('login_100', {})
    burst = FOLLOWUP.get('scenarios', {}).get('login_rafaga_100', {})
    if not all(row.get('complete') for row in (register, login, burst)):
        return 'El contraste queda pendiente de cierre.'
    return (f'Con 320 PID, el registro a 100 VU aceptó {ratio(register)} solicitudes y el login aceptó {ratio(login)}. '
            f'La ráfaga aceptó {ratio(burst)}, devolvió {burst["rate_429"]} HTTP 429 y tuvo {burst["timeouts"]} timeouts. '
            f'El p95 de la ráfaga exitosa fue de {fmt(burst["success_p95_ms"])} ms.')


VERSIONS = [
    ('Frontend y BFF', 'Next.js 16.4.6 · React 19.3.1 · TypeScript 5.9.3 · Playwright 1.65.0'),
    ('API principal', 'Spring Boot 4.1.2 · Java 21 · H2 para parte de la suite · MySQL para identidad real'),
    ('Servicio de contenido', 'Flask 3.1.3 · gunicorn 26.2.0 · Python 3.12.16 · scikit-learn 1.9.1'),
    ('API de progreso', 'Express 5.3.0 · Node.js 24.22.2 · TypeScript 5.9.3'),
    ('Almacenes configurados', 'MySQL 8.4.13 · MongoDB 8.0.34 · Cassandra 4.1.12 · Redis 7.4.12 · ClickHouse 26.8.36.3'),
    ('Runtime', 'Docker Engine 29.8.0 · Docker Compose 5.5.1 · Docker Desktop Linux x86_64'),
]

FINDINGS = [
    ('Admisión de autenticación', 'El máximo de dos operaciones Argon2id y la cuota MySQL de 120 intentos por minuto protegen el servicio. El límite por cuenta es de cinco intentos en 15 minutos. La evidencia de carga registra la aceptación y los rechazos por separado.'),
    ('Complejidad', 'Lizard midió complejidad por rutina. El CSV conserva ruta, línea y valor CC. Se usa CC > 15 como umbral descriptivo de revisión.'),
    ('Duplicación', 'La métrica compara ventanas idénticas de ocho líneas significativas tras recortar espacios y excluir comentarios e imports simples. Una coincidencia puede ocurrir dentro del mismo archivo si las ventanas no se solapan. La métrica no detecta equivalencia semántica ni fragmentos renombrados.'),
    ('Ruff', f"{sum((QUALITY.get('ruff') or {}).values())} avisos de análisis estático. El detalle conserva regla, archivo y línea. Los avisos I001 y BLE001 corresponden a imports y captura de excepciones genéricas."),
    ('Bandit', f"{sum((QUALITY.get('bandit') or {}).values())} señales de severidad baja sobre subprocess, incluida la resolución de pdftoppm por PATH. La revisión de código observó argumentos estructurados y rutas de extracción protegidas por el sandbox probado. Se registran como señales automáticas."),
    ('Avisos npm', 'La consulta a npm con los lockfiles de Express y Next.js devolvió los conteos detallados en los resultados. La cobertura del catálogo se limita a esos árboles y a la fecha de consulta.'),
]

METHODOLOGY = [
    ('Alcance operativo', 'El frontend Next.js implementa el BFF de navegador y su flujo de cookies. Express implementa una API interna de progreso. La carga mide directamente Spring y deja fuera el coste del BFF. Las integraciones de frontend y el navegador usan los fixtures del repositorio cuando se completan.'),
    ('Aislamiento', 'Se congeló la etiqueta con git archive. MySQL, MongoDB, Redis y Spring ejecutaron en una red Docker interna, con volúmenes del laboratorio y sin puertos publicados. El JAR de la etiqueta se montó de solo lectura en una imagen de runtime existente. La prueba no recreó ningún servicio original.'),
    ('Identidad', 'POST /api/v1/auth/register crea una cuenta local con contraseña NFC de 15–1024 caracteres y listas de bloqueo. No exige confirmación por correo. La ruta de login permite desafíos MFA según cuenta o rol. Se midieron cuentas locales USER nuevas y el permiso administrativo se comprobó como negativa independiente.'),
    ('Cuentas y sesiones', 'Las contraseñas aleatorias existieron en memoria. Se comprobaron los JWT de acceso y refresh por presencia, el usuario y rol autenticados, la sesión asociada, el logout y la revocación. Los artefactos retienen códigos y validaciones booleanas.'),
    ('Muestreo', 'Cada nivel cerró una serie de 100 peticiones con VU escalonados cada 5 ms. La ráfaga liberó 100 VU con una sola compuerta. Se dejaron 61,5 s entre inicios de escenarios que consumen la cuota global. El máximo en vuelo se calcula por solapamiento de intervalos del cliente.'),
    ('Percentiles', 'Interpolación lineal de los tiempos de cada serie con índice (n − 1) × q. El tiempo de espera máximo por petición fue de 15 s. Los p95 de éxitos se calculan solo donde hay respuestas aceptadas, con tamaños de muestra reducidos cuando hubo rechazos.'),
    ('Recursos y límites', 'Docker CLI muestreó CPU y memoria por contenedor en la campaña completa, incluidas las pausas. Los escenarios cortos pueden coincidir con pocas muestras. Los picos son observados y la memoria se expresa en MiB. Cassandra, ClickHouse, Express y Flask quedaron fuera de esa topología de carga.'),
    ('Cobertura', 'JaCoCo y coverage.py contaron líneas y ramas sobre la aplicación instrumentada. V8 representa archivos de aplicación cargados durante las pruebas. En Express corresponde a la salida TypeScript compilada. Las cuatro tasas no se agregan entre sí.'),
]


def functional_rows():
    return [[name, ratio(row), fmt(row.get('mean_ms'), 1), fmt(row.get('min_ms'), 1), fmt(row.get('p50_ms'), 1), fmt(row.get('p90_ms'), 1),
             fmt(row.get('p95_ms'), 1), fmt(row.get('p99_ms'), 1), fmt(row.get('max_ms'), 1), fmt(row.get('rps'), 1)]
            for name, row in [('Registro', REG), ('Login', LOG)]]


def load_rows():
    return [[time_label(k), str(v['vus']), str(v['peak_in_flight']), ratio(v), fmt(v['rate_429']), fmt(v['http_5xx']),
             fmt(v['timeouts']), fmt(v['rps'], 1), fmt(v['success_rps'], 1), fmt(v['p95_ms'], 1), fmt(v['success_p95_ms'], 1)] for k, v in LOAD]


def quality_rows():
    out = []
    for name, row in QUALITY['components'].items():
        tests = row['tests'] or {}
        cov = row['coverage'] or {}
        maintain = row['maintainability']
        out.append([name, fmt(tests.get('executed')), fmt(tests.get('passed')), fmt(tests.get('failed')), fmt(tests.get('skipped')),
                    fmt(cov.get('line_pct'), 2), fmt(cov.get('branch_pct'), 2), fmt(maintain['max_cc']), fmt(maintain['cc_gt_15']), fmt(maintain['duplication_pct'], 2)])
    return out


def extras():
    result = QUALITY['next_verification']
    state = lambda v: 'PASS' if v is True else 'FAIL' if v is False else 'NO EVALUADO'
    rows = [['Compilación Next.js', state(result.get('build'))], ['TypeScript Next.js', state(result.get('typecheck'))],
            ['Compilación TypeScript Express', 'PASS' if QUALITY['components'].get('Express', {}).get('tests') else 'NO EVALUADO']]
    for label, key in [('BFF actividades', 'integration_activities'), ('BFF OIDC', 'integration_oidc'), ('BFF Nexo', 'integration_nexo'),
                       ('Playwright Release', 'e2e'), ('Playwright portada', 'e2e_landing'), ('Playwright portada · repetición', 'e2e_landing_retry'),
                       ('Playwright validaciones de acceso', 'e2e_smoke')]:
        item = result.get(key)
        status = 'NO EVALUADO'
        if item and item.get('runner_error') == 'fixture_port_in_use':
            status = 'NO EVALUADO · conflicto del puerto del fixture'
        elif item:
            status = f"{item['passed']} aprobadas, {item['failed']} fallidas, {item['skipped']} omitidas"
            if item.get('failure_causes'):
                status += ' · ' + ', '.join(f'{k} ({v})' for k, v in item['failure_causes'].items())
            if item.get('runner_error') == 'wall_timeout':
                status += f" · límite de tiempo, {item['unfinished']} sin resultado terminal"
        rows.append([label, status])
    return rows


FUNC_HEADERS = ['Operación', 'Éxitos / n', 'Media', 'Mín.', 'p50', 'p90', 'p95', 'p99', 'Máx.', 'Req/s']
LOAD_HEADERS = ['Escenario', 'VU', 'En vuelo', 'Éxitos / n', '429', '5xx', 'Timeout', 'Req/s', 'Éxitos/s', 'p95 ms', 'p95 éxito ms']
QUALITY_HEADERS = ['Componente', 'Ejecut.', 'Aprob.', 'Fallan', 'Omit.', 'Líneas %', 'Ramas %', 'CC máx.', 'CC > 15', 'Dup. %']
FOLLOW_HEADERS = ['Escenario', 'Tope PID', 'En vuelo', 'Éxitos / n', '429', 'Timeout', 'Éxitos/s', 'p95 éxito ms']


def html_table(title, key, headers, rows):
    cols = ''.join(f'<th scope="col">{escape(h)}</th>' for h in headers)
    body = ''.join('<tr><th scope="row">' + escape(str(row[0])) + '</th>' + ''.join(f'<td>{escape(str(cell))}</td>' for cell in row[1:]) + '</tr>' for row in rows)
    return f'<div class="table" tabindex="0" role="region" aria-labelledby="{key}"><table><caption id="{key}">{escape(title)}</caption><thead><tr>{cols}</tr></thead><tbody>{body}</tbody></table></div>'


def write_html():
    links = [('resumen', 'Resumen'), ('rendimiento', 'Rendimiento'), ('seguridad', 'Identidad y seguridad'), ('calidad', 'Calidad'),
             ('graficas', 'Gráficas'), ('aceptacion', 'Aceptación'), ('evidencia', 'Evidencia')]
    nav = ''.join(f'<a href="#{key}">{label}</a>' for key, label in links)
    para = lambda rows: ''.join(f'<p><strong>{escape(name)}</strong> {escape(value)}</p>' for name, value in rows)
    table = html_table
    matrix = [[row['requirement'], row['status'], row['evidence']] for row in MATRIX]
    charts = ''.join(f'''<figure><img loading="lazy" src="../charts/{r['key']}.svg" alt="{escape(r['title'])}">
       <figcaption><strong>{escape(r['title'])}</strong><p>{escape(r['note'])}.</p>
       <a href="../charts/{r['key']}.png">PNG</a> · <a href="../charts/{r['key']}.svg">SVG</a> · <a href="../charts/{r['key']}.pdf">PDF</a></figcaption></figure>''' for r in CHARTS)
    session_rows = [[s['method']+' '+s['path'], str(s['expected']), str(s['count']), 'PASS' if s['ok'] else 'FAIL'] for s in DATA['session_checks']]
    resource_rows = [[k, fmt(v['samples']), fmt(v['peak_cpu_pct'], 2), fmt(v['peak_memory_mib'], 2), fmt(v['limit_mib'])] for k, v in DATA['container_resources'].items()]
    css = dedent('''
      :root{font:16px/1.62 system-ui,sans-serif;color:#202124;background:#f0f1f2}
      *{box-sizing:border-box} body{margin:0} main,nav,header>div{max-width:1180px;margin:auto;padding:0 clamp(1rem,4vw,3rem)}
      header{background:#202124;color:#fff;padding:3rem 0 2.6rem;border-bottom:5px solid #f58136}
      h1{font-size:clamp(2rem,5vw,3.55rem);line-height:1.1;margin:.25rem 0 .65rem;max-width:18ch;letter-spacing:-.04em}
      h2{line-height:1.15;font-size:1.75rem;margin:0 0 1rem} p{max-width:82ch} .overline{color:#ffc393;font-weight:700}
      nav{display:flex;gap:1rem;flex-wrap:wrap;padding-top:1rem;padding-bottom:1rem} a{color:#642908;font-weight:650;text-underline-offset:.22em}
      header a{color:#ffc393} a:focus-visible,.table:focus-visible{outline:3px solid #642908;outline-offset:3px}
      section{background:#fff;margin:0 0 1.05rem;padding:clamp(1rem,3vw,2.4rem);border-radius:15px;border:1px solid #dde0e3}
      .table{overflow:auto;max-inline-size:100%;max-block-size:36rem;margin:1.2rem 0;container-type:inline-size}
      table{border-collapse:separate;border-spacing:0;inline-size:100%;font-size:.91rem;font-variant-numeric:tabular-nums}
      caption{text-align:start;font-weight:750;padding:.65rem 0} thead{position:sticky;inset-block-start:0;z-index:3;background:#202124;color:#fff}
      th,td{padding:.68rem .72rem;text-align:start;border-bottom:1px solid #e0e2e4;min-inline-size:5ch}
      tbody th{position:sticky;inset-inline-start:0;z-index:2;background:#f5f5f6;min-inline-size:10ch}
      tbody td{background:#fff} tbody tr:nth-child(even) td{background:#f9fafb} .figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,27rem),1fr));gap:1rem}
      figure{margin:0;border:1px solid #dfe2e5;padding:.8rem;border-radius:12px} img{width:100%;height:auto;display:block}
      figcaption{padding:.35rem .25rem} figcaption p{margin:.2rem 0}.downloads{display:flex;flex-wrap:wrap;gap:1rem}
      code{overflow-wrap:anywhere}.secondary{color:#555b63} .skip{position:absolute;inset-inline-start:-1000em}
      .skip:focus{position:static;background:white;padding:.7rem} @media print{ nav,.skip{display:none} section{break-inside:auto} figure{break-inside:avoid} }
    ''')
    doc = f'''<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Auditoría QA · SIARE Académico</title><style>{css}</style></head><body>
    <a class="skip" href="#resumen">Ir al contenido</a><header><div><p class="overline">SIARE ACADÉMICO · QA Y RENDIMIENTO</p><h1>Auditoría técnica v1.0.0</h1><p>{DATE} · Bogotá · Corrida {DATA['run']}</p></div></header>
    <nav aria-label="Secciones del informe">{nav}</nav><main>
    <section id="resumen"><h2>Resumen</h2><p>{escape(introductory())}</p><p>{escape(concurrency_text())}</p>
    <p>Referencia <code>{DATA['commit']}</code>. La disponibilidad de la instalación original se verificó mediante consultas de lectura.</p>
    <div class="downloads"><a href="informe-tecnico.pdf">Informe técnico PDF</a><a href="resumen-ejecutivo.pdf">Resumen ejecutivo PDF</a><a href="resultados.csv">CSV</a><a href="resultados.json">JSON</a></div></section>
    <section id="rendimiento"><h2>Rendimiento</h2>{table('Serie funcional · latencia en ms', 'func', FUNC_HEADERS, functional_rows())}
    {table('Escenarios de carga y ráfaga', 'load', LOAD_HEADERS, load_rows())}
    {table('Contraste de alta concurrencia por límite de procesos', 'pids', FOLLOW_HEADERS, follow_rows())}
    {table('Muestreo Docker', 'cpu', ['Contenedor', 'Muestras', 'Pico CPU %', 'Pico RAM MiB', 'Límite MiB'], resource_rows)}
    <p>{escape(follow_summary())}</p><p>{escape(cgroup_note())}</p><p>{escape(bottlenecks())}</p></section>
    <section id="seguridad"><h2>Identidad y seguridad</h2>{table('Sesión y revocación', 'session', ['Ruta', 'HTTP esperado', 'N', 'Estado'], session_rows)}
    {table('Pruebas negativas independientes', 'negative', ['Caso', 'Ruta', 'Esperado', 'Observado', 'Estado'], [[r['case'],r['method']+' '+r['path'],r['expected'],r['observed'],'PASS' if r['ok'] else 'FAIL'] for r in DATA['negative_cases']])}
    {para(FINDINGS[0:1]+FINDINGS[4:])}</section>
    <section id="calidad"><h2>Calidad de código</h2>{table('Suites principales y cobertura', 'quality', QUALITY_HEADERS, quality_rows())}
    {table('Compilación e integraciones adicionales', 'extra', ['Prueba', 'Evidencia'], extras())}{para(FINDINGS[1:4])}</section>
    <section id="graficas"><h2>Gráficas</h2><div class="figures">{charts}</div></section>
    <section id="aceptacion"><h2>Matriz de aceptación</h2>{table('Requisitos y resultados', 'matrix', ['Requisito', 'Estado', 'Evidencia'], matrix)}</section>
    <section id="evidencia"><h2>Entorno, método y evidencia</h2><p>AMD Ryzen 5 2600X · {fmt(HOST.get('host_threads'))} hilos · {fmt((HOST.get('host_ram_bytes') or 0)/2**30,1)} GiB de RAM física · Docker 4 vCPU y 5,79 GiB.</p>
    <p>Espacio inicial observado de 14,36 GiB en C:, 88,17 GiB en D: y 886 GiB en el sistema de archivos reportado dentro del motor.</p>
    {table('Componentes y versiones', 'versions', ['Componente','Versión'], VERSIONS)}{para(METHODOLOGY)}
    <p>Duración de la campaña HTTP de {fmt(DATA['http_wall_seconds'],1)} s, incluidas las pausas. Las ejecuciones se pueden reproducir con los comandos y rutas del README.</p>
    <div class="downloads"><a href="../README.md">Reproducción</a><a href="evidencia.sha256">Sumas SHA-256</a><a href="../raw/quality.json">Calidad original</a><a href="../raw/http-{DATA['run']}.ndjson">Tráfico HTTP</a><a href="../raw/docker-stats-{DATA['run']}.ndjson">Muestreo Docker</a></div>
    <p class="secondary"><a href="https://docs.docker.com/reference/cli/docker/container/stats/">Docker stats</a> · <a href="https://docs.npmjs.com/cli/commands/npm-audit/">npm audit</a></p></section>
    </main></body></html>'''
    (REPORTS / 'index.html').write_text(doc, encoding='utf-8')


font_path = Path(get_data_path()) / 'fonts' / 'ttf'
pdfmetrics.registerFont(TTFont('AuditSans', str(font_path / 'DejaVuSans.ttf')))
pdfmetrics.registerFont(TTFont('AuditSans-Bold', str(font_path / 'DejaVuSans-Bold.ttf')))
STYLES = {
    'overline': ParagraphStyle('overline', fontName='AuditSans-Bold', textColor=colors.HexColor('#70400d'), fontSize=9, leading=12, spaceAfter=9),
    'title': ParagraphStyle('title', fontName='AuditSans-Bold', textColor=colors.HexColor(INK), fontSize=25, leading=29, spaceAfter=12),
    'subtitle': ParagraphStyle('subtitle', fontName='AuditSans', textColor=colors.HexColor(GRAY), fontSize=9, leading=14, spaceAfter=10),
    'h2': ParagraphStyle('h2', fontName='AuditSans-Bold', textColor=colors.HexColor(INK), fontSize=15, leading=20, spaceBefore=8, spaceAfter=7, keepWithNext=True),
    'h3': ParagraphStyle('h3', fontName='AuditSans-Bold', textColor=colors.HexColor(INK), fontSize=10, leading=14, spaceBefore=5, spaceAfter=4, keepWithNext=True),
    'body': ParagraphStyle('body', fontName='AuditSans', textColor=colors.HexColor(INK), fontSize=8.6, leading=12.6, spaceAfter=7),
    'cell': ParagraphStyle('cell', fontName='AuditSans', textColor=colors.HexColor(INK), fontSize=7, leading=9.1, alignment=TA_LEFT, splitLongWords=True),
    'th': ParagraphStyle('th', fontName='AuditSans-Bold', textColor=colors.white, fontSize=7, leading=8.8, alignment=TA_LEFT),
}


def p(value, style='body'):
    return Paragraph(escape(str(value)), STYLES[style])


def pdf_table(headers, rows, widths):
    content = [[p(h, 'th') for h in headers]] + [[p(x, 'cell') for x in row] for row in rows]
    view = Table(content, colWidths=[v*mm for v in widths], repeatRows=1, hAlign='LEFT')
    view.setStyle(TableStyle([('BACKGROUND', (0,0), (-1,0), colors.HexColor(INK)), ('VALIGN', (0,0), (-1,-1), 'TOP'),
                              ('BOTTOMPADDING', (0,0), (-1,-1), 5), ('TOPPADDING', (0,0), (-1,-1), 5),
                              ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor(PALE)]),
                              ('LINEBELOW', (0,0), (-1,0), 2, colors.HexColor(ORANGE))]))
    return view


def cover(story, title, subtitle):
    story.extend([p('SIARE ACADÉMICO  /  AUDITORÍA QA', 'overline'), p(title, 'title'), p(subtitle, 'subtitle')])


def pair(story, heading, value):
    story.extend([p(heading, 'h3'), p(value)])


def write_pdf(path, story, label):
    def footer(canvas, doc):
        canvas.setFillColor(colors.HexColor(ORANGE))
        canvas.rect(16*mm, A4[1]-11*mm, 18*mm, 1.5*mm, stroke=0, fill=1)
        canvas.setFont('AuditSans', 8)
        canvas.setFillColor(colors.HexColor(GRAY))
        canvas.drawString(16*mm, 11*mm, f'SIARE ACADÉMICO  /  {label}  /  {DATE}')
        canvas.drawRightString(A4[0]-16*mm,11*mm,f'{doc.page}')
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=16*mm, rightMargin=16*mm, topMargin=17*mm,
                            bottomMargin=17*mm, title=f'SIARE Académico · {label}', author='Auditoría QA')
    doc.build(story, onFirstPage=footer, onLaterPages=footer)


def picture(key, width=172):
    matches = [row for row in CHARTS if row['key'] == key]
    if not matches:
        return []
    img = Image(str(ROOT / 'charts' / f'{key}.png'), hAlign='LEFT')
    img.drawHeight = width*mm*(img.imageHeight/img.imageWidth)
    img.drawWidth = width*mm
    return [KeepTogether([img, p(matches[0]['note'], 'subtitle')])]


def write_reports():
    story = []
    cover(story, 'Auditoría técnica de SIARE Académico', f'Versión {DATA["ref"]} · {DATE}, Bogotá · Corrida {DATA["run"]}')
    story += [p(introductory()), p(concurrency_text()), p('Alcance y procedencia', 'h2'),
              p(f'Commit evaluado {DATA["commit"]}. El checkout existente estaba en {DATA["worktree_branch"]} ({DATA["worktree_head"][:12]}).'),
              p(f'SHA-256 del JAR evaluado {DATA["jar_sha256"]}.'),
              p(f'AMD Ryzen 5 2600X, {fmt(HOST.get("host_threads"))} hilos, {fmt((HOST.get("host_ram_bytes") or 0)/2**30,1)} GiB físicos. Docker contó con cuatro vCPU y 5,79 GiB de RAM.'),
              p('Espacio previo de 14,36 GiB en C:, 88,17 GiB en D: y 886 GiB informados por el sistema de archivos Docker.'),
              pdf_table(['Componente','Versión'], VERSIONS, [50,125]), Spacer(1, 8),
              p(f'Campaña HTTP de {fmt(DATA["http_wall_seconds"],1)} s incluidas las pausas. El inventario exacto de imágenes, IDs y reinicios se conserva en raw/.')]
    story.append(PageBreak())
    story += [p('Rendimiento funcional y carga', 'h2'),
              pdf_table(FUNC_HEADERS, functional_rows(), [24, 20, 16, 16, 16, 16, 16, 16, 16, 18]),
              Spacer(1, 7), p('Latencias en ms. Req/s se calcula desde el primer envío hasta el fin de la última respuesta.'),
              pdf_table(LOAD_HEADERS, load_rows(), [32, 9, 15, 16, 10, 9, 14, 15, 16, 16, 20]), Spacer(1, 7),
              p(concurrency_text()), p(bottlenecks())]
    story += picture('06-errores', 166)
    story.append(PageBreak())
    story += [p('Contraste de alta concurrencia', 'h2'), p(cgroup_note()), p(follow_summary()),
              pdf_table(FOLLOW_HEADERS, follow_rows(), [34,20,20,22,16,17,20,26]), Spacer(1, 7),
              p('La primera campaña permanece en sus gráficas. El JSON y CSV incluyen ambas corridas, con petición a petición y recursos en raw/. El recuento de CPU y memoria de la repetición se puede cotejar con el archivo de muestreo propio.')]
    story.append(PageBreak())
    story += [p('Identidad y persistencia', 'h2'),
              pdf_table(['Comprobación', 'HTTP', 'Casos', 'Estado'], [[x['method']+' '+x['path'],x['expected'],x['count'],'PASS' if x['ok'] else 'FAIL'] for x in DATA['session_checks']], [104,22,21,28]),
              Spacer(1, 7), pdf_table(['Caso negativo','Ruta','HTTP esperado','HTTP observado','Estado'],
              [[x['case'],x['method']+' '+x['path'],x['expected'],x['observed'],'PASS' if x['ok'] else 'FAIL'] for x in DATA['negative_cases']], [20,70,30,30,25]),
              Spacer(1, 7), pdf_table(['Cohorte', 'Filas', 'Correos únicos', 'IDs únicos', 'Argon2id', 'Hashes únicos'],
              [[k]+[fmt(v.get(field)) for field in ('row_count','distinct_email','distinct_id','argon2id','distinct_hash')] for k,v in DATA['persistence'].items()], [43,22,28,22,25,35])]
    for title, value in METHODOLOGY[2:4]:
        pair(story, title, value)
    story.append(PageBreak())
    story += [p('Calidad y mantenibilidad', 'h2'), pdf_table(QUALITY_HEADERS, quality_rows(), [29,14,14,14,14,18,18,18,18,18]),
              Spacer(1, 8), pdf_table(['Comprobación complementaria','Resultado'], extras(), [65,110]), Spacer(1, 8)]
    for title, value in FINDINGS[1:]:
        pair(story, title, value)
    story.append(PageBreak())
    story += [p('Recursos y metodología', 'h2'), pdf_table(['Contenedor','Muestras','Pico CPU %','Pico RAM MiB','Límite RAM MiB'],
              [[k,fmt(v['samples']),fmt(v['peak_cpu_pct'],2),fmt(v['peak_memory_mib'],2),fmt(v['limit_mib'])] for k,v in DATA['container_resources'].items()], [45,23,30,35,42]), Spacer(1, 6)]
    for title, value in METHODOLOGY[:2] + METHODOLOGY[4:]:
        pair(story, title, value)
    story += [p('Referencias metodológicas', 'h3'), p('Docker CLI, referencia de container stats. npm CLI, referencia de audit. Las referencias navegables están en el informe HTML.')]
    story.append(PageBreak())
    story.append(p('Muestreo de contenedores', 'h2'))
    story += picture('08-cpu', 168) + picture('09-ram', 168)
    story.append(PageBreak())
    story += [p('Matriz de aceptación', 'h2'), pdf_table(['Requisito','Estado','Evidencia'], [[x['requirement'],x['status'],x['evidence']] for x in MATRIX], [71,26,78])]
    story += [Spacer(1, 8), p('Evidencias vinculadas', 'h3'), p('El HTML enlaza las 12 gráficas, los resultados tabulares y las sumas de integridad. Cada gráfica también se entrega en PNG, SVG y PDF.')]
    write_pdf(REPORTS / 'informe-tecnico.pdf', story, 'Informe técnico')

    summary = []
    cover(summary, 'Resultados para sustentación', f'SIARE Académico {DATA["ref"]} · {DATE}, Bogotá · {DATA["commit"][:12]}')
    summary += [p(introductory()), p(concurrency_text()), p('Criterios funcionales', 'h2')]
    keep = [x for x in MATRIX if x['requirement'] in ['100 registros válidos exitosos','100 autenticaciones válidas exitosas','Cero HTTP 5xx funcionales',
             'Cero duplicados de correo e ID en las cuentas sintéticas','Persistencia en MySQL','Cero reinicios inesperados durante carga',
             'p95 funcional inferior a 2.000 ms','p95 exitoso bajo carga inferior a 2.000 ms','Instalación original operativa y sin recreaciones']]
    summary += [pdf_table(['Criterio','Estado'], [[x['requirement'],x['status']] for x in keep], [127,48]), Spacer(1, 7)]
    summary += picture('05-throughput', 170)
    summary += [p('Lectura para la sustentación', 'h3'), p('El p95 funcional describe respuestas de la serie válida en un entorno aislado. Para describir concurrencia en la sustentación, acompañar el p95 de respuestas exitosas con la proporción de HTTP 429 y las solicitudes exitosas por segundo.')]
    summary.append(PageBreak())
    summary += [p('Calidad y alcance', 'h2'), pdf_table(QUALITY_HEADERS, quality_rows(), [29,14,14,14,14,18,18,18,18,18]), Spacer(1, 7)]
    summary += picture('10-cobertura', 170)
    summary += [p('Alcance de las cifras', 'h3'), p('La prueba HTTP llega a Spring directamente. Express y Flask tienen evidencia de suites y cobertura. Las integraciones de red externa y la topología completa de nueve servicios no forman parte de la carga aislada.'),
                p(follow_summary()), p(cgroup_note()),
                p('Artefactos', 'h3'), p('El informe técnico contiene respuestas HTTP, verificación de sesiones, metodología, recursos, límites del análisis y matriz completa. El HTML permite consultar las gráficas y los archivos CSV y JSON.')]
    write_pdf(REPORTS / 'resumen-ejecutivo.pdf', summary, 'Resumen ejecutivo')


write_html()
write_reports()
