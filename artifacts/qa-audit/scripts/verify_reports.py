from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import sys

import pymupdf
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'reports'
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)


class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('src', 'href') and value and not value.startswith(('https:', 'http:', '#')):
                assert (REPORTS / value).is_file(), value


def check_pdf(name):
    doc = pymupdf.open(REPORTS / f'{name}.pdf')
    assert doc.page_count >= 2
    rendered = []
    for number, page in enumerate(doc, start=1):
        text = page.get_text()
        assert 'SIARE ACADÉMICO' in text and len(text) > 180, (name, number, len(text))
        assert '\ufffd' not in text
        for block in page.get_text('blocks'):
            assert block[0] >= 12 and block[2] <= page.rect.width - 12, (name, number, block[:4])
        pix = page.get_pixmap(matrix=pymupdf.Matrix(1, 1), alpha=False)
        frame = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
        frame.thumbnail((400, 570))
        rendered.append(frame)
    columns = 2 if len(rendered) <= 2 else 3
    rows = (len(rendered) + columns - 1) // columns
    sheet = Image.new('RGB', (columns*422, rows*605), '#e6e8eb')
    draw = ImageDraw.Draw(sheet)
    for i, frame in enumerate(rendered):
        x, y = (i % columns)*422+11, (i // columns)*605+10
        sheet.paste(frame, (x, y))
        draw.text((x+5, y+frame.height+8), f'Página {i+1}', fill='#202124')
    sheet.save(OUT / f'{name}-contacto.png')
    return doc.page_count


links = Links()
links.feed((REPORTS / 'index.html').read_text(encoding='utf-8'))
charts = json.loads((REPORTS / 'graficas.json').read_text(encoding='utf-8'))
assert len(charts) == 12
for chart in charts:
    for extension in ('png', 'svg', 'pdf'):
        path = ROOT / 'charts' / f"{chart['key']}.{extension}"
        assert path.stat().st_size > 1024, path
    with Image.open(ROOT / 'charts' / f"{chart['key']}.png") as img:
        assert min(img.size) > 1000 and img.info['dpi'][0] > 230

for line in (REPORTS / 'evidencia.sha256').read_text(encoding='utf-8').splitlines():
    expected, filename = line.split('  ', 1)
    assert sha256((ROOT / filename).read_bytes()).hexdigest() == expected, filename

pattern = re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----|\$argon2id\$v=\d+\$|(?i:eyJ[A-Za-z0-9\-_]{15,}\.[A-Za-z0-9\-_]{15,}\.[A-Za-z0-9\-_]{15,})|@example\.test', re.M)
for folder in ('raw', 'logs', 'reports'):
    for path in (ROOT / folder).iterdir():
        if path.is_file() and path.suffix != '.pdf':
            assert not pattern.search(path.read_text(encoding='utf-8-sig')), path.name

print(json.dumps({'charts': len(charts), 'chart_files': 3*len(charts),
                  'technical_pages': check_pdf('informe-tecnico'),
                  'executive_pages': check_pdf('resumen-ejecutivo')}, ensure_ascii=False))
