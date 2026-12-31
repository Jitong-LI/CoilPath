// This controller shares the preview camera and movement indices. The analysis
// owns no machine settings, and a new motion or sidecar invalidates the cache.
const analysisUI=(()=>{
 const metrics={
   gap:['层间高差','Vertical gap','mm'],
   offset:['水平偏移','XY offset','mm'],
   overhang:['悬挑角','Overhang','°'],
   overlap:['截面重叠','Overlap','%'],
   delay:['层间时间','Layer delay','s'],
   angle:['方向变化','Heading Δ','°'],
   feed:['指令速度','Feed','mm/min'],
   localH:['局部层高','Layer height','mm'],
   targetPerMM:['单位长度挤出量','Volume / length','mm³/mm'],
   flow:['目标体积流量','Target flow','mL/min'],
   volume:['该段体积','Volume','mm³'],
   seconds:['该段用时','Duration','s']
 };
 const types={spiral:'螺旋',closed:'闭路',open:'开路',raw:'原始路径',join:'接续',rim:'沿口',arc:'圆弧',turn:'圆弧',ramp:'斜升',travel:'空移',position:'首点'};
 const layerOnly=new Set(['gap','offset','overhang','overlap','delay','localH']);
 let shownMetrics=[];
 const palette=['#24464b','#176962','#449477','#9dae58','#d0a23f','#dc762f','#c04324','#892821'];
 const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(4)).toString():'—';
 const clock=n=>{
   const s=Math.floor(n),m=Math.floor(s/60);
   return [Math.floor(m/60),m%60,s%60].map(x=>String(x).padStart(2,'0')).join(':');
 };
 const put=(id,value)=>{$(id).textContent=value};
 const metric=()=>$('heatMetric').value;
 const withUnit=(key,value)=>Number.isFinite(value)?fmt(value)+' '+metrics[key][2]:'—';
 let visible=false,cache,lastTable,source,priorView,index=1,elapsed=0,playingPath=false;
 let limits,byLayer,key='',projected,drawn=0,lastTime=0,detailIndex=-1;
 // Retain only validated source text and small summaries, never several jobs'
 // worth of meshes or spatial indices. Switching reuses the standard importer.
 const candidates=[];
 let motionText,flowText;
 function strategy(j){
   if(j.raw)return t('原始路径','Raw paths');
   if(j.custom)return j.easeSeam?t('自定义分层 + 缓和接缝','Custom + EaseSeam'):t('自定义分层','Custom layers');
   if(j.adaptive&&j.easeSeam)return t('自适应 + 缓和接缝','Adaptive + EaseSeam');
   if(j.adaptive)return t('自适应层高','Adaptive');
   return j.easeSeam?t('缓和接缝','EaseSeam'):t('固定层高','Fixed');
 }
 function snapshot(){
   const {segments,total,layers}=result();
   let peak=null,low=Infinity,high=-Infinity;
   for(const s of segments){
     if(!s.travel&&Number.isFinite(s.angle)&&(!peak||s.angle>peak.value))peak={value:s.angle,index:s.index};
   }
   for(const h of job.layerHeights||[]){
     low=Math.min(low,h);high=Math.max(high,h);
   }
   const seam=job.seams.length?job.seams.reduce((sum,s)=>sum+s.low,0):null;
   return {motion:motionText,flow:flowText,which:job.index,file:job.file,id:job.jobId,
     custom:job.custom,raw:job.raw,adaptive:job.adaptive,easeSeam:job.easeSeam,strokes:job.idles+1,passes:layers.length,
     seconds:total.seconds,volume:total.volume,nominal:total.nominal,travel:total.travel,peak,seam,low,high};
 }
 const matches=item=>item.motion===motionText&&item.flow===flowText;
 function openCandidate(item,atPeak=false){
   if(!matches(item))load(item.motion,item.which,item.file,item.flow);
   if(atPeak){
     $('heatMetric').value='angle';
     domain();select(item.peak.index);
   }
   c.parentElement.scrollIntoView({block:'start'});
 }
 function comparisons(){
   const saved=candidates.some(matches);
   put('currentStrategy',strategy(job));
   $('compareAdd').disabled=saved||!motionText;
   put('compareAdd',saved?t('已添加','Added'):t('加入对比','Add to compare'));
   put('compareShow',t('对比 ','Compare ')+candidates.length);
   $('compareShow').hidden=$('compareBoard').hidden=!candidates.length;
   const rows=$('compareRows');
   rows.replaceChildren();
   if(!candidates.length)return;
   const number=value=>Number(value.toFixed(4)).toString();
   const field=(id,caption,render)=>{
     const row=document.createElement('tr'),label=document.createElement('th');
     row.dataset.metric=id;label.scope='row';label.textContent=caption;row.append(label);
     candidates.forEach((item,i)=>{
       const cell=document.createElement(id==='name'?'th':'td');
       if(id==='name')cell.scope='col';
       if(matches(item))cell.className='chosen';
       const text=render(item,cell,i);
       if(text!==undefined)cell.textContent=text;
       row.append(cell);
     });
     rows.append(row);
   };
   const button=(cell,title,action)=>{
     const b=document.createElement('button');
     b.textContent=title;b.onclick=action;cell.append(b);return b;
   };
   field('name',t('方案','Toolpath'),(item,cell,i)=>{
     const name=document.createElement('span'),id=document.createElement('span');
     name.className='name';name.textContent=(i+1)+' · '+(item.file||$(names[item.which]).textContent);
     id.className='source';id.title=item.id||'';
     id.textContent=item.id?'ID '+item.id.slice(0,8)+'…'+item.id.slice(-6):t('旧版无编号','Legacy, no ID');
     cell.append(name,id);
   });
   field('strategy',t('切片策略','Strategy'),strategy);
   field('height',t('层高范围','Layer height')+' · mm',item=>{
     if(item.raw)return '—';
     const a=number(item.low),b=number(item.high);
     return a===b?a:a+' – '+b;
   });
   field('passes',t('路径层数','Pass layers'),item=>item.raw?'—':item.passes);
   field('strokes',t('笔数','Strokes'),item=>item.strokes);
   field('travel',t('空移','Travel')+' · mm',item=>number(item.travel));
   field('seconds',t('估计用时','Est. time')+' · s',item=>number(item.seconds));
   field('volume',t('预计挤出量','Est. volume')+' · mL',(item,cell)=>{
     if(item.nominal)cell.classList.add('unpaired');
     return number(item.volume/1000)+(item.nominal?t(' · 缺表估算',' · No ramp table'):'');
   });
   field('seam',t('平接低间距','Tight seam')+' · mm',item=>item.seam===null?'—':number(item.seam));
   field('angle',t('最大偏转','Max heading Δ'),(item,cell)=>{
     if(!item.peak)return '—';
     const b=button(cell,number(item.peak.value)+'°',()=>openCandidate(item,true));
     b.className='peak';b.title=t('定位至段号 ','Go to segment ')+item.peak.index;
   });
   field('actions',t('操作','Actions'),(item,cell,i)=>{
     const current=matches(item);
     button(cell,current?t('当前','Current'):t('查看','View'),()=>openCandidate(item)).disabled=current;
     button(cell,t('移除','Remove'),()=>{candidates.splice(i,1);comparisons()});
   });
 }
 function result(){
   if(!cache || source!==job || lastTable!==job.table){
     const r=analyzePath(job);
     cache=r;source=job;lastTable=job.table;
     byLayer=new Map(r.layers.map(l=>[l.layer,l]));
     key='';detailIndex=-1;
   }
   return cache;
 }
 function domain(){
   const name=metric(),a=cache.segments;
   let low=-1,high=-1;
   for(let i=1;i<a.length;i++){
     const v=a[i][name];if(a[i].travel||!Number.isFinite(v))continue;
     if(low<0||a[low][name]>v)low=i;
     if(high<0||a[high][name]<v)high=i;
   }
   const lo=a[low]?.[name],hi=a[high]?.[name];
   limits={lo,hi,low,high};
   put('heatMin',withUnit(name,lo));put('heatMax',withUnit(name,hi));
   $('heatScale').style.background=low<0?'#acaaa2':lo===hi?palette[0]:'linear-gradient(to right,'+palette.join(',')+')';
   $('heatLow').disabled=$('heatHigh').disabled=low<0;
   put('heatLegendNote',low<0?t('没有可比的挤出段','No comparable print segments'):
     t('全件范围 · 灰色无参考 · 蓝色空移','Job range · Gray unavailable · Blue travel'));
   key='';detailIndex=-1;
 }
 function labels(){
   put('analysisMode',visible?t('返回预览','Preview'):t('路径分析','Analyze path'));
   $('compareBoard').hidden=true;
   if(!visible)return;
   const {segments,layers,total}=cache;
   shownMetrics=Object.keys(metrics).filter(k=>!job.raw||!layerOnly.has(k));
   const selected=shownMetrics.includes(metric())?metric():job.raw?'volume':'gap';
   $('heatMetric').replaceChildren(...shownMetrics.map(k=>new Option(t(...metrics[k]),k)));
   $('heatMetric').value=selected;
   $('heatDetails').replaceChildren();
   for(const k of shownMetrics){
     const cell=document.createElement('div'),label=document.createElement('dt'),value=document.createElement('dd');
     label.textContent=t(...metrics[k]);value.id='heat-'+k;
     cell.append(label,value);$('heatDetails').append(cell);
   }
   put('heatPrint',fmt(total.print/1000)+' m');
   put('heatTravel',fmt(total.travel)+' mm');
   put('heatTime',clock(total.seconds));
   put('heatVolume',fmt(total.volume/1000)+' mL');
   put('heatLayersLabel',job.raw?t('路径笔数','Strokes'):t('路径层数','Pass layers'));
   put('heatOnlyLabel',job.raw?t('仅看此笔','Isolate stroke'):t('仅看此层','Isolate layer'));
   put('heatGroupLabel',job.raw?t('笔号','Stroke'):t('层号 / 圈号','Layer / turn'));
   put('heatLayers',layers.length);put('heatCount',(segments.length-1).toLocaleString());
   $('heatEstimate').hidden=!total.nominal&&!job.raw;
   put('heatEstimate',job.raw?t('按输入顺序分笔。体积按截面估算，原始路径不计算层间指标。','Strokes follow input order. Volume uses bead area. Layer metrics are unavailable for raw paths.'):t('挤出量按名义截面估算，未计入斜升段补偿。','Nominal volume only. Ramp compensation is not included.'));
   $('heatLayer').max=layers.at(-1).layer;
   $('heatSegment').max=segments.length-1;
   $('timeRange').max=total.seconds;
   $('timeRate').setAttribute('aria-label',t('回放倍率','Playback speed'));
   $('timeRange').setAttribute('aria-label',t('指令用时','Commanded time'));
   domain();comparisons();
 }
 function refresh(){
   const s=cache.segments[index];
   $('timeRange').value=elapsed;
   put('progress',clock(elapsed));
   if(detailIndex===index)return;
   detailIndex=index;
   const l=byLayer.get(s.layer);
   $('heatLayer').value=s.layer;$('heatSegment').value=index;
   put('heatLayerInfo',(job.raw?t('本笔 ','Stroke '):t('本层 ','Layer '))+fmt(l.print)+' mm · '+fmt(l.seconds)+' s · '+fmt(l.volume/1000)+' mL');
   const kind=String(s.kind).toLowerCase();
   put('heatSegmentInfo',t(types[kind]||s.kind,kind)+' · '+fmt(s.length)+' mm');
   put('heatValue',withUnit(metric(),s[metric()]));
   for(const k of shownMetrics)put('heat-'+k,withUnit(k,s[k]));
   put('heatCommand',job.cmd[index]);
 }
 function mode(on){
   pause();
   if(on&&!visible)priorView={angle,tilt,zoom,focus,inspecting,slide:$('slide').value};
   if(on){
     try{result()}
     catch(err){
       $('error').textContent=t('无法完成路径分析，请核对输入。','Could not analyze these moves. Verify the input.');
       on=false;
     }
   }
   visible=on;
   $('analysisMode').setAttribute('aria-pressed',String(on));
   $('analysisPanel').hidden=$('timeRange').hidden=$('timeRate').hidden=$('heatmap').hidden=!on;
   $('basicPanel').hidden=$('slide').hidden=$('toggle').hidden=on;
   c.parentElement.classList.toggle('analyzing',on);
   $('slide').parentElement.classList.toggle('timed',on);
   if(on){
     index=Math.max(1,+$('slide').value-1);
     elapsed=cache.segments[index].time;playingPath=false;
   }
   labels();
   if(!on&&priorView){
     ({angle,tilt,zoom,focus,inspecting}=priorView);
     $('slide').value=priorView.slide;priorView=null;buttons();paint();
   }else reset();
 }
 function changedJob(sidecar=false,text,flow){
   if(!sidecar)motionText=text;
   flowText=flow;
   cache=source=lastTable=byLayer=projected=null;key='';
   if(visible){
     if(!sidecar){$('heatOnly').checked=false;priorView=null}
     mode(true);
   }
 }
 function select(i){
   if(!visible)mode(true);
   if(!visible)return;
   pause();
   index=Math.max(1,Math.min(cache.segments.length-1,Math.round(i)||1));
   elapsed=cache.segments[index].time;playingPath=false;
   $('slide').value=index+1;
   detailIndex=-1;
   if(zoom>1)reset();else paint();
 }
 function seek(seconds){
   const rows=cache.segments;
   elapsed=Math.max(0,Math.min(seconds,cache.total.seconds));
   let i=1,j=rows.length-1;
   while(i<j){
     const m=Math.floor((i+j)/2);
     if(rows[m].time<elapsed)i=m+1;else j=m;
   }
   index=i;playingPath=true;$('slide').value=i+1;
   paint();
 }
 function start(){
   if(zoom>1)reset();
   if(elapsed>=cache.total.seconds-1e-7)seek(0);
   lastTime=performance.now();
 }
 function tick(now){
   const dt=Math.max(0,now-lastTime)*parseFloat($('timeRate').value)/1000;
   lastTime=now;seek(elapsed+dt);
   return elapsed<cache.total.seconds;
 }
 // One projection per camera or field change. On timed playback only append
 // newly completed lines. The cursor interpolates within the current command.
 function draw({W,H,dpr,scale,sx,sy,tx,ty,tz}){
   refresh();
   const heat=$('heatmap'),ctx=heat.getContext('2d'),a=cache.segments,s=a[index];
   const isolated=$('heatOnly').checked,layer=byLayer.get(s.layer),name=metric();
   const first=isolated?Math.max(1,layer.first):1,last=isolated?layer.last:a.length-1;
   const next=[W,H,dpr,scale,sx,sy,tx,ty,tz,...focus,first,last,name].join(' ');
   const stop=playingPath?Math.min(last,index-(elapsed<s.time?1:0)):last;
   if(key!==next || drawn>stop){
     const stale=key!==next;
     key=next;drawn=first-1;
     heat.width=Math.round(W*dpr);heat.height=Math.round(H*dpr);
     ctx.setTransform(dpr,0,0,dpr,0,0);
     ctx.lineCap='round';ctx.lineJoin='round';
     ctx.lineWidth=isolated?3.4:Math.max(1.5,Math.min(5,scale*job.h*.82));
     if(stale){
       if(!projected || projected.length!==2*a.length)projected=new Float32Array(2*a.length);
       for(let i=first-1;i<=last;i++){
         const p=job.pts[i],x=p[0]-focus[0],y=p[1]-focus[1],z=p[2]-focus[2];
         projected[2*i]=W/2+scale*(x*sx+y*sy);
         projected[2*i+1]=H/2-scale*(x*tx+y*ty+z*tz);
       }
     }
   }
   const p=projected;
   let ink;
   for(let i=drawn+1;i<=stop;i++){
     const v=a[i][name];
     const f=limits.hi>limits.lo?(v-limits.lo)/(limits.hi-limits.lo):0;
     const color=a[i].travel?'#247ab8':!Number.isFinite(v)?'#a09e95':palette[Math.round(f*(palette.length-1))];
     if(ink!==color){
       if(ink)ctx.stroke();
       ink=ctx.strokeStyle=color;
       ctx.beginPath();ctx.moveTo(p[2*i-2],p[2*i-1]);
     }
     ctx.lineTo(p[2*i],p[2*i+1]);
   }
   if(ink)ctx.stroke();
   drawn=stop;
   const f=playingPath&&s.seconds>0?Math.max(0,Math.min(1,1-(s.time-elapsed)/s.seconds)):1;
   const x=p[2*index-2],y=p[2*index-1],u=x+(p[2*index]-x)*f,v=y+(p[2*index+1]-y)*f;
   const mark=(tag,attrs)=>{
     const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
     for(const [k,w] of Object.entries(attrs))el.setAttribute(k,w);
     $('guideLine').append(el);
   };
   mark('line',{x1:x,y1:y,x2:u,y2:v,stroke:'#1b302e','stroke-width':6,'stroke-linecap':'round'});
   mark('line',{x1:x,y1:y,x2:u,y2:v,stroke:'#fff','stroke-width':2});
   mark('circle',{cx:u,cy:v,r:5,fill:'#fff',stroke:'#102927','stroke-width':2.5});
 }
 function bind(){
   $('analysisMode').onclick=()=>mode(!visible);
   $('compareShow').onclick=()=>$('compareBoard').scrollIntoView({block:'start'});
   $('compareBack').onclick=()=>c.parentElement.scrollIntoView({block:'start'});
   $('compareAdd').onclick=()=>{
     if(!visible||!motionText||candidates.some(matches))return;
     candidates.push(snapshot());comparisons();
     const scroller=$('compareRows').closest('.scroller');
     scroller.scrollLeft=scroller.scrollWidth;
     $('compareShow').click();
   };
   $('heatMetric').onchange=()=>{domain();paint()};
   $('heatOnly').onchange=paint;
   $('heatLow').onclick=()=>select(limits.low);
   $('heatHigh').onclick=()=>select(limits.high);
   $('heatLayer').onchange=()=>{
     const n=Math.min(+$('heatLayer').max,Math.max(1,Math.round(+$('heatLayer').value)));
     select(byLayer.get(n)?.first||1);
   };
   $('heatSegment').onchange=()=>select(+$('heatSegment').value);
   $('heatZoom').onclick=()=>{
     pause();
     const p=job.pts[index-1],q=job.pts[index];
     focus=p.map((x,i)=>(x+q[i])/2);
     angle=Math.atan2(q[1]-p[1],q[0]-p[0])+.11;tilt=.29;
     zoom=Math.max(1,.77*(Math.max(...job.span)+job.w)/Math.max(job.w*4,job.h*5,1.6*norm(sub(q,p))));
     paint();
   };
   for(const id of ['heatSegment','heatLayer'])$(id).onfocus=pause;
   $('timeRange').oninput=()=>{const when=+$('timeRange').value;pause();if(zoom>1)reset();seek(when)};
   $('exportAnalysis').onclick=()=>download(false);
   $('exportExtrusion').onclick=()=>download(true);
   function download(extended){
     const csv=extended?pathAnalysisCSV(result(),true):pathAnalysisCSV(result());
     const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
     const link=document.createElement('a');
     link.href=href;link.download='CoilPath-'+(job.jobId||'legacy')+(extended?'-extrusion.csv':'-analysis.csv');
     document.body.append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(href),10000);
   };
 }
 return {get visible(){return visible},get index(){return index},get elapsed(){return elapsed},
   bind,result,labels,changedJob,draw,select,seek,start,tick};
})();
