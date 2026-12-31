"""Check the actual inner viewport in an embedded document. Chromium may clamp small windows."""
from pathlib import Path
import html,subprocess,tempfile,re
from viewer_test import chrome_path
root=Path(__file__).resolve().parents[1]
def frame(name,js,w):
    monitor="""
    (()=>{
      function report(){
        const state=document.body.dataset.test, msg=document.querySelector('h1')?.textContent;
        if(state==='passed'||msg?.startsWith('FAIL')||document.body.textContent.startsWith('RESULT=')||document.body.textContent.startsWith('FAILED=')){
          const fail=innerWidth!==WIDTH||document.documentElement.scrollWidth>innerWidth+1;
          parent.document.querySelector('h1').textContent=(fail?'FAIL width '+innerWidth+'/'+document.documentElement.scrollWidth:state==='passed'?'PASS '+msg:document.body.textContent.startsWith('RESULT=')?'PASS MAP':msg);
          clearInterval(timer);
        }
      }
      const timer=setInterval(report,80);
    })();
    """.replace('WIDTH',str(w))
    source=(root/name).read_text().replace('</script></html>',monitor+'\n'+js+'\n</script></html>')
    page='<body><h1>WAIT</h1><iframe width="%s" height="840" srcdoc="%s"></iframe>'%(w,html.escape(source,quote=True))
    with tempfile.TemporaryDirectory() as td:
        p=Path(td)/'host.html';p.write_text(page)
        cmd=[chrome_path(),'--headless','--disable-background-networking','--no-first-run','--disable-extensions','--window-size=1200,950','--user-data-dir='+td+'/profile','--virtual-time-budget=8000','--dump-dom',p.as_uri()]
        raw=subprocess.run(cmd,capture_output=True,timeout=80,check=True).stdout.decode()
        result=re.search('<h1>([^<]+)',raw)[1]
        assert result.startswith('PASS'),(w,name,result[:128])
        print(w,name,result)
if __name__=='__main__':
    for js in sorted((root/'tests').glob('*_ui.js')):
        frame('Preview.html',js.read_text(),390)
    frame('Texture.html',"""$('lang').click();if(en&&$('code').value.startsWith('CPIMG1:')&&document.documentElement.scrollWidth<=innerWidth+1)document.body.dataset.test='passed';""",390)
