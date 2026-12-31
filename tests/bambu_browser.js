// Loaded only by bambu_browser.py, in a local copy of the compiled viewer.
// Capture the real download links and their Blobs without writing machine files.
(async (width,vase)=>{
 const header=parent.document.querySelector('h1');
 const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
 const links=[],blobs=new Map(),exports=[];
 // Chrome's virtual clock can reach --dump-dom while real FileReader
 // callbacks are waiting on a multi-MB Blob. Keep an event in flight
 // during this test and keep the same 15-second limit in real time.
 const pending=new MessageChannel(),deadline=Date.now()+15000;
 pending.port1.onmessage=()=>{
   if(Date.now()<deadline)pending.port2.postMessage(0);
   else {pending.port1.close();pending.port2.close()}
 };
 pending.port2.postMessage(0);
 let count=0;
 function check(ok,label){if(!ok)throw Error(label);count++}
 function fits(){
   check(innerWidth===width&&document.documentElement.scrollWidth<=width+1,'viewport '+width);
   for(const node of $('bambuPanel').querySelectorAll('button,select,input')){
     if(node.offsetWidth)check(node.scrollWidth<=node.clientWidth+1,'clipped control '+node.id);
   }
 }
 const upload=(...files)=>$('input').onchange({target:{files}});
 const file=(name,content)=>new File([content],name);
 const scale=$('bambuScale'),convert=$('bambuConvert'),zip=$('bambu3mf'),raw=$('bambuGcode');
 const status=$('bambuStatus'),result=$('bambuResult');
 function change(node,value){
   node.value=value;
   node.dispatchEvent(new Event(node===scale?'input':'change',{bubbles:true}));
 }
 function locked(why){
   const n=links.length;
   zip.click();raw.click();
   check(zip.disabled&&raw.disabled&&result.hidden&&$('bambuDownloads').hidden&&links.length===n,why);
 }
 function converted(){
   convert.click();
   check(!convert.disabled&&!result.hidden&&!zip.disabled&&!raw.disabled&&!$('bambuDownloads').hidden&&
     !status.textContent,'conversion '+status.textContent);
 }
 const encode=blob=>new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result.split(',')[1]);
   reader.onerror=()=>reject(reader.error);
   reader.readAsDataURL(blob);
 });
 async function capture(model,material,pct){
   converted();
   check(result.textContent.includes(model+' / '+material),'summary profile');
   const temperatures=$('bambuTemperature').textContent;
   check(temperatures.includes('220 °C')&&temperatures.includes(model==='H2S'?'55 °C':'65 °C'),'preset temperatures');
   check(temperatures.includes(en?'high bed temperature warning':'热床温度偏高警告')===
     (model!=='H2S'||material!=='PLA Lite'),'retained template warning');
   check(result.textContent.includes((en?'Source slices ':'原始截线层数 ')+(vase?274:50))&&
     result.textContent.includes((en?'Print passes / laps ':'转写路径段 / 走圈 ')+(vase?275:51)),'slice and pass counts');
   fits();
   const pair={model,material,pct};
   for(const [node,ext] of [[zip,'gcode.3mf'],[raw,'gcode']]){
     const before=links.length;
     node.click();
     check(links.length===before+1,'one download '+ext);
     const {blob,name}=links.at(-1);
     check(blob instanceof Blob&&blob.size>0,'nonempty blob '+ext);
     check(name.includes(model)&&name.includes(material.replace(' ',''))&&
       name.includes(pct+'pct')&&name.includes(job.jobId)&&name.endsWith('.'+ext),'filename '+name);
     header.textContent='WAIT download '+name;
     pair[ext]=await encode(blob);
   }
   exports.push(pair);
 }
 try{
   URL.createObjectURL=function(blob){
     const url=create.call(URL,blob);
     blobs.set(url,blob);
     return url;
   };
   HTMLAnchorElement.prototype.click=function(){
     links.push({blob:blobs.get(this.href),name:this.download});
   };
   check(job?.index===3&&job.table&&job.ramps>0,'initial inclined sample');
   check(!$('bambuPanel').open,'optional panel collapsed');
   $('bambuPanel').querySelector('summary').click();
   check($('bambuPanel').open&&scale.value==='100','initial scale');
   fits();locked('no files before conversion');
   if(vase){
     header.textContent='WAIT input files';
     await upload(file('Vase.gcode',vase.motion),file('Vase.flow.csv',vase.flow));
     check(!problem&&job.file==='Vase.gcode'&&job.pts.length===99510&&job.arcs.length===51&&
       job.table.length===51&&job.h===4&&job.w===12,'full-size vase and paired flow');
     $('bambuFit').click();
     check(scale.value==='5'&&$('bambuDimensions').textContent.includes('0.6 mm'),'5% shortcut');
     change($('bambuModel'),'H2S');change($('bambuMaterial'),'PLA Basic');
     await capture('H2S','PLA Basic',5);
   }else{
     convert.click();
     check(status.textContent.includes('层高'),'reject unscaled sample in Chinese');
     $('lang').click();
     check(status.textContent.includes('Rescale')&&convert.textContent==='Check and convert','English conversion error');
     fits();
     for(const v of ['','0','-5']){
       change(scale,v);check(convert.disabled,'invalid scale '+v);locked('invalid scale downloads');
     }
     $('bambuFit').click();
     check(scale.value==='14'&&$('bambuDimensions').textContent.includes('0.28 mm')&&
       $('bambuDimensions').textContent.includes('0.56 mm'),'pitch-limited preset shortcut');
     converted();
     change(scale,'15');locked('manual 0.60 mm width invalidates previous result');
     convert.click();check(status.textContent.includes('0.28'),'reject excess pitch even at valid width');
     change(scale,'10');
     check($('bambuDimensions').textContent.includes('0.2 mm')&&$('bambuDimensions').textContent.includes('0.4 mm'),'dimensions');
     for(const model of ['H2S','A1']){
       change($('bambuModel'),model);locked('change printer');
       for(const material of ['PLA Basic','PLA Lite']){
         change($('bambuMaterial'),material);locked('change filament');
         await capture(model,material,10);
         $('lang').click();
         check(!zip.disabled&&result.textContent.includes(en?'Layer height':'层高'),'translate existing result');
         fits();
       }
     }
     change(scale,'11');locked('change scale');
     change(scale,'10');converted();
     scale.value='8';raw.click();locked('silent form restore');
     change(scale,'10');converted();
     // An older, rejected read must not invalidate a newer selection.
     let rejectRead;
     const pending=upload({name:'slow.gcode',size:42,text:()=>new Promise((_,reject)=>{rejectRead=reject})});
     locked('pending file');check(convert.disabled,'lock during read');
     $('wall').click();rejectRead(Error('read'));await pending;
     check(!problem&&job.index===1&&!convert.disabled&&scale.value==='100','new sample supersedes pending import');
     const motion=file('path.gcode',samples[3]),flow=file('path.flow.csv',sampleFlow);
     await upload(motion);
     check(!job.table&&convert.disabled&&status.textContent.includes('.flow.csv'),'require matching ramp compensation');
     change(scale,'10');await upload(flow);
     check(job.table&&!problem&&scale.value==='10','sidecar preserves scale');converted();
     const previous=job;
     await upload(file('wrong.csv','bad'));
     check(problem==='flow'&&job===previous&&convert.disabled,'rejected sidecar retains preview only');
     locked('rejected sidecar');await upload(motion,flow);
     change(scale,'10');converted();
     await upload(file('invalid.gcode','not a path'));
     check(problem==='format'&&convert.disabled&&status.textContent.includes('failed'),'bad motion lock');
     locked('rejected motion');$('lang').click();
     check(convert.disabled&&status.textContent.includes('失败'),'translated import lock');
     const legacy=samples[0].replace(/^; CoilPath \S+ /,'; SiltPath 0.1 ').replace(/^; JOB .*\n/m,'');
     await upload(file('legacy.gcode',legacy));
     check(!problem&&!job.jobId,'legacy motion can still be previewed');
     change(scale,'10');convert.click();
     check(status.textContent.includes('作业编号'),'legacy motion cannot be converted');
     locked('legacy motion');fits();
   }
   parent.document.querySelector('script[type="application/json"]').textContent=JSON.stringify(exports);
   header.textContent='PASS '+count;
 }catch(err){
   header.textContent='FAIL '+err.message;
 }finally{
   pending.port1.close();pending.port2.close();
   URL.createObjectURL=create;
   HTMLAnchorElement.prototype.click=click;
 }
})(__WIDTH__,__VASE__);
