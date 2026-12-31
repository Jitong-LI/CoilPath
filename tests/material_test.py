"""Offline Materials.html regression in a fresh Chrome or Chromium profile.

Run python3 tests/material_test.py [path-to-browser]. No package dependencies.
All test values are synthetic, including records labelled "measured" to test
the user-declared source path. No physical validation is implied.
"""
from pathlib import Path
import html
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TEST = r"""
(async()=>{
 // Let Chrome process disk-backed Blob reads before virtual time jumps
 // to the DOM snapshot deadline. A timeout never counts as a pass.
 const pending=setInterval(()=>{document.body.dataset.pending='read'},20);
 let checks=0;
 function check(value,why){if(!value)throw Error(why);checks++;document.body.dataset.stage=checks+' '+why}
 function near(actual,expected,reason){
   check(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-9,reason+' · '+String(actual));
 }
 function enter(id,value){
   $(id).value=String(value);$(id).dispatchEvent(new Event('input',{bubbles:true}));
 }
 function widths(tag){
   check(document.body.scrollWidth<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1,'overflow '+tag);
 }
 async function upload(text){
   const file=new File([text],'batch.csv',{type:'text/csv'});
   await $('file').onchange({target:{files:[file]}});
 }
 async function downloadText(id,filename){
   const original=HTMLAnchorElement.prototype.click,create=URL.createObjectURL;
   let name,blob;
   try{
     HTMLAnchorElement.prototype.click=function(){name=this.download};
     URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};
     $(id).click();
   }finally{
     HTMLAnchorElement.prototype.click=original;URL.createObjectURL=create;
   }
   check(name===filename&&blob instanceof Blob,'download '+id);return await blob.text();
 }
 const header='source,batch,unit,setting,duration_s,volume_ml,net_mass_g,density_g_ml';
 const batch=(rows,unit='rpm')=>header+'\r\n'+rows.map(row=>'measured,Trial-01,'+unit+','+row).join('\r\n')+'\r\n';
 const exact=batch(['4,60,4,,','8,30,3,,','12,30,,8,2']);
 const result=(pass,info)=>{
   clearInterval(pending);
   parent.document.body.dataset.materialTest=pass?'passed':'failed';
   parent.document.querySelector('h1').textContent=(pass?'PASS ':'FAIL ')+info;
 };
 try{
   check(innerWidth===expectedWidth,'requested width '+expectedWidth+' actual '+innerWidth);
   check(!current.model&&$('save').disabled&&$('report').disabled&&$('fitPanel').hidden,'blank startup');
   widths('blank');
   check(await downloadText('template','CoilPath-measurements-template.csv')===header+'\r\n','template');
   $('demo').click();
   check(draft.source==='synthetic'&&$('origin').textContent.includes('合成')&&$('reportOrigin').textContent.includes('非实测'),'demo origin');
   check($('unit').disabled&&$('rows').children.length===5,'unit lock');
   near(current.model.a,.5,'slope');near(current.model.b,2,'intercept');near(current.model.r2,1,'r squared');near(current.model.rmse_ml_min,0,'zero errors');
   check($('graph').querySelectorAll('circle').length===6&&$('graph').textContent.includes('合成'),'fit markers and target');
   near(current.prediction.effective_mm2,12*Math.PI,'default ellipse');near(current.prediction.seconds,200/15,'default seconds');
   near(current.prediction.volume_ml,2.4*Math.PI,'default volume');
   widths('demo zh');
   $('lang').click();
   check(document.documentElement.lang==='en'&&$('origin').textContent.includes('Synthetic')&&$('settingLabel').textContent.includes('Demo'),'English');
   widths('demo en');
   const saved=await downloadText('save','CoilPath-measurements-synthetic.csv');
   check(saved.split('\r\n')[1].startsWith('synthetic,'),'demo CSV source');
   let report=JSON.parse(await downloadText('report','CoilPath-calibration-synthetic.json'));
   check(report.source==='synthetic'&&report.notice==='SYNTHETIC DEMO'&&report.trials[2].method==='mass','demo report');
   $('new').click();check(!current.model&&draft.source==='measured','new batch');
   $('undo').click();check(current.model&&draft.source==='synthetic','undo restores source');
   $('new').click();await upload(saved);
   check($('origin').textContent.includes('Synthetic')&&current.model.trials.length===5,'CSV reload demo');
   enter('batch','SyntheticTrial');
   check(draft.source==='synthetic','demo stays synthetic');
   await upload('\uFEFF'+exact);
   check(!current.model.trials[0].density_g_ml&&current.model.trials[2].method==='mass','volume and mass');
   near(current.model.trials[2].volume_ml,4,'mass divided by density');
   near(current.model.trials[2].q_ml_min,8,'flow per minute');
   check(draft.source==='measured'&&$('origin').textContent.includes('Unverified'),'measured provenance');
   check(await downloadText('save','CoilPath-measurements-measured.csv')===exact,'raw CSV round trip');
   enter('profile',2);enter('h',2);enter('w',5);enter('length',200);enter('feed',600);
   const e=current.prediction;
   near(e.effective_mm2,10,'A');near(e.volume_ml,2,'V');near(e.target_ml_min,6,'Q');
   near(e.seconds,20,'seconds');near(e.setting,8,'inverse estimate');
   check($('setting').textContent==='8 rpm','visible inverse');
   enter('feed',400);near(current.prediction.setting,4,'lower boundary');
   enter('feed',800);near(current.prediction.setting,12,'upper boundary');
   for(const f of [399.999,800.001]){
     enter('feed',f);
     check(current.prediction.setting===null&&$('setting').textContent==='—'&&$('boundNote').textContent.includes('outside'),'no extrapolation '+f);
   }
   report=JSON.parse(await downloadText('report','CoilPath-calibration-measured.json'));
   check(report.single_wall.setting===null&&report.source==='measured'&&report.notice.includes('UNVERIFIED'),'out-of-range report');
   enter('feed',600);enter('profile',1);
   near(current.prediction.effective_mm2,6+Math.PI,'rounded profile');
   enter('w',1);check(!current.prediction&&$('report').disabled&&$('estimate').hidden,'rounded width');
   enter('w',5);enter('profile',2);$('override').click();
   check(!current.prediction&&$('report').disabled,'missing wall sample');
   enter('sampleVolume',1);enter('sampleLength',100);
   near(current.prediction.effective_mm2,10,'measured area');
   near(current.prediction.volume_ml,2,'prediction uses full length');
   near(current.prediction.setting,8,'measured inverse');
   enter('sampleLength',201);check(!current.prediction,'oversized sample');
   enter('sampleLength',100);enter('feed',500);
   check($('sampleVolume').value===''&&!current.prediction,'sample is not reused for new feed');
   $('override').click();
   for(const id of ['feed','h','w','length']){
     const original=$(id).value;
     enter(id,0);check(!current.prediction&&$('report').disabled,'reject zero '+id);
     enter(id,original);
   }
   enter('feed',600);
   const repeated=batch(['4,60,4,,','8,60,5,,','8,60,7,,','12,60,8,,'],'mm/min');
   await upload(repeated);
   near(current.model.a,.5,'OLS slope repeated levels');
   near(current.model.b,2,'OLS intercept repeated levels');
   near(current.model.r2,.8,'nonzero error R²');
   near(current.model.rmse_ml_min,Math.sqrt(.5),'nonzero RMSE');
   near(current.model.trials[1].residual_ml_min,-1,'negative residual');
   near(current.model.trials[2].residual_ml_min,1,'positive residual');
   check($('rows').children[1].children[7].textContent==='-1'&&$('setting').textContent==='8 mm/min','display residual and supply unit');
   report=JSON.parse(await downloadText('report','CoilPath-calibration-measured.json'));
   near(report.trials[2].residual_ml_min,1,'report residual');near(report.linear_fit.r2,.8,'report R²');
   check(report.batch==='Trial-01'&&report.setting_unit==='mm/min'&&report.single_wall.setting===8,'report provenance');
   const bad=[
     'invalid',header,exact.replace('volume_ml','volume_L'),exact.replace('measured','synthetic'),
     exact.replace('measured','guess'),exact.replace('Trial-01','Other'),exact.replaceAll('Trial-01','=formula'),
     exact.replace('rpm','%'),exact.replaceAll('rpm','g/s'),exact.replace('4,60','101,60').replaceAll('rpm','%'),
     exact.replace('4,60','0,60'),exact.replace('4,60','4,0'),exact.replace('4,60','4,-1'),
     exact.replace('60,4','60,'),exact.replace('60,4','60,0'),exact.replace('60,4','60,Infinity'),
     exact.replace('60,4','60,NaN'),exact.replace('60,4','60,1e400'),exact.replace('60,4','60,0x8'),
     exact.replace('60,4','60,=A1'),exact.replace('4,,','4,1,2'),exact.replace('8,2','8,'),
     exact.replace('8,2','8,0'),exact.replace('8,2','-2,1'),exact.replace('8,2','8,2,3')
   ];
   for(let i=0;i<bad.length;i++){
     const before=current;
     await upload(bad[i]);
     check(current===before&&$('fileError').textContent&&csv(draft)===repeated,'reject CSV and preserve prior rows '+i);
   }
   for(const values of [
     ['4,60,4,,','8,60,8,,'],['4,60,4,,','4,60,4,,','8,60,8,,'],
     ['4,60,4,,','8,60,3,,','12,60,7,,'],['4,60,4,,','8,60,4,,','12,60,5,,'],
     ['1,60,1,,','2,60,2,,','3,60,100,,']
   ]){
     await upload(batch(values));
     check(!$('fileError').textContent&&!current.model&&$('report').disabled&&!$('save').disabled&&$('fitPanel').hidden&&$('setting').textContent==='—','invalid fit stays raw');
   }
   await upload(batch(['4,60,4,,','8,60,7,,','12,60,8,,'],'%'));
   near(current.model.q_min,4+1/3,'lower limit from fitted endpoint');
   near(current.model.q_max,8,'upper limit from measured mean');
   enter('feed',420);check(current.prediction.setting===null,'below fitted range');
   enter('feed',810);check(current.prediction.setting===null,'above measured range');
   enter('feed',600);check($('setting').textContent.endsWith(' %'),'percent supply');
   $('add').click();check(!current.model&&$('rows').children.length===4,'incomplete new row');
   $('rows').lastElementChild.querySelector('button').click();
   check(current.model&&$('rows').children.length===3,'remove trial');
   $('new').click();enter('batch','标定-02');
   for(const [i,values] of [[0,[4,60,4]],[1,[8,60,6]],[2,[12,60,8]]]){
     const inputs=$('rows').children[i].querySelectorAll('input');
     values.forEach((v,j)=>{inputs[j].value=String(v);inputs[j].dispatchEvent(new Event('input'))});
   }
   near(current.prediction.setting,8,'manual entry');
   $('lang').click();
   check(document.documentElement.lang==='zh-CN'&&$('origin').textContent.includes('未核验')&&$('batch').value==='标定-02','back to Chinese');
   widths('manual zh');
   result(true,checks+' checks at actual width '+innerWidth);
 }catch(e){result(false,e.message)}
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

def run():
    page=(ROOT/'Materials.html').read_text(encoding='utf8')
    if re.search(r'\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|import)\s*\(|\bsrc\s*=|@import\b|url\(\s*https?:',page,re.I):
        raise ValueError('Unexpected network or external dependency')
    if page.count('</script></html>')!=1:
        raise ValueError('Expected one inline application script')
    for width,height in [(1250,950),(390,850)]:
        with tempfile.TemporaryDirectory() as folder:
            temp=Path(folder)
            target=temp/'check.html'
            # Desktop Chrome clamps small windows to 500 CSS pixels. A real
            # nested viewport lets us verify the exact requested mobile width.
            script='const expectedWidth=%d;'%width+TEST
            body=page.replace('</script></html>',script+'</script></html>')
            if width<500:
                body=('<!doctype html><meta charset="utf-8"><h1>Pending</h1>'
                      '<iframe width="%d" height="%d" srcdoc="%s"></iframe>'
                      %(width,height,html.escape(body,quote=True)))
            target.write_text(body,encoding='utf8')
            command=[browser(),'--headless','--disable-background-networking','--disable-extensions',
                     '--no-first-run','--user-data-dir='+str(temp/'profile'),
                     '--window-size=%d,%d'%(max(width,650),height),'--virtual-time-budget=1800000',
                     '--dump-dom',target.as_uri()]
            finished=subprocess.run(command,capture_output=True,timeout=60)
            dom=finished.stdout.decode('utf8',errors='replace')
            title=re.search(r'<h1[^>]*>([^<]+)',dom)
            status=title.group(1) if title else finished.stderr.decode('utf8',errors='replace')[-300:]
            if finished.returncode or 'data-material-test="passed"' not in dom:
                stage=re.search(r'data-stage="([^"]*)',dom)
                raise ValueError((width,height,status,stage.group(1) if stage else '',finished.returncode,finished.stderr[-400:]))
            print('Materials',width,height,status)

if __name__=='__main__':
    run()
