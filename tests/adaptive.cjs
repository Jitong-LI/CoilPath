// Node 18+. node tests/adaptive.cjs [directory of Rhino candidate exports]
// No Rhino or browser needed here. All fixtures and mutations stay in memory.
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim();
const root=path.resolve(__dirname,'..'), html=read(path.join(root,'src/viewer.html'));
function extract(a,b){
  const i=html.indexOf(a),k=html.indexOf(b,i);
  assert(i>=0&&k>i,a);
  return html.slice(i,k);
}
let vertices;
const {parse,readFlow,analyzePath,pathAnalysisCSV,draw}=new Function('gl',
  '"use strict";let job;'+extract('const sub=', 'let program,')+
  extract('function verify(', 'function paint(')+read(path.join(root,'src/analysis.js'))+
  'return {parse,readFlow,analyzePath,pathAnalysisCSV,draw(j){job=j;geometry()}}'
)({bufferData(_,v){vertices=v}});
function close(actual,expected,tolerance=1e-7){
  assert(Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance,
    'Expected '+expected+' ± '+tolerance+', got '+actual);
}
const shape=(p,w,h)=>p===0?Math.PI*w*h/4:p===1?w*h-(1-Math.PI/4)*h*h:w*h;
const z=[0,2,4.5,6,8,10,12,14,16,18];
// Vary the second and third turns of a small square helix. The measured
// area is deliberately different from every nominal geometric footprint.
function helix(profile=1,heights=z){
  const rows=['; CoilPath 0.5.0 | XYZ MOTION ONLY | no extrusion or homing',
    '; H=2 W=4 slices='+heights.length+' | mm','; STRATEGY ADAPTIVE=1 EASE=0',
    '; LAYER_Z '+heights.join(' '),
    '; FLOW EFFECTIVE_MM2=7.8 MEASURED_MM2=7.8 GAIN=0.5 MAX_ML_MIN=8 FEED_MM_MIN=800',
    '; ORIGIN_MM X=0 Y=0 Z=1'];
  if(profile)rows.push('; PROFILE '+profile);
  rows.push('; JOB '+'1'.repeat(32)+' POINTS='+(1+(heights.length-1)*4)+' RAMPS=0',
    'G21','G90','; START','G1 X0 Y0 Z0 F1500');
  for(let i=1;i<heights.length;i++){
    rows.push('; LAYER '+i+'  SPIRAL  PATH '+i);
    const pitch=heights[i]-heights[i-1];
    for(const [j,[x,y]] of [[10,0],[10,10],[0,10],[0,0]].entries())
      rows.push('G1 X'+x+' Y'+y+' Z'+(heights[i-1]+(j+1)*pitch/4)+' F800');
  }
  return rows.concat('; END | strokes=1').join('\n');
}
function checkThickness(j,r){
  vertices=null;
  draw(j);
  assert(j.mesh&&vertices&&vertices.every(Number.isFinite));
  const n=j.stride/2-1;
  for(const l of r.layers){
    const i=Math.floor((l.first+l.last)/2);
    if(r.segments[i].kind!=='spiral')continue;
    const ring=t=>{
      const p=6*(j.pts.length+(i-1)*j.stride+2*t+1);
      return Array.from(vertices.subarray(p,p+3));
    };
    // The two samples share a side coordinate, even for a rounded rectangle.
    const a=ring(n===14?0:n/4),b=ring(n===14?6:n*3/4);
    close(Math.hypot(...a.map((x,k)=>x-b[k])),l.localH,.0002);
  }
  vertices=null;
}
function audit(name,motion,csv,mesh){
  const j=parse(motion), plan=motion.match(/^; LAYER_Z (.+)$/m)[1].split(' ').map(Number);
  assert.deepEqual(j.layerZ,plan);
  const raw=csv?csv.split('\n').slice(1).map(row=>row.split(',').map(Number)):[];
  assert.equal(j.ramps,raw.length);
  if(csv){
    const before=analyzePath(j);
    assert(before.total.nominal&&before.total.nominalVolume===before.total.volume);
    j.table=readFlow(csv,j);
  }
  const r=analyzePath(j), rows=pathAnalysisCSV(r).trim().split('\r\n');
  assert.equal(r.total.nominal,false);
  assert.equal(r.layers.length,j.layerHeights.length);
  assert.equal(rows.length,j.pts.length+1);
  assert.equal(rows[0].split(',').length,21);
  assert.equal(rows[0].split(',').slice(17).join(','),'local_h_mm,effective_mm2,target_mm3_per_mm,target_ml_min');
  const area0=shape(j.profile,j.w,j.h);
  let ramps=0,sum=0,nominal=0,peak=0;
  for(const [i,s] of r.segments.entries()){
    const l=s.layer,h=s.kind==='spiral'?plan[l]-plan[l-1]:j.h;
    const area=j.area*shape(j.profile,j.w,h)/area0;
    const ds=i?Math.hypot(...j.pts[i].map((v,k)=>v-j.pts[i-1][k])):0;
    const ramp=s.kind==='ramp'?raw[ramps++]:null;
    const perMM=ramp?ramp[15]:(s.travel||!i?0:area);
    const flow=ramp?ramp[14]:perMM*s.feed/1000;
    const volume=ramp?ramp[16]:perMM*ds;
    close(j.layerHeights[l-1],h);close(r.layers[l-1].localH,h);
    close(s.localH,h);close(s.area,area);close(s.targetPerMM,perMM);
    close(s.flow,flow);close(s.volume,volume);
    const exported=rows[i+1].split(',');
    assert.equal(exported.length,21);
    assert.equal(+exported[0],i);close(+exported[8],volume);
    [h,area,perMM,flow].forEach((value,k)=>close(+exported[k+17],value));
    peak=Math.max(peak,flow);sum+=volume;nominal+=s.travel?0:area*ds;
  }
  assert.equal(ramps,j.ramps);
  close(r.total.volume,sum,2e-6);close(r.total.nominalVolume,nominal,2e-6);
  if(j.cap)assert(peak<=j.cap+1e-6);
  if(mesh)checkThickness(j,r);
  console.log('PASS',name,j.pts.length,'moves',sum.toFixed(4),'mm3',peak.toFixed(5),'mL/min peak');
  return j;
}
for(const profile of [0,1,2])audit('measured profile '+profile,helix(profile),null,true);
// Pure rectangle: aligned XY, two different heights. Intersect the Z intervals
// analytically; a single thickness for both layers gives a different answer.
const rect=analyzePath(parse(helix(2)));
const s=rect.segments[5];
assert(s.gap>2&&s.gap<2.25);
close(s.overlap,100*(2.25-s.gap)/2.5);

let rejected=0;
function reject(input,source){
  assert.notEqual(input,source,'Mutation changed nothing');
  assert.throws(()=>parse(input),/point/);rejected++;
}
const sample=helix();
for(const changed of [
  sample.replace(/^; STRATEGY .*\n/m,''),sample.replace(/^; LAYER_Z .*\n/m,''),
  sample.replace(/^; LAYER_Z .*$/m,'$&\n$&'),sample.replace(/4\.5 6/,'6'),
  sample.replace(/4\.5 6/,'NaN 6'),sample.replace('LAYER_Z 0','LAYER_Z 1'),
  sample.replace('ADAPTIVE=1','ADAPTIVE=0'),sample.replace('EASE=0','EASE=1'),
  sample.replace('ADAPTIVE=1','ADAPTIVE=2'),sample.replace('Z2.625','Z2.7'),
  sample.replace('MAX_ML_MIN=8','MAX_ML_MIN=7'),sample.replace('MEASURED_MM2=7.8','MEASURED_MM2=7.2'),
  sample.replace('W=4','W=2.4'),sample.replace('4.5 6','4.4 6'),
  helix(1,[0,2,4.51,6,8,10,12,14,16,18]),helix(1,[0,2,3.49,5.5,8,10,12,14,16,18]),
  helix(1,[0,1.9,4,6,8,10,12,14,16,18]),helix(1,[0,2,4,6,8,10.1,12,14,16,18]),
  helix(1,[0,2,4,6,8,10,12,14,16,18.1]),helix(1,[0,2,4,6,8,10,12])
])reject(changed,sample);
const fixed=parse(read(path.join(root,'examples','VaseMotion.gcode.txt')));
assert.equal(fixed.strategy,null);assert.equal(fixed.layerZ,null);
assert(fixed.layerHeights.every(h=>h===fixed.h));
assert.equal(pathAnalysisCSV(analyzePath(fixed),true).split('\r\n')[0].split(',').length,21);

for(const folder of process.argv.slice(2)){
  for(const name of ['adaptive-inclined','ease-inclined','adaptive-vase','ease-original','adaptive-original','adaptive-ease-original']){
    const base=path.join(folder,name),motion=read(base+'.gcode');
    const csv=name==='adaptive-vase'?null:read(base+'.flow.csv');
    const j=audit(name,motion,csv,name==='adaptive-vase'||name==='adaptive-ease-original');
    assert.equal(j.adaptive,name.includes('adaptive'));
    assert.equal(j.easeSeam,name.includes('ease'));
    const spread=Math.max(...j.layerHeights)-Math.min(...j.layerHeights);
    if(j.adaptive&&!name.includes('inclined'))assert(spread>.01*j.h);
    else assert(spread<.0001);
    if(name!=='adaptive-vase'){
      assert.equal(j.seams.length,1);
      const seam=j.seams[0],fraction=seam.low/seam.loop;
      assert(j.easeSeam?fraction>0&&fraction<.25:fraction>.45&&fraction<.55);
    }
    if(name==='ease-inclined'){
      reject(motion.replace('ADAPTIVE=0 EASE=1','ADAPTIVE=1 EASE=0'),motion);
      reject(motion.replace(/^; STRATEGY .*\n; LAYER_Z .*\n/m,''),motion);
      reject(motion.replace(/^; SEAM_CHECK .*\n/m,''),motion);
      assert.throws(()=>readFlow(read(path.join(folder,'adaptive-inclined.flow.csv')),j),/flow/);
    }
  }
}
console.log('PASS',rejected,'corrupt schedules, locked tail, unequal sections, local mesh heights and CSV');
