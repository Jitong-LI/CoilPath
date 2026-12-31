"""Check the bilingual offline home page, its local links and its actual tool entries.

Run python3 tests/start_test.py [path-to-Chrome-or-Chromium]. No server,
network, installed browser profile or nonstandard Python module is needed.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = {
    'Preview.html': "get('analysisMode') && get('canvas') && get('slide').max > 1",
    'Materials.html': "get('demo') && get('rows').children.length >= 3 && get('report').disabled",
    'Texture.html': "get('copy') && get('code').value.startsWith('CPIMG1:')"
}
PRINT_IMAGES = ('docs/prints/h2s-vase.png', 'docs/prints/h2s-rim.jpg')
REQUIRED = set(TOOLS) | set(PRINT_IMAGES) | {
    'docs/H2S-vase.md',
    'CoilPath.gh', 'CoilPath.en.gh', 'LICENSE', 'README.md', 'README.zh-CN.md',
    'docs/Verification.md', 'docs/Related-projects.zh-CN.md'
}
for language in ('zh-CN', 'en'):
    for base in ('Integration', 'Geometry', 'API'):
        REQUIRED.add('docs/%s.%s.md' % (base, language))
    for base in ('Canvas', 'Preview'):
        REQUIRED.add('docs/%s.%s.png' % (base, language))

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.local = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key not in ('href', 'src', 'srcset'):
                continue
            url = urlsplit(value)
            if tag == 'a' and key == 'href' and url.scheme in ('https', 'mailto'):
                continue # Optional feedback and licensing links are never activated.
            if url.scheme or url.netloc or key == 'srcset':
                raise ValueError('Non-local resource: ' + value)
            if url.path:
                self.local.add(unquote(url.path))

def check_links(page, assets):
    links = Links()
    links.feed(page)
    if REQUIRED - links.local:
        raise ValueError('Missing local entries: ' + str(sorted(REQUIRED - links.local)))
    for name in sorted(links.local):
        path = (assets / name).resolve()
        if not (assets.resolve() in path.parents and path.is_file() and path.stat().st_size):
            raise ValueError('Unavailable local file: ' + name)
    if re.search(r'\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|import)\s*\(|@import\b|url\(', page, re.I):
        raise ValueError('Unexpected external resource or loader')
    print('Start local files', len(links.local))

TEST = r"""
(async()=>{
 const byId=id=>document.getElementById(id);
 const visible=el=>el && el.getClientRects().length>0;
 const all=selector=>[...document.querySelectorAll(selector)].filter(visible);
 let checks=0;
 function check(ok,what){
   if(!ok)throw Error(what);
   ++checks;
   parent.document.body.dataset.progress=what;
 }
 function report(ok,message){
   parent.document.body.dataset.startTest=ok?'passed':'failed';
   parent.document.getElementById('testSummary').textContent=(ok?'PASS ':'FAIL ')+message;
 }
 function anchor(path){return all('a').find(a=>a.getAttribute('href')===path)}
 function layout(en){
   const lang=en?'en':'zh-CN';
   check(document.documentElement.lang===lang,'language '+lang);
   check(document.title.includes(en?'Getting started':'快速入门'),'title '+lang);
   check(all('h1').length===1 && all('h1')[0].innerText.includes(en?'rim':'折返'),'intro '+lang);
   check(all('.tools h2').length===3 && all('h2').length===4 && all('.action').length===1,'tool groups '+lang);
   check(byId('status').innerText===(en?'Stable release':'正式版'),'release status '+lang);
   check(all('header small')[0].innerText==='v1.0.0','release version '+lang);
   const limits=byId('limits').innerText;
   for(const word of en?['Do not send','GH motion files','macOS only','Windows remains unverified','physical printing','H2S']:
       ['请勿','GH 运动文件','上机','仅在 macOS 上验证','Windows 尚未验证','实体打印','H2S']){
     check(limits.includes(word),'scope '+word);
   }
   check(all('.hero figcaption')[0].innerText.includes(en?'Earlier':'旧版'),'screenshot scope '+lang);
   const image=all('.hero img')[0];
   check(all('.hero img').length===1&&image.src.endsWith('Preview.'+lang+'.png'),'local screenshot '+lang);
   check(all('img').length===3&&all('#h2s img').length===2,'case images '+lang);
   const sample=byId('h2s').innerText;
   for(const word of ['H2S','PLA Basic','5%','0.4 mm','0.20 mm','0.60 mm',...(en?
     ['274 slices','222 closed','52 open','51 rounded turns','one stroke']:
     ['274 层','222 层闭合','52 层轮廓','51 次圆弧折返','一笔'])]){
     check(sample.includes(word),'print record '+word);
   }
   for(const path of ['docs/prints/h2s-vase.png','docs/prints/h2s-rim.jpg']){
     const img=all('#h2s img').find(el=>el.getAttribute('src')===path);
     check(img?.lang===lang&&img.alt&&img.closest('a')===anchor(path),'full-size photo '+path+' '+lang);
   }
   check(anchor('docs/H2S-vase.md')?.innerText.includes(en?'print record':'实打记录'),'local print record '+lang);
   check(all('.action')[0].getAttribute('href')==='Preview.html','main action '+lang);
   check(anchor('#tools') && byId('tools'),'internal destination '+lang);
   for(const name of ['CoilPath.gh','CoilPath.en.gh']){
     check(anchor(name)?.hasAttribute('download'),'local definition '+name);
   }
   check(all('a[download]')[0].getAttribute('href')===(en?'CoilPath.en.gh':'CoilPath.gh'),'default definition '+lang);
   for(const name of ['Preview.html','Texture.html','Materials.html','docs/Verification.md','docs/Related-projects.zh-CN.md',
       'docs/Geometry.'+lang+'.md','docs/API.'+lang+'.md','docs/Integration.'+lang+'.md',en?'README.md':'README.zh-CN.md']){
     check(anchor(name),'link '+name);
   }
   check(innerWidth===requestedWidth,'actual viewport '+innerWidth);
   check(document.body.scrollWidth<=innerWidth+1 && document.documentElement.scrollWidth<=innerWidth+1,'viewport overflow '+lang);
   check(all('a,button,summary').every(el=>{
     const box=el.getBoundingClientRect();
     return box.left>=-1 && box.right<=innerWidth+1 && box.width>0 && box.height>0;
   }),'visible interactive controls fit '+lang);
   const cards=all('article').map(el=>el.getBoundingClientRect());
   check(requestedWidth<=820 ? cards[0].bottom<=cards[1].top && cards[1].bottom<=cards[2].top :
     cards[0].right<=cards[1].left && cards[1].right<=cards[2].left,'card layout '+lang);
 }
 async function activate(name,frame){
   // The real destination runs unmodified except for a final readiness
   // signal in its disposable copy. No external links are opened.
   const link=anchor(name),ready=new Promise(resolve=>{
     function receive(e){
       if(e.source!==frame.contentWindow||e.data?.page!==name)return;
       window.removeEventListener('message',receive);
       resolve(e.data.ok);
     }
     window.addEventListener('message',receive);
   });
   parent.document.body.dataset.progress='Opening '+name;
   link.target=frame.name;
   link.click();
   link.removeAttribute('target');
   check(await ready,'opened '+name);
 }
 try{
   // Register load checks during parsing. In headless mode an awaited
   // image.decode() can be deferred beyond the first document snapshot.
   const images=[...document.images].map(image=>new Promise(resolve=>{
     const done=()=>resolve(image.complete&&image.naturalWidth>0&&image.naturalHeight>0);
     if(image.complete)done();
     else{image.addEventListener('load',done);image.addEventListener('error',done)}
   }));
   layout(false);
   document.querySelector('summary').click();
   check(byId('workflow').open&&anchor('docs/Canvas.zh-CN.png')&&all('li').length===3,'Chinese workflow');
   byId('lang').click();layout(true);
   check(byId('workflow').open&&anchor('docs/Canvas.en.png')&&all('li').length===3,'English workflow');
   byId('lang').click();layout(false);
   // Start each actual file navigation before the parent load event,
   // keeping every request in its own explicit target.
   const entries=['Preview.html','Texture.html','Materials.html'].map(async(file,i)=>{
     const frame=document.createElement('iframe');
     frame.name='localEntry'+i;
     frame.style.cssText='position:fixed;top:0;left:0;width:100%;height:650px;border:none;opacity:0;pointer-events:none';
     document.body.append(frame);
     await activate(file,frame);
     frame.remove();
   });
   (await Promise.all(images)).forEach((ready,i)=>check(ready,'rendered image '+i));
   await Promise.all(entries);
   layout(false);
   report(true,checks+' checks at actual width '+innerWidth);
 }catch(error){report(false,error.message)}
})();
"""

def browser():
    if len(sys.argv)>1:
        return sys.argv[1]
    for name in ('google-chrome','chromium','chrome'):
        found=shutil.which(name)
        if found:
            return found
    for name in ('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                 'C:/Program Files/Google/Chrome/Application/chrome.exe'):
        if Path(name).is_file():
            return name
    raise SystemExit('Supply a path to a local Chrome or Chromium executable.')

def check_browser(page, assets, width, height):
    with tempfile.TemporaryDirectory() as folder:
        temp=Path(folder)
        (temp/'docs'/'prints').mkdir(parents=True)
        for name in PRINT_IMAGES:
            shutil.copyfile(assets/name,temp/name)
        for lang in ('zh-CN','en'):
            name='docs/Preview.'+lang+'.png'
            shutil.copyfile(assets/name,temp/name)
        for name, test in TOOLS.items():
            original=(assets/name).read_text(encoding='utf8')
            signal=("<script>(()=>{const get=id=>document.getElementById(id);"
                    "parent.postMessage({page:%s,ok:!!(%s)},'*')})();</script>"%(json.dumps(name),test))
            if '</html>' not in original:
                raise ValueError('Missing HTML end tag in '+name)
            (temp/name).write_text(original.replace('</html>',signal+'</html>'),encoding='utf8')
        if page.count('</script></html>')!=1:
            raise ValueError('Expected one inline home page script')
        script='const requestedWidth=%d;\n'%width+TEST
        body=page.replace('</script></html>',script+'</script></html>')
        # Desktop Chrome sets a minimum window width. A nested viewport
        # lets the browser use exactly the requested 390 CSS pixels.
        wrapper=('<!doctype html><meta charset="utf-8"><p id="testSummary">Pending</p>'
                 '<iframe width="%d" height="%d" srcdoc="%s"></iframe>'
                 %(width,height,html.escape(body,quote=True)))
        target=temp/'Start.html'
        target.write_text(wrapper,encoding='utf8')
        command=[browser(),'--headless','--disable-background-networking','--disable-extensions',
                 '--no-first-run','--user-data-dir='+str(temp/'profile'),
                 '--window-size=%d,%d'%(max(width+40,650),height+90),'--virtual-time-budget=1800000',
                 '--dump-dom',target.as_uri()]
        finished=subprocess.run(command,capture_output=True,timeout=90)
        dom=finished.stdout.decode('utf8',errors='replace')
        title=re.search(r'<p id="testSummary">([^<]+)',dom)
        status=html.unescape(title.group(1)) if title else finished.stderr.decode('utf8',errors='replace')[-300:]
        if finished.returncode or 'data-start-test="passed"' not in dom:
            stage=re.search(r'data-progress="([^"]*)',dom)
            raise ValueError((width,height,status,stage.group(1) if stage else '',finished.returncode))
        print('Start',width,height,status)

if __name__=='__main__':
    source=(ROOT/'Start.html').read_text(encoding='utf8')
    check_links(source,ROOT)
    for size in [(1250,950),(390,850)]:
        check_browser(source,ROOT,*size)
