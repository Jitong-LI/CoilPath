"""Build the offline viewer with actual Grasshopper motion and flow exports."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
examples = root / 'examples'
names = ('Vase', 'Wall', 'Slot', 'Inclined')
motions = [(examples / (name + 'Motion.gcode.txt')).read_text(encoding='utf-8-sig')
           for name in names]
flow = (examples / 'InclinedMotion.flow.csv').read_text(encoding='utf-8-sig')
template = (root / 'src' / 'viewer.html').read_text(encoding='utf-8')
assert '; TURN ' in motions[-1] and 'overlap_pct' in flow
for marker, files in [
    ('__ANALYSIS_UI__', ['analysis.js', 'analysis-ui.js']),
    ('__BAMBU_UI__', ['bambu-templates.js', 'bambu-package.js', 'bambu.js', 'bambu-ui.js']),
]:
    assert template.count(marker) == 1
    bundle = '\n'.join((root / 'src' / f).read_text(encoding='utf-8') for f in files)
    assert '</script' not in bundle.lower()
    template = template.replace(marker, bundle)
for marker, data in [('__SAMPLES__', motions), ('__FLOW__', flow)]:
    assert template.count(marker) == 1
    template = template.replace(marker, json.dumps(data).replace('<', r'\u003c'))
(root / 'Preview.html').write_text(template, encoding='utf-8')
