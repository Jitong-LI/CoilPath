// CoilPath · Jitong-LI · https://github.com/Jitong-LI/CoilPath
// Feed only the viewer's validated parse/readFlow result into this adapter.
// Rebuild every command from numbers. Never splice source G-code into a job.
function bambuConvert(j,{model,material,scale},analyze=analyzePath){
  const say=(zh,en)=>typeof t==='function'?t(zh,en):en;
  const requireValue=(ok,zh,en)=>{if(!ok)throw new Error(say(zh,en))};
  const h2=model==='H2S',basic=material==='PLA Basic';
  requireValue((h2||model==='A1')&&(basic||material==='PLA Lite'),'请核对机型和材料。','Check the printer and filament.');
  requireValue(Number.isFinite(scale)&&scale>0,'无效的缩放比例。','Invalid scale.');
  requireValue(j.jobId&&!j.raw&&!j.idles&&j.feed>0&&j.feed<=6000,
    '需要单笔、分层且带作业编号的路径，速度不超过 6000 mm/min。','Use a single layered stroke with a job ID and a feed up to 6000 mm/min.');
  requireValue(!j.ramps||j.table?.length===j.arcs.length,
    '需要同次导出的斜升段 CSV。','Load the matching ramp CSV.');
  requireValue(!j.measured,'请关闭原材料截面实测值，重新导出。','Remove the material-specific area override and export again.');
  const bed=h2?[340,320,327.5]:[256,256,254],limit=h2?(basic?25:20):(basic?21:16);
  const h=j.h*scale,w=j.w*scale,v=j.feed/60;
  // Both 0.4 mm templates have a 0.08–0.28 pitch interval. Width is
  // deliberately limited to the single-wall presets covered by this add-on.
  const pitch=x=>x>=.08-1e-8&&x<=.28+1e-8;
  requireValue(pitch(h)&&w>=.35-1e-8&&w<=.6+1e-8,
    '调整缩放或重新切片，层高需 0.08–0.28 mm，线宽需 0.35–0.60 mm。','Rescale or reslice for a 0.08–0.28 mm layer and a 0.35–0.60 mm line.');
  const {segments,layers,total}=analyze(j);
  requireValue(!total.nominal&&layers.every(x=>pitch(x.localH*scale))&&layers.length>0,
    '请核对每层的层高和斜升表。','Check every layer height and the ramp table.');
  const P=j.pts,spiral=j.moves[1]==='spiral';
  const xyz=(i,k)=>P[i][k]*scale;
  const V=H=>H*(w-H)+Math.PI*H*H/4;
  const ePerVolume=.98/(Math.PI*.875**2);
  const first=k=>Math.max(1,layers[k].first);
  const kind=k=>j.moves[layers[k].last];
  // A spiral starts at the bed and immediately rises. Reconstruct the
  // bottom perimeter by reversing the linear XY interpolation at each
  // phase with the next lap, then close it at the original start point.
  const sample=(k,u,axis)=>{
    const a=first(k)-1,b=layers[k].last;
    const x=a+(b-a)*Math.min(1,Math.max(0,u)),i=Math.floor(x);
    return xyz(i,axis)+(xyz(Math.min(i+1,b),axis)-xyz(i,axis))*(x-i);
  };
  const base=[];
  if(spiral){
    const n=layers[0].last;
    requireValue(n>=3&&(layers.length>1&&kind(1)==='spiral'||Math.hypot(xyz(n,0),xyz(n,1))<1e-4),
      '首圈缺少可用于还原底圈的下一圈。','A second spiral lap is needed to reconstruct the base.');
    for(let i=0;i<=n;i++){
      const u=i/n;
      const point=[0,1].map(k=>{
        const x=xyz(i,k);
        return i===n||!i?0:(layers.length>1&&kind(1)==='spiral'?x-u*(sample(1,u,k)-x):x);
      });
      requireValue(Math.hypot(point[0]-xyz(i,0),point[1]-xyz(i,1))<=w*.75,
        '首圈偏移过大，无法可靠地还原贴床轮廓。','The first spiral shifts too far to form a supported base.');
      base.push([...point,0]);
    }
  }
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  const include=(x,y)=>{
    bounds[0]=Math.min(x,bounds[0]);bounds[1]=Math.min(y,bounds[1]);
    bounds[2]=Math.max(x,bounds[2]);bounds[3]=Math.max(y,bounds[3]);
  };
  for(const [x,y] of P)include(x*scale,y*scale);
  for(const [x,y] of base)include(x,y);
  const dx=(bed[0]-bounds[0]-bounds[2])/2,dy=(bed[1]-bounds[1]-bounds[3])/2;
  const bbox=bounds.map((x,k)=>x+(k%2?dy:dx)),height=h+xyz(P.length-1,2);
  // Reserve 5 mm from the edges, including the bead, for bed preparation.
  const margin=5+w/2;
  requireValue(bbox[0]>=margin&&bbox[1]>=margin&&bbox[2]<=bed[0]-margin&&bbox[3]<=bed[1]-margin&&height<=bed[2],
    '路径、线宽或结束抬升超出可用空间。','The path, bead or finishing lift exceeds usable space.');
  const lines=['; COILPATH_BEGIN','G90','G21','M83','M106 S0'];
  if(h2)lines.push('M106 P2 S0');
  let previous=null,filament=0,units=0,seconds=0,firstLayerSeconds=0,count=0;
  const num=x=>+x.toFixed(5);
  const position=p=>[num(p[0]+dx),num(p[1]+dy),num(p[2]+h)];
  const dist=(p,q)=>Math.hypot(...p.map((x,i)=>x-q[i]));
  const start=position([0,0,0]);
  lines.push('M204 S500','G0 Z'+num(h+2)+' F1200','G0 X'+start[0]+' Y'+start[1]+' F6000','G0 Z'+start[2]+' F600');
  previous=start;
  function layer(label,z,p){
    count++;
    if(count===2)firstLayerSeconds=seconds;
    lines.push('; CP_LAYER '+count+' '+label,'; CHANGE_LAYER','; Z_HEIGHT: '+num(z),
      '; LAYER_HEIGHT: '+num(p),'M73 L'+count,'; FEATURE: Outer wall','; LINE_WIDTH: '+num(w));
    if(count===2)lines.push('M106 S'+(h2?255:204));
  }
  let maxFlow=0;
  function deposit(p,volume){
    const q=position(p),ds=dist(previous,q);
    requireValue(ds>0&&q[2]>=previous[2]&&q[2]<=bed[2]&&volume>=0&&Number.isFinite(volume),
      '有重复点、下降段或异常挤出量，请检查路径。','Check for duplicate points, descending moves or invalid volume.');
    const flow=volume*v/ds;
    requireValue(flow<=limit+1e-6,'超过耗材体积流量上限，请降低速度。','Reduce the speed to stay within the filament flow limit.');
    maxFlow=Math.max(maxFlow,flow);
    // Use differences of rounded totals. Tiny arcs cannot accumulate an
    // extrusion bias and a valid zero in the ramp CSV remains zero.
    filament+=volume*ePerVolume;
    const next=Math.round(filament*1e7);
    lines.push('G1 X'+q[0]+' Y'+q[1]+' Z'+q[2]+' E'+((next-units)/1e7).toFixed(7)+' F'+num(j.feed));
    previous=q;units=next;seconds+=ds/v;
  }
  if(spiral){
    layer('BASE',h,h);
    for(let i=1;i<base.length;i++)deposit(base[i],dist(base[i-1],base[i])*V(h));
  }
  for(let k=0;k<layers.length;k++){
    const a=first(k),b=layers[k].last,local=layers[k].localH*scale,pass=kind(k);
    const settle=pass==='closed'&&k>0&&kind(k-1)==='spiral';
    layer(pass.toUpperCase(),h+xyz(b,2),local);
    let sum=0,len=0;
    for(let i=a;i<=b;i++){
      const s=segments[i],ds=s.length*scale;
      requireValue(s.feed===j.feed&&!s.travel&&s.nominalVolume>0&&s.volume>=0&&s.volume<=s.nominalVolume*1.00001,
        '挤出量或速度与导出参数不一致。','Extrusion or speed is inconsistent with the job.');
      // Transfer the dimensionless ramp reduction exactly once. The FDM
      // cross-section is a rounded rectangle even for an elliptical input.
      let ratio=s.volume/s.nominalVolume;
      if(spiral&&(k===0||settle||pass==='spiral'&&(j.easeSeam||j.adaptive))){
        const u=(i-a+.5)/(b-a+1);
        const lower=k?sample(k-1,u,2):0;
        const gap=(xyz(i-1,2)+xyz(i,2))/2-lower;
        ratio*=Math.min(1,Math.max(0,gap/local));
      }
      sum+=ds*V(local)*ratio;len+=ds;
      // Coalesce sub-nozzle samples without crossing a turn, ramp or
      // layer boundary. Keep all original arc/ramp endpoints and volume.
      if((s.kind==='arc'||s.kind==='ramp')&&i<b&&segments[i+1].kind===s.kind){
        if(len<.015)continue;
        // Absorb a short tail before changing move kind. Look ahead only
        // until either the next printable length or the arc endpoint.
        let tail=0;
        for(let r=i+1;r<=b&&segments[r].kind===s.kind&&tail<.0101;r++)tail+=segments[r].length*scale;
        if(tail<.0101)continue;
      }
      deposit(P[i].map(x=>x*scale),sum);
      sum=0;len=0;
    }
  }
  requireValue(units>0&&Number.isFinite(seconds),'无有效挤出。','Empty extrusion job.');
  lines.push('; COILPATH_END');
  return {model,material,body:lines.join('\n')+'\n',bbox,height,layerHeight:h,width:w,speed:v,layers:count,
    filament:units/1e7,seconds,firstLayerSeconds:firstLayerSeconds||seconds,name:'CoilPath',maxFlow};
}
if(typeof module!=='undefined'&&module.exports)module.exports={bambuConvert};
