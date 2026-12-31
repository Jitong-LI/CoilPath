// tests/browser_extra.py injects this into a fresh page. For a private
// four-strategy check, set globalThis.compareFixtures to [{name,motion,flow}]
// ordered by Fixed, Adaptive, EaseSeam, Adaptive + EaseSeam before this script.
(async()=>{
 let count=0;
 function check(ok,reason){if(!ok)throw Error(reason);count++}
 function fits(){check(document.body.scrollWidth<=innerWidth+1,'comparison overflows viewport')}
 const file=(name,text)=>({name,size:text.length,text:async()=>text});
 const upload=(...files)=>$('input').onchange({target:{files}});
 const row=key=>$('compareRows').querySelector('[data-metric="'+key+'"]');
 const cell=(key,i)=>row(key).children[i+1];
 function close(key,i,n){
   check(Math.abs(parseFloat(cell(key,i).textContent)-n)<.000051,key+' for job '+i);
 }
 try{
   const cases=globalThis.compareFixtures||[3,0,1,2].map(i=>({
     name:names[i]+'.gcode',motion:samples[i],flow:i===3?sampleFlow:undefined
   }));
   check(cases.length===4&&cases[0].flow,'fixture count and pairing');
   $('analysisMode').click();
   check($('compareBoard').hidden,'empty board hidden');
   const ids=[],volumes=[],peaks=[];
   for(let i=0;i<cases.length;i++){
     const {name,motion,flow}=cases[i];
     await upload(file(name,motion),...(flow?[file(name+'.flow.csv',flow)]:[]));
     check(!problem&&job.file===name&&!$('compareAdd').disabled,'motion import '+i);
     const {segments,total}=analysisUI.result();
     check(!total.nominal&&total.volume>0,'paired volume '+i);
     ids.push(job.jobId);volumes.push(total.volume);
     let peak=null;
     for(const s of segments){
       if(!s.travel&&Number.isFinite(s.angle)&&(!peak||s.angle>peak.angle))peak=s;
     }
     peaks.push(peak);
     $('compareAdd').click();
     check(!$('compareBoard').hidden&&$('compareAdd').disabled,'visible, duplicate disabled '+i);
     check(row('name').children.length===i+2&&cell('name',i).textContent.includes(name),'candidate name '+i);
     check(cell('name',i).querySelector('.source').title===job.jobId,'full job ID '+i);
     check(+cell('strokes',i).textContent===job.idles+1,'stroke count '+i);
     close('seconds',i,total.seconds);close('travel',i,total.travel);
     close('volume',i,total.volume/1000);close('angle',i,peak.angle);
     if(job.seams.length)close('seam',i,job.seams.reduce((a,b)=>a+b.low,0));
     else check(cell('seam',i).textContent==='—','no check is not zero '+i);
     const h=cell('height',i).textContent.split(' – ').map(Number);
     check(Math.abs(h[0]-Math.min(...job.layerHeights))<.000051&&
       Math.abs(h.at(-1)-Math.max(...job.layerHeights))<.000051,'pitch range '+i);
     fits();
   }
   $('lang').click();
   const strategies=['Fixed','Adaptive','EaseSeam','Adaptive + EaseSeam'];
   for(let i=0;i<4;i++)
     check(cell('strategy',i).textContent===strategies[globalThis.compareFixtures?i:0],'strategy '+i);
   check($('compareTitle').textContent==='Compare toolpaths','English comparison');fits();
   cell('actions',0).querySelector('button').click();
   check(job.jobId===ids[0]&&job.table&&analysisUI.result().total.volume===volumes[0],'restored paired job');
   cell('angle',1).querySelector('button').click();
   check(job.jobId===ids[1]&&analysisUI.index===peaks[1].index&&$('heatMetric').value==='angle','jump to max angle');
   for(const key of ['localH','flow','targetPerMM']){
     $('heatMetric').value=key;$('heatMetric').onchange();
     $('heatHigh').click();
     const value=analysisUI.result().segments[analysisUI.index][key];
     check(value>0&&analysisUI.result().segments.every(s=>s.travel||s[key]<=value),'max '+key);
   }
   // Check the actual download trigger and payload without writing a file.
   const click=HTMLAnchorElement.prototype.click,create=URL.createObjectURL;
   let blob,download;
   try{
     HTMLAnchorElement.prototype.click=function(){download=this.download};
     URL.createObjectURL=b=>{blob=b;return create.call(URL,b)};
     $('exportExtrusion').click();
   }finally{
     HTMLAnchorElement.prototype.click=click;URL.createObjectURL=create;
   }
   check(download==='CoilPath-'+ids[1]+'-extrusion.csv','volume filename');
   const csv=await blob.text();
   check(csv.startsWith('movement_index,')&&csv.includes(',local_h_mm,effective_mm2,target_mm3_per_mm,target_ml_min\r\n'),'extended headers');
   const rows=csv.trim().split('\r\n').slice(1);
   check(rows.length===job.pts.length&&Math.abs(rows.reduce((v,r)=>v+Number(r.split(',')[8]),0)-volumes[1])<1e-6,'whole path volume');
   $('analysisMode').click();
   check($('compareBoard').hidden,'board hidden in preview');
   $('analysisMode').click();$('lang').click();
   check(!$('compareBoard').hidden&&$('compareTitle').textContent==='方案对比','board retained');
   cell('actions',1).querySelectorAll('button')[1].click();
   check(row('name').children.length===4&&!$('compareAdd').disabled&&job.jobId===ids[1],'remove without unloading');
   await upload(file(cases[0].name,cases[0].motion));
   check(!problem&&analysisUI.result().total.nominal,'unpaired import');
   $('compareAdd').click();
   check(cell('volume',3).classList.contains('unpaired')&&cell('volume',3).textContent.includes('缺表'),'nominal warning');
   await upload(file('paired.flow.csv',cases[0].flow));
   check(!problem&&$('compareAdd').disabled&&analysisUI.result().total.volume===volumes[0],'sidecar matches saved pair');
   check(cell('volume',3).classList.contains('unpaired'),'unpaired snapshot remains intact');
   for(let i=3;i>=0;i--)cell('actions',i).querySelectorAll('button')[1].click();
   check($('compareBoard').hidden&&!$('compareAdd').disabled,'last candidate removed');fits();
   document.body.dataset.test='passed';
   document.querySelector('h1').textContent='PASS '+count;
 }catch(e){
   document.body.dataset.test='failed';
   document.querySelector('h1').textContent='FAIL '+String(e.message);
 }
})();
