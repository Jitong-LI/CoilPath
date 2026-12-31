"""Pass the path to the exported custom curve cases via COILPATH_CUSTOM."""
import json, os
from browser_extra import check, root
from pathlib import Path
out=Path(os.environ['COILPATH_CUSTOM'])
data=json.dumps({k:(out/('curves-'+k+'.gcode')).read_text() for k in ['multi','layers']})
js='globalThis.customFixtures='+data+';\n'+(root/'tests/custom_browser.js').read_text()
for w in [1250,450]:check((root/'Preview.html').read_text(),js,w,950)
