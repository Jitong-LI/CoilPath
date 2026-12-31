"""Exercise the compiled offline preview with a separate Chrome profile.

Usage: python3 tests/viewer_test.py [path-to-Chrome-or-Chromium]
No Rhino, server, external packages or existing browser session required.
"""
from pathlib import Path
import re, json, hashlib
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def chrome_path():
    if len(sys.argv) > 1:
        return sys.argv[1]
    for name in ('google-chrome', 'chromium', 'chrome'):
        path = shutil.which(name)
        if path:
            return path
    for path in ('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                 'C:/Program Files/Google/Chrome/Application/chrome.exe'):
        if Path(path).is_file():
            return path
    raise SystemExit('Specify the local Chrome or Chromium executable.')


def main():
    page = (ROOT / 'Preview.html').read_text(encoding='utf-8')
    script = (ROOT / 'tests' / 'viewer_smoke.js').read_text(encoding='utf-8')
    # Genuine GH jobs share all movement bytes with the default vase.
    # Check each reassembled payload against its original whole-file digest.
    profiles = json.loads((ROOT/'tests/profile-exports.json').read_text())
    sample = (ROOT/'examples/VaseMotion.gcode.txt').read_text(encoding='utf8')
    moves = sample[sample.index('G21\n'):]
    jobs = {k:v['header']+moves for k,v in profiles.items()}
    assert set(jobs)=={'1','2'}
    for k,payload in jobs.items():
        assert hashlib.sha256(payload.encode('utf8')).hexdigest()==profiles[k]['sha256']
    script='const profileExports='+json.dumps(jobs)+';\n'+script
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        test = temp / 'viewer.html'
        test.write_text(page.replace('</script></html>', script + '</script></html>'),
                        encoding='utf-8')
        options = [
            chrome_path(), '--headless', '--disable-background-networking',
            '--no-first-run', '--disable-extensions', '--window-size=1230,950',
            '--user-data-dir=' + str(temp / 'chrome'), '--virtual-time-budget=5000',
            '--dump-dom', test.as_uri()
        ]
        result = subprocess.run(options, capture_output=True, timeout=60)
        dom = result.stdout.decode('utf-8', errors='replace')
        title = re.search(r'<h1[^>]*>([^<]+)', dom)
        if result.returncode or 'data-test="passed"' not in dom:
            detail = title.group(1) if title else result.stderr[-500:]
            raise SystemExit('Offline preview test failed. ' + str(detail))
        print('Offline preview', title.group(1))


if __name__ == '__main__':
    main()
