// Keep machine files separate from the source displayed in the viewer.
// Lock conversion immediately when reading files, even if the import fails
// and the preview continues to show the previous job.
const bambuUI=(()=>{
 const model=$('bambuModel'),material=$('bambuMaterial'),percent=$('bambuScale');
 const check=$('bambuConvert'),fit=$('bambuFit'),status=$('bambuStatus');
 const result=$('bambuResult'),archive=$('bambu3mf'),gcode=$('bambuGcode');
 const options=()=>({model:model.value,material:material.value,scale:percent.valueAsNumber/100});
 const mm=n=>Number(n.toPrecision(5))+' mm';
 let state='loading',ready=null,conversionError='',downloadFailed=false;
 let minH,maxH,fitScale;
 function preset(){
   // Include the nominal first pass as well as all adaptive pitches.
   minH=maxH=job.h;
   for(const pitch of job.layerHeights||[]){
     minH=Math.min(minH,pitch);
     maxH=Math.max(maxH,pitch);
   }
   const highest=Math.min(.60/job.w,.28/maxH);
   fitScale=highest*job.w>=.35-1e-8&&highest*minH>=.08-1e-8?highest:0;
 }
 function blocked(){
   if(state==='loading')return t('正在读取路径…','Reading the path…');
   if(state!=='ready'||problem||!job)return t('导入失败，已停用转写。请重新导入路径或选择示例。','Import failed. Reopen a path or choose an example to enable conversion.');
   if(!fitScale)return t('没有同时满足层高与线宽限制的缩放比例。请调整层高或线宽后重新切片。','No scale fits both layer height and line width. Change either value and reslice.');
   const {scale}=options();
   if(!(scale>0&&Number.isFinite(scale)))return t('请输入大于 0 的缩放百分比。','Enter a scale percentage greater than zero.');
   if(job.idles)return t('当前路径分为多笔。请导入单笔连续路径。','This job has multiple strokes. Import one continuous path.');
   if(job.ramps&&!job.table)return t('请导入同次导出的 .flow.csv，保留斜升段流量补偿。','Import the matching .flow.csv to preserve ramp compensation.');
   return '';
 }
 function current(){
   const o=options();
   return ready&&ready.source===job&&ready.table===job.table&&ready.model===o.model&&
     ready.material===o.material&&ready.scale===o.scale&&!blocked();
 }
 function render(){
   const reason=blocked(),{scale}=options();
   const profile=globalThis.CoilPathBambuTemplates[model.value+'/'+material.value];
   const nozzle=profile.settings.nozzle_temperature[0],bed=profile.settings.textured_plate_temp[0];
   const warning=profile.slice.includes('bed_temperature_too_high_than_filament');
   $('bambuTemperature').textContent=model.value+' · '+t('请核对喷嘴 ','Check nozzle ')+nozzle+' °C'+
     t('、热床 ',' and bed ')+bed+' °C'+(warning?t(
       '。模板保留了热床温度偏高警告，请对照耗材建议温度复核。',
       '. The template retains a high bed temperature warning. Check the filament’s recommended range.'
     ):'');
   fit.disabled=state!=='ready'||!job||!!problem||!fitScale;
   check.disabled=!!reason;
   const valid=!fit.disabled&&scale>0&&Number.isFinite(scale);
   $('bambuDimensions').textContent=valid?[
     $('file').textContent,t('换算层高 ','Scaled layer height ')+
       (maxH-minH>1e-7?mm(minH*scale)+' – '+mm(maxH*scale):mm(job.h*scale)),
     t('线宽 ','Line width ')+mm(job.w*scale)
   ].join(' · '):'';
   status.textContent=reason||conversionError||(downloadFailed?t('无法下载，请检查浏览器的下载设置后重试。','Download failed. Check browser download settings and try again.'):'');
   const show=!!current();
   $('bambuDownloads').hidden=result.hidden=archive.disabled=gcode.disabled=!show;
   if(!show){result.textContent='';return}
   const p=ready.output,[x0,y0,x1,y1]=p.bbox;
   result.textContent=[
     p.model+' / '+p.material,t('层高 ','Layer height ')+mm(p.layerHeight),t('线宽 ','Width ')+mm(p.width),
     t('中心线 XY 范围 ','XY centerline span ')+mm(x1-x0)+' × '+mm(y1-y0),
     t('高度 ','Height ')+mm(p.height),t('原始截线层数 ','Source slices ')+job.n,
     t('转写路径段 / 走圈 ','Print passes / laps ')+p.layers,
     t('预计耗材 ','Est. filament ')+mm(p.filament),t('预计路径用时 ','Est. motion time ')+Math.ceil(p.seconds)+' s'
   ].join(' · ');
 }
 function clear(){
   ready=null;conversionError='';downloadFailed=false;
   render();
 }
 function source(next,newPath=false){
   state=next;
   if(newPath){preset();percent.value='100'}
   clear();
 }
 function convert(){
   clear();
   if(blocked())return;
   try{
     const settings=options(),output=bambuConvert(job,settings);
     const files=bambuPackage(output);
     ready={source:job,table:job.table,...settings,output,files};
   }catch(err){
     conversionError=err.message||t('转写失败，请检查路径和设置。','Conversion failed. Check the path and settings.');
   }
   render();
 }
 function download(pack){
   // Check again in case the browser restored a form value without an event.
   if(!current()){clear();return}
   const link=document.createElement('a');
   let url;
   try{
     const payload=pack?ready.files.archive:ready.files.gcode;
     url=URL.createObjectURL(new Blob([payload],{type:pack?'application/octet-stream':'text/plain;charset=utf-8'}));
     link.href=url;
     link.download=['CoilPath',ready.model,ready.material.replace(' ',''),percent.value+'pct',job.jobId||'path'].join('-')+
       (pack?'.gcode.3mf':'.gcode');
     document.body.append(link);link.click();
     downloadFailed=false;
   }catch{downloadFailed=true}
   finally{
     link.remove();
     if(url)setTimeout(()=>URL.revokeObjectURL(url),10000);
     render();
   }
 }
 for(const field of [model,material,percent])field.oninput=field.onchange=clear;
 fit.onclick=()=>{percent.value=Number((100*fitScale).toPrecision(12));clear()};
 check.onclick=convert;
 archive.onclick=()=>download(true);
 gcode.onclick=()=>download(false);
 return {source,labels(){if(conversionError)convert();else render()}};
})();
