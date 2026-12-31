// Inject in a separate run, immediately before Preview.html's closing script.
(async()=>{
 let count=0;
 function check(test,name){if(!test)throw Error(name);++count}
 function choose(id,value){
   $(id).value=value;
   $(id).onchange();
 }
 function fits(){check(document.body.scrollWidth<=innerWidth+1,'horizontal overflow')}
 try{
   check(job&&job.arcs.length>0&&job.table,'paired case loaded');
   const before=$('slide').value,commands=job.cmd.join('\n');
   $('analysisMode').click();
   check(analysisUI.visible&&!$('analysisPanel').hidden&&$('basicPanel').hidden,'analysis mode');
   check(!$('heatmap').hidden&&$('heatmap').width>0&&$('heatmap').height>0,'map dimensions');
   fits();
   const result=analysisUI.result(),{segments,layers,total}=result;
   check(total.seconds>0&&total.volume>0&&!total.nominal,'paired totals');
   check(segments.length===job.pts.length&&analysisUI.index===segments.length-1,'indices aligned');
   check($('heatTime').textContent!=='00:00:00'&&$('heatVolume').textContent.includes('mL'),'time and volume');
   const n=job.arcs[Math.floor(job.arcs.length/2)].layer;
   choose('heatLayer',n);
   check(segments[analysisUI.index].layer===n&&$('heatCommand').textContent===job.cmd[analysisUI.index],'layer selection');
   const target=job.arcs[0].start+3;
   choose('heatSegment',target);
   check(analysisUI.index===target&&segments[target].kind==='arc','bend location');
   $('heatOnly').click();
   check($('heatOnly').checked&&$('guideLine').querySelector('circle'),'isolate and locate');
   $('heatZoom').click();
   check(zoom>1,'single segment zoom');
   for(const key of ['gap','offset','overlap','overhang','delay','angle','feed','volume','seconds']){
     choose('heatMetric',key);
     check(!$('heatHigh').disabled&&$('heatMin').textContent!=='—','available '+key);
     $('heatHigh').click();
     const peak=segments[analysisUI.index][key];
     check(Number.isFinite(peak)&&segments.slice(1).every(s=>s.travel||s[key]===null||s[key]<=peak),'maximum '+key);
     $('heatLow').click();
     const low=segments[analysisUI.index][key];
     check(Number.isFinite(low)&&segments.slice(1).every(s=>s.travel||s[key]===null||s[key]>=low),'minimum '+key);
   }
   check(analysisUI.result()===result&&job.cmd.join('\n')===commands,'no recomputation or motion mutation');
   $('heatOnly').click();
   $('lang').click();
   check($('heatMetric').value==='seconds'&&$('heatMetric').selectedOptions[0].text==='Duration','translated metric');
   check($('analysisMode').textContent==='Preview'&&$('heatDetails').textContent.includes('Vertical gap'),'English mode');
   fits();
   const move=segments[Math.floor(segments.length*.4)],mid=move.time-move.seconds/2;
   $('heatZoom').click();
   $('timeRange').value=mid;$('timeRange').oninput();
   check(analysisUI.index===move.index&&Math.abs(analysisUI.elapsed-mid)<1e-5,'seek by feed time');
   $('play').click();check(active,'start timed replay');
   $('play').click();check(!active,'pause timed replay');
   analysisUI.seek(total.seconds);
   check(analysisUI.index===segments.length-1,'end of recording');
   $('play').click();check(active&&analysisUI.elapsed===0,'restart at zero');
   $('play').click();
   // Capture the generated Blob without writing a download during testing.
   const click=HTMLAnchorElement.prototype.click,create=URL.createObjectURL;
   let payload,name;
   try{
     HTMLAnchorElement.prototype.click=function(){name=this.download};
     URL.createObjectURL=b=>{payload=b;return create.call(URL,b)};
     $('exportAnalysis').click();
   }finally{
     URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;
   }
   check(name.endsWith('-analysis.csv')&&payload instanceof Blob,'CSV download');
   check((await payload.text())===pathAnalysisCSV(result),'all segments in exported CSV');
   $('analysisMode').click();
   check(!analysisUI.visible&&$('slide').value===before&&!$('basicPanel').hidden,'restore original view');
   $('analysisMode').click();
   load(samples[3],4,'unpaired.gcode');
   check(analysisUI.result()!==result&&analysisUI.result().total.nominal&&!$('heatEstimate').hidden,'missing table');
   const nominal=analysisUI.result().total.volume;
   await $('input').onchange({target:{files:[{name:'paired.csv',size:sampleFlow.length,text:async()=>sampleFlow}]}});
   check(!problem&&$('heatEstimate').hidden&&analysisUI.result().total.volume<nominal,'sidecar refresh');
   $('vase').click();
   check(analysisUI.result().layers.length===job.n-1,'spiral lap count');
   check(analysisUI.result().segments.length===job.pts.length,'new job data');
   $('analysisMode').click();$('lang').click();fits();
   document.body.dataset.test='passed';
   document.querySelector('h1').textContent='PASS '+count;
 }catch(e){
   document.body.dataset.test='failed';
   document.querySelector('h1').textContent='FAIL '+String(e.message);
 }
})();
