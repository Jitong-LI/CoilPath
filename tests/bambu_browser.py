"""Check the offline Bambu UI in Chrome and independently inspect each Blob.

python3 tests/bambu_browser.py [--chrome /path/to/chrome] [--audit /path/to/audit]
The optional audit root must contain source/Vase.{gcode,flow.csv} and the
Node outputs H2S/CoilPath-H2S-Vase.gcode{,.3mf}. No printer is contacted.
"""
import argparse
import base64
import hashlib
import html
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

from viewer_test import chrome_path

ROOT = Path(__file__).resolve().parents[1]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def inspect(pair, audit):
    printer, material = pair['model'], pair['material']
    name = printer + ' / ' + material
    width, layers = ('0.6', 275) if audit else ('0.4', 51)
    raw = base64.b64decode(pair['gcode'], validate=True)
    archive = base64.b64decode(pair['gcode.3mf'], validate=True)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        require(z.testzip() is None and len(z.namelist()) == len(set(z.namelist())), name + ' ZIP integrity')
        require(z.read('Metadata/plate_1.gcode') == raw, name + ' embedded and raw G-code differ')
        checksum = z.read('Metadata/plate_1.gcode.md5').decode()
        require(hashlib.md5(raw).hexdigest() == checksum, name + ' Bambu checksum')
        settings = json.loads(z.read('Metadata/project_settings.config'))
        plate = json.loads(z.read('Metadata/plate_1.json'))
        require(settings['printer_model'] == 'Bambu Lab ' + printer, name + ' printer')
        require(settings['filament_settings_id'] == ['Bambu ' + material + ' @BBL ' + printer], name + ' material')
        require(settings['nozzle_diameter'] == ['0.4'] and plate['nozzle_diameter'] == .4, name + ' nozzle')
        require(settings['curr_bed_type'] == 'Textured PEI Plate' and plate['bed_type'] == 'textured_plate', name + ' bed')
        require(settings['line_width'] == width and settings['layer_height'] == '0.2', name + ' dimensions')
        x0, y0, x1, y1 = plate['bbox_all']
        bed = (340, 320) if printer == 'H2S' else (256, 256)
        require(abs(x0+x1-bed[0]) < 1e-6 and abs(y0+y1-bed[1]) < 1e-6, name + ' centering')
    code = raw.decode()
    require(code.count('; COILPATH_BEGIN') == code.count('; COILPATH_END') == 1, name + ' body markers')
    body = code.split('; COILPATH_BEGIN')[1].split('; COILPATH_END')[0]
    require(body.startswith('\nG90\nG21\nM83\n') and ' E' in body, name + ' motion modes')
    require(body.count('; CP_LAYER ') == layers and f'; total layer number: {layers}\n' in code, name + ' layers')
    require(not re.search(r'@@|NaN|Infinity', code), name + ' unresolved values')
    if audit:
        for ext, data in [('gcode', raw), ('gcode.3mf', archive)]:
            reference = (audit / 'H2S' / ('CoilPath-H2S-Vase.' + ext)).read_bytes()
            require(data == reference, 'Chrome differs from Node for ' + ext)
            print(f'  {ext} matches Node byte for byte ({len(data):,} bytes)')


def run(chrome, width, audit=None):
    vase = None
    if audit:
        source = audit / 'source'
        vase = {key: (source / file).read_text(encoding='utf-8-sig')
                for key, file in [('motion', 'Vase.gcode'), ('flow', 'Vase.flow.csv')]}
    page = (ROOT / 'Preview.html').read_text(encoding='utf-8')
    for name in ('bambu-templates', 'bambu-package', 'bambu', 'bambu-ui'):
        require((ROOT / 'src' / (name + '.js')).read_text(encoding='utf-8') in page,
                'Rebuild Preview.html with tools/build_viewer.py before testing ' + name)
    test = Path(__file__).with_suffix('.js').read_text(encoding='utf-8')
    test = test.replace('__WIDTH__', str(width)).replace('__VASE__', json.dumps(vase).replace('<', r'\u003c'))
    # Chrome clamps small top-level windows. An iframe provides a real phone width.
    end = '</script></html>'
    require(page.count(end) == 1, 'Missing viewer script boundary')
    frame = page.replace(end, '\n' + test + '\n' + end)
    host = ('<!doctype html><meta charset="utf-8"><body><h1>WAIT</h1>'
            '<script type="application/json"></script>'
            f'<iframe width="{width}" height="920" srcdoc="{html.escape(frame, quote=True)}"></iframe>')
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        path = temp / 'check.html'
        path.write_text(host, encoding='utf-8')
        command = [chrome, '--headless', '--disable-background-networking', '--no-first-run',
                   '--disable-extensions', '--window-size=1360,980', '--user-data-dir=' + str(temp / 'profile'),
                   '--virtual-time-budget=15000', '--dump-dom', path.as_uri()]
        result = subprocess.run(command, capture_output=True, timeout=150, check=True)
    title = re.search(rb'<h1>([^<]*)</h1>', result.stdout)
    status = html.unescape(title[1].decode()) if title else 'Chrome returned no status'
    require(status.startswith('PASS '), f'{width}px {status}')
    payload = re.search(rb'<script type="application/json">([^<]+)</script>', result.stdout)
    require(payload, 'No captured downloads')
    pairs = json.loads(payload[1])
    expected = [('H2S', 'PLA Basic', 5)] if audit else [
        (printer, material, 10) for printer in ('H2S', 'A1') for material in ('PLA Basic', 'PLA Lite')]
    require([(pair['model'], pair['material'], pair['pct']) for pair in pairs] == expected, 'Profile coverage')
    for pair in pairs:
        inspect(pair, audit)
    print(f'{width}px {status} UI checks, {2*len(pairs)} verified downloads', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', help='Chrome or Chromium executable')
    parser.add_argument('--audit', type=Path, help='Audit directory with source and H2S outputs')
    args = parser.parse_args()
    # viewer_test.chrome_path accepts a legacy positional override via sys.argv.
    sys.argv = sys.argv[:1]
    executable = args.chrome or chrome_path()
    for w in (1240, 375):
        run(executable, w)
    if args.audit:
        run(executable, 1240, args.audit)
