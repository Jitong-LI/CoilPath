// Inject before the viewer's closing script after setting
// globalThis.customFixtures={multi:..., layers:...} with the corresponding
// curves-multi.gcode and curves-layers.gcode strings from the Rhino run.
(async()=>{
 let count=0;
 function check(value,why){if(!value)throw Error(why);count++}
 function upload(text){
   return $('input').onchange({target:{files:[{name:'direct.gcode',size:text.length,text:async()=>text}]}});
 }
 const options=()=>Array.from($('heatMetric').options,o=>o.value);
 try{
   const {multi,layers}=globalThis.customFixtures;
   await upload(multi);
   check(!problem&&job.raw&&job.idles===2&&job.n===3,'raw load');
   check($('layer').textContent.includes('笔')&&$('sliceLabel').textContent.includes('笔'),'stroke labels');
   check($('heightLabel').textContent.includes('截面'),'bead height label');
   $('analysisMode').click();
   check(analysisUI.visible&&$('heatGroupLabel').textContent==='笔号','stroke analysis');
   check(!$('heatEstimate').hidden&&$('heatEstimate').textContent.includes('原始路径'),'raw estimate');
   const layered=['localH','gap','offset','overhang','delay','overlap'];
   for(const key of layered)check(!options().includes(key)&&!$('heat-'+key),key+' hidden');
   check(options().includes('volume')&&$('heatMetric').value==='volume','raw metric');
   $('heatLayer').value=2;$('heatLayer').onchange();
   $('heatOnly').click();
   check(job.layer[analysisUI.index]===2&&$('guideLine').querySelector('circle'),'select and isolate');
   $('lang').click();
   check($('heatGroupLabel').textContent==='Stroke'&&$('heatOnlyLabel').textContent==='Isolate stroke','English labels');
   $('compareAdd').click();
   const value=(key,i=0)=>$('compareRows').querySelector('tr[data-metric="'+key+'"]').querySelectorAll('td')[i].textContent;
   check(value('height')==='—'&&value('passes')==='—'&&value('strokes')==='3','raw comparison');
   const stored=job;
   await upload(multi.replace('; CUSTOM RAW','; CUSTOM LAYERS'));
   check(problem&&job===stored&&analysisUI.visible,'reject and keep previous');
   await upload(layers);
   check(!problem&&job.custom==='LAYERS'&&!job.raw,'layered load');
   for(const key of layered)check(options().includes(key)&&$('heat-'+key),key+' restored');
   $('compareAdd').click();
   check(value('height',1)==='2'&&value('passes',1)==='3','layered comparison');
   $('compareRows').querySelector('tr[data-metric="actions"] td button').click();
   check(job.raw&&job.n===3&&!options().includes('gap'),'restore raw candidate');
   $('lang').click();
   $('inclined').click();
   check(job.custom===null&&options().includes('gap')&&$('heatGroupLabel').textContent.includes('层'),'restore surface');
   check(document.body.scrollWidth<=innerWidth+1,'viewport');
   document.body.dataset.test='passed';document.querySelector('h1').textContent='PASS '+count;
 }catch(e){
   document.body.dataset.test='failed';document.querySelector('h1').textContent='FAIL '+String(e.message);
 }
})();
