"""Run extra control checks on a fresh offline copy without changing the smoke suite."""
from pathlib import Path
import os, re, subprocess, tempfile
from viewer_test import chrome_path
root=Path(__file__).resolve().parents[1]
def check(page,script,w,h):
    with tempfile.TemporaryDirectory() as folder:
        temp=Path(folder)
        p=temp/'check.html'
        test=page.replace('</script></html>', '\n'+script+'\n</script></html>')
        assert test!=page
        p.write_text(test,encoding='utf8')
        result=subprocess.run([chrome_path(),'--headless','--disable-background-networking',
                    '--no-first-run','--disable-extensions','--window-size=%d,%d'%(w,h),
                    '--user-data-dir='+str(temp/'profile'),'--virtual-time-budget=8000','--dump-dom',
                    p.as_uri()],capture_output=True,timeout=110)
        dom=result.stdout.decode('utf8',errors='replace')
        title=re.search(r'<h1[^>]*>([^<]+)',dom)
        if result.returncode or 'data-test="passed"' not in dom:
            raise ValueError((w,h,title.group(1) if title else result.stderr[-330:]))
        print(w,h,title.group(1) if title else 'pass')
if __name__=='__main__':
    page=(root/'Preview.html').read_text(encoding='utf8')
    for js in sorted((root/'tests').glob('*_ui.js')):
        for size in [(1250,950),(450,855)]:
            print(js.name,flush=True)
            check(page,js.read_text(encoding='utf8'),*size)
    if 'COILPATH_VASE_PREVIEW' in os.environ:
        check(Path(os.environ['COILPATH_VASE_PREVIEW']).read_text(),"""
try{
 const r=analysisUI.result();
 if(job.pts.length!==99510||job.arcs.length!==51||job.table.length!==51||r.layers.length!==274||
  Math.abs(r.total.print-392618.6478416926)>.001||r.total.travel!==0||
  Math.abs(r.total.seconds-26174.5765)>.001||Math.abs(r.total.volume/1000-14800.59711)>.01)throw Error('vessel totals');
 analysisUI.select(job.arcs[26].start+1);
 if(!analysisUI.visible||+$('heatLayer').value!==250)throw Error('turn navigation');
 document.body.dataset.test='passed';
 document.querySelector('h1').textContent='PASS vessel 274 layers, 51 turns, stage 249-250';
}catch(e){document.querySelector('h1').textContent='FAIL '+e.message}
""",1230,950)
