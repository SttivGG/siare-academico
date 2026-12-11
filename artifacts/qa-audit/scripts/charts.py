from datetime import datetime
from pathlib import Path
import json
import sys

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

# Reutiliza la lectura y conversión del muestreo Docker con el mismo ID de corrida.
ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / 'reports/resultados.json').read_text(encoding='utf-8'))
DATE = DATA['started_bogota'][:10]
START = datetime.fromisoformat(DATA['started_bogota']) if 'T' in DATA['started_bogota'] else None
CHARTS = ROOT / 'charts'
BRAND, INK, CANVAS = '#f58136', '#202124', '#f0f1f2'
GREEN, RED, BLUE = '#28513b', '#902d39', '#34465c'
COLORS = [GREEN, RED, BLUE, BRAND, '#70400d', '#72757a']
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'axes.labelcolor': INK,
                     'text.color': INK, 'axes.edgecolor': '#b4b7bb', 'axes.spines.top': False,
                     'axes.spines.right': False, 'svg.fonttype': 'none', 'pdf.fonttype': 42})
GUIDE = []


def init(title, subtitle, ylabel, length=10.8):
    fig, ax = plt.subplots(figsize=(length, 5.2), facecolor=CANVAS, layout='constrained')
    fig.suptitle(title, x=.065, ha='left', fontsize=19, fontweight='bold', color=INK)
    ax.set_title(subtitle, loc='left', fontsize=10, color='#555b63', pad=12)
    ax.set_facecolor('#ffffff')
    ax.set_ylabel(ylabel)
    ax.grid(axis='y', color='#e5e7e9', linewidth=.8)
    ax.set_axisbelow(True)
    return fig, ax


def finish(fig, key, title, note):
    for fmt in ('png', 'svg', 'pdf'):
        fig.savefig(CHARTS / f'{key}.{fmt}', dpi=240, bbox_inches='tight', pad_inches=.16)
    plt.close(fig)
    GUIDE.append({'key': key, 'title': title, 'note': note})


def caption(detail):
    return f'SIARE Académico  •  {DATE} (Bogotá)  •  {detail}'


def bars(ax, rects, fmt='%.0f', fontsize=9):
    ax.bar_label(rects, fmt=fmt, padding=3, fontsize=fontsize)


def functional(name, key, title):
    data = DATA['scenarios'].get(name)
    if not data or not data['complete']:
        return
    note = f"{data['requests']} solicitudes válidas en serie"
    fig, ax = init(title, caption(note), 'Solicitudes', 7.6)
    bars(ax, ax.bar(['Exitosas', 'Fallidas'], [data['successful'], data['failed']], color=[GREEN, RED], width=.43))
    ax.set_ylim(0, max(data['requests'] * 1.18, 1))
    finish(fig, key, title, note)


functional('registro_funcional', '01-registro', 'Resultado del registro funcional')
functional('login_funcional', '02-login', 'Resultado de la autenticación funcional')
load = [(name, DATA['scenarios'][name]) for name in ['registro_10', 'registro_25', 'registro_50', 'registro_100',
        'login_10', 'login_25', 'login_50', 'login_100', 'login_rafaga_100']
        if DATA['scenarios'].get(name, {}).get('complete')]
labels = [name.replace('registro_', 'Reg. ').replace('login_', 'Login ').replace('rafaga_100', 'ráfaga') for name, _ in load]


def group(key, title, details, unit, metrics, colors, fmt):
    if not load:
        return
    x = np.arange(len(load))
    fig, ax = init(title, caption(f'Corrida principal con 128 PID · {details}'), unit, 13.3)
    width = .72 / len(metrics)
    for i, (field, name) in enumerate(metrics):
        values = [row[field] for _, row in load]
        valid = [index for index, value in enumerate(values) if value is not None]
        coords = x[valid] + width * (i - (len(metrics)-1)/2)
        bars(ax, ax.bar(coords, [values[index] for index in valid], width, color=colors[i], label=name), fmt, 7 if len(metrics) > 1 else 9)
    ax.set_xticks(x, labels)
    ax.margins(y=.18)
    ax.legend(loc='upper left', frameon=False, ncol=len(metrics))
    finish(fig, key, title, details)


group('03-latencia', 'Latencia promedio por escenario', 'Todas las respuestas, incluidos rechazos', 'Milisegundos (ms)',
      [('mean_ms', 'Media')], [BLUE], '%.0f')
group('04-percentiles', 'Percentiles de latencia', 'Todas las respuestas, incluidos rechazos', 'Milisegundos (ms)',
      [('p50_ms', 'p50'), ('p95_ms', 'p95'), ('p99_ms', 'p99')], [BLUE, BRAND, RED], '%.0f')
group('05-throughput', 'Solicitudes procesadas por segundo', 'Volumen total y volumen aceptado', 'Solicitudes/s',
      [('rps', 'Todas'), ('success_rps', 'Exitosas')], [BLUE, GREEN], '%.1f')
group('06-errores', 'Tasa de error por escenario', 'Solicitudes válidas sin el resultado esperado', 'Solicitudes fallidas (%)',
      [('error_pct', 'Error observado')], [RED], '%.1f')

if load:
    title = 'Distribución de los códigos HTTP'
    note = 'Solo escenarios válidos de carga; las pruebas negativas se informan por separado'
    fig, ax = init(title, caption(note), 'Solicitudes', 13.3)
    codes = sorted({str(code) for _, row in load for code in row['status']})
    series = [(f'HTTP {code}', [row['status'].get(code, 0) for _, row in load]) for code in codes]
    if any(row['timeouts'] or row['transport'] for _, row in load):
        series.append(('Sin HTTP', [row['requests'] - sum(row['status'].values()) for _, row in load]))
    bottom = np.zeros(len(load))
    for i, (label, values) in enumerate(series):
        color = GREEN if label.endswith(('200', '201')) else RED if label.endswith('429') else COLORS[(i+2) % len(COLORS)]
        height = ax.bar(labels, values, bottom=bottom, color=color, label=label, width=.65)
        ax.bar_label(height, labels=[str(v) if v else '' for v in values], label_type='center', color='#ffffff', fontsize=9)
        bottom += values
    ax.set_ylim(0, max(bottom) * 1.2)
    ax.legend(loc='upper left', frameon=False, ncol=min(len(series), 6))
    finish(fig, '07-codigos', title, note)


def mem(value):
    head = value.split('/', 1)[0].strip()
    for suffix, factor in [('GiB', 1024), ('MiB', 1), ('KiB', 1/1024), ('B', 1/1024**2)]:
        if head.endswith(suffix):
            return float(head[:-len(suffix)]) * factor
    return None


stat_path = ROOT / 'raw' / f"docker-stats-{DATA['run']}.ndjson"
if START and stat_path.is_file():
    series = {}
    for line in stat_path.read_text(encoding='utf-8-sig').splitlines():
        sample = json.loads(line)
        mins = (datetime.fromisoformat(sample['end_utc']) - START).total_seconds() / 60
        for obs in sample['samples']:
            name = obs['Name'].removeprefix('siare-qa-v100-20261203-').removesuffix('-1')
            if name in DATA['container_resources']:
                series.setdefault(name, []).append((mins, float(obs['CPUPerc'].rstrip('%')), mem(obs['MemUsage'])))
    panels = [('08-cpu', 'CPU por contenedor', 'CPU de Docker (%)', 1, 'cpu_pct'),
              ('09-ram', 'Memoria por contenedor', 'Memoria de Docker (MiB)', 2, 'memory_mib')]
    for key, title, unit, index, field in panels:
        if not series:
            continue
        note = 'Muestreo periódico durante la campaña, incluidas las pausas del limitador'
        fig, ax = init(title, caption(note), unit, 12.4)
        for i, (name, rows) in enumerate(sorted(series.items())):
            peak = DATA['container_resources'][name][f'peak_{field}']
            ax.plot([r[0] for r in rows], [r[index] for r in rows], color=COLORS[i], linewidth=1.55,
                    label=f'{name} · máx. {peak:.1f}')
        ax.set_xlabel('Minutos desde el primer escenario')
        ax.legend(loc='upper left', frameon=True, ncol=2)
        ax.set_ylim(bottom=0)
        finish(fig, key, title, note)


quality = DATA['quality']['components']
if any(v['coverage'] for v in quality.values()):
    title = 'Cobertura de código por componente'
    note = 'Spring: JaCoCo · Flask: coverage.py · Node: V8 sobre archivos cargados'
    fig, ax = init(title, caption(note), 'Cobertura (%)')
    x = np.arange(len(quality))
    for i, (metric, label, color) in enumerate([('line_pct', 'Líneas', BLUE), ('branch_pct', 'Ramas', BRAND)]):
        values = [(v['coverage'] or {}).get(metric) for v in quality.values()]
        valid = [j for j, val in enumerate(values) if val is not None]
        bars(ax, ax.bar(x[valid] + .30*(i-.5), [values[j] for j in valid], .30, color=color, label=label), '%.1f')
    ax.axhline(80, linewidth=1.4, linestyle='--', color=RED, label='Objetivo orientativo de líneas')
    ax.set_ylim(0, 115)
    ax.set_xticks(x, list(quality))
    ax.legend(loc='upper left', frameon=False, ncol=3)
    finish(fig, '10-cobertura', title, note)

if any(v['tests'] for v in quality.values()):
    title = 'Resultados de las suites principales'
    note = 'Las suites de integración adicionales y Playwright tienen su propio registro'
    fig, ax = init(title, caption(note), 'Casos reportados')
    x = np.arange(len(quality))
    for i, (metric, label, color) in enumerate([('passed', 'Aprobadas', GREEN), ('failed', 'Fallidas', RED), ('skipped', 'Omitidas', BRAND)]):
        values = [(v['tests'] or {}).get(metric) for v in quality.values()]
        valid = [j for j, val in enumerate(values) if val is not None]
        bars(ax, ax.bar(x[valid] + .24*(i-1), [values[j] for j in valid], .24, color=color, label=label))
    ax.set_xticks(x, list(quality))
    ax.margins(y=.18)
    ax.legend(loc='upper left', frameon=False, ncol=3)
    finish(fig, '11-pruebas', title, note)

if DATA['quality'].get('bandit') is not None or DATA['quality'].get('npm'):
    title = 'Señales de seguridad por severidad'
    note = 'Señales de Bandit y avisos de dependencias npm; cada fuente conserva su criterio'
    fig, ax = init(title, caption(note), 'Observaciones')
    levels = ['info', 'low', 'moderate', 'high', 'critical']
    names = ['Info', 'Baja', 'Media', 'Alta', 'Crítica']
    x = np.arange(len(levels))
    sources = []
    if DATA['quality'].get('bandit') is not None:
        b = DATA['quality']['bandit']
        sources.append(('Bandit · Flask', [None, b.get('LOW', 0), b.get('MEDIUM', 0), b.get('HIGH', 0), None], BRAND))
    for i, (name, findings) in enumerate(DATA['quality']['npm'].items()):
        sources.append((f'npm · {name}', [findings.get(level) for level in levels], [BLUE, GREEN][i]))
    for i, (label, values, color) in enumerate(sources):
        valid = [j for j, v in enumerate(values) if v is not None]
        bars(ax, ax.bar(x[valid] + .23*(i-1), [values[j] for j in valid], .23, label=label, color=color))
    ax.set_xticks(x, names)
    ax.margins(y=.24)
    ax.legend(loc='upper right', frameon=False)
    finish(fig, '12-severidad', title, note)

(ROOT / 'reports/graficas.json').write_text(json.dumps(GUIDE, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
