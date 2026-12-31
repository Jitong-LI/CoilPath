// Node 18+. node tests/custom.cjs [directory with curves-*.gcode Rhino exports]
// No file is changed. The directed source vertices mirror the Rhino fixture.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim();
const root=path.resolve(__dirname,'..'),html=read(path.join(root,'src/viewer.html'));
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
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-7,'Expected '+expected+', got '+actual);
const ds=(a,b)=>Math.sqrt(a.reduce((v,x,k)=>v+(x-b[k])**2,0));
const strokeLength=points=>points.slice(1).reduce((v,p,k)=>v+ds(p,points[k]),0);
const raw=[[70,-5,8],[45,-5,8],[45,-5,21],[42,9,10],[49,2,3],[55,2,3],[64,2,3]];
const cross=[[0,0,0],[16,16,0],[0,16,0],[16,0,0],[0,0,0]];
const multi=[raw,[raw.at(-1),[78,-16,-3],[65,-19,-11]],[[80,20,3],[58,17,6]]];
const missing=['gap','offset','overhang','overlap','delay','localH'];
function auditRaw(name,source,strokes){
  const j=parse(source), r=analyzePath(j);
  assert(j.raw&&r.raw&&j.kind==='RAW'&&j.custom==='RAW');
  assert.equal(j.n,strokes.length);assert.equal(j.n,j.idles+1);
  assert.equal(j.seams.length+j.arcs.length+j.ramps,0);
  assert.equal(j.layerZ,null);assert.equal(j.layerHeights,null);
  assert.equal(j.strategy,null);assert.equal(r.layers.length,j.n);
  assert.deepEqual(j.origin,strokes[0][0]);
  const expected=strokes.map(run=>run.map(p=>p.map((x,k)=>x-j.origin[k])));
  const points=[[j.pts[0]]];
  let travel=0,seconds=0;
  for(const [i,s] of r.segments.entries()){
    const length=i?ds(j.pts[i-1],j.pts[i]):0;
    seconds+=60*length/Number(j.cmd[i].split(' F')[1]);
    close(s.time,seconds);
    for(const field of missing)assert.equal(s[field],null,field+' unavailable on raw paths');
    assert.equal(s.layer,j.layer[i]);
    if(!i||s.travel){
      close(s.volume,0);close(s.targetPerMM,0);close(s.flow,0);
      travel+=length;
      if(i&&!j.jump[i+1])points.push([j.pts[i]]);
    }else{
      assert.equal(s.kind,'raw');points.at(-1).push(j.pts[i]);
      close(s.volume,j.area*length);close(s.targetPerMM,j.area);close(s.flow,s.feed*j.area/1000);
    }
  }
  assert.deepEqual(points,expected,'Stroke order, direction and all vertices');
  const print=strokes.reduce((a,s)=>a+strokeLength(s),0);
  close(r.total.print,print);close(r.total.travel,travel);
  close(r.total.volume,j.area*print);close(r.total.seconds,seconds);
  for(const [i,l] of r.layers.entries()){
    assert.equal(l.localH,null);close(l.print,strokeLength(strokes[i]));
  }
  const csv=pathAnalysisCSV(r,true).trim().split('\r\n').map(row=>row.split(','));
  const keys=csv.shift();
  assert.equal(keys[1],'stroke');assert.equal(csv.length,j.pts.length);
  for(const [i,row] of csv.entries()){
    assert.equal(+row[1],j.layer[i]);
    for(const k of [11,12,13,14,15,17])assert.equal(row[k],'',keys[k]);
    close(+row[8],r.segments[i].volume);close(+row[18],j.area);
  }
  const before=JSON.stringify(j.pts);
  draw(j);
  assert(vertices&&vertices.every(Number.isFinite)&&j.mesh);
  assert.equal(JSON.stringify(j.pts),before);
  assert.equal(j.chunks.filter(c=>c[2]).length,j.idles);
  console.log('PASS',name,j.n,'strokes',j.idles,'travels',print.toFixed(4),'mm printed');
  return j;
}
function auditLayers(name,source,mixed){
  const j=parse(source), r=analyzePath(j);
  assert(!j.raw&&!r.raw&&j.custom==='LAYERS'&&j.idles===0);
  assert.equal(j.n,mixed?4:3);
  assert(r.layers.every(l=>l.localH===2));
  assert.equal(j.arcs.length,0);assert.equal(j.ramps,0);
  assert.equal(pathAnalysisCSV(r).split(',')[1],'layer');
  if(mixed){
    assert.equal(j.kind,'MIXED');
    assert.deepEqual(r.layers.map(l=>j.moves[l.last]),['spiral','spiral','closed','open']);
    assert.equal(j.seams.length,1);
  }else{
    assert.equal(j.kind,'OPEN');
    assert.deepEqual(r.layers.map(l=>j.pts[l.last]),[[40,0,0],[0,0,2],[40,0,4]]);
    close(r.total.print,124);close(r.total.volume,124*j.area);
    for(const s of r.segments.filter(s=>s.kind==='open'&&s.layer>1)){
      close(s.offset,0);close(s.gap,2);close(s.overhang,0);
    }
  }
  console.log('PASS',name,j.kind,j.n,'layers');
}
function fixture(mode,n,strokes,body){
  const lines=body.trim().split('\n'), count=lines.filter(s=>s.startsWith('G1 ')).length+1;
  return ['; CoilPath 0.6.0 | XYZ MOTION ONLY | no extrusion or homing',
    '; H=2 W=4 slices='+n+' | mm','; CUSTOM '+mode,
    '; FLOW EFFECTIVE_MM2=7.31 MEASURED_MM2=7.31 GAIN=0.5 MAX_ML_MIN=0 FEED_MM_MIN=900',
    '; ORIGIN_MM X=0 Y=0 Z=0','; JOB '+'3'.repeat(32)+' POINTS='+count+' RAMPS=0',
    'G21','G90','; START','G1 X0 Y0 Z0 F1500',...lines,'; END | strokes='+strokes].join('\n');
}
const layered=fixture('LAYERS',3,1,`
; LAYER 1  OPEN  PATH 1
G1 X40 Y0 Z0 F900
; LAYER 2  OPEN  PATH 2
; JOIN
G1 X40 Y0 Z2 F900
G1 X0 Y0 Z2 F900
; LAYER 3  OPEN  PATH 3
; JOIN
G1 X0 Y0 Z4 F900
G1 X40 Y0 Z4 F900`);
const free=fixture('RAW',4,4,`
; LAYER 1  RAW  PATH 1
G1 X0 Y1 Z5 F900
G1 X1 Y2 Z-1 F900
; LAYER 2  RAW  PATH 2
; TRAVEL | disengage material externally
G1 X1 Y2 Z0 F1500
G1 X1 Y2 Z1 F1500
G1 X1 Y2 Z-1 F1500
; RESUME
G1 X1 Y3 Z-8 F900
; LAYER 3  RAW  PATH 3
; TRAVEL | disengage material externally
G1 X1 Y3 Z6 F1500
; RESUME
G1 X1 Y3 Z1 F900
; LAYER 4  RAW  PATH 4
; TRAVEL | disengage material externally
G1 X1 Y3 Z3 F1500
G1 X8 Y4 Z3 F1500
G1 X8 Y4 Z0 F1500
; RESUME
G1 X8 Y4 Z-5 F900`);
const freeJob=auditRaw('free',free,[[[0,0,0],[0,1,5],[1,2,-1]],[[1,2,-1],[1,3,-8]],
  [[1,3,6],[1,3,1]],[[8,4,0],[8,4,-5]]]);
auditLayers('layered',layered,false);
assert.throws(()=>readFlow(read(path.join(root,'examples','InclinedMotion.flow.csv')),freeJob),/flow/);
let rejected=0;
function reject(source,...changes){
  for(const [from,to] of changes){
    const altered=source.replace(from,to);
    assert.notEqual(altered,source);
    assert.throws(()=>parse(altered),/point/);rejected++;
  }
}
reject(free,
  ['; CUSTOM RAW\n',''],['; CUSTOM RAW','; CUSTOM LAYERS'],['; CUSTOM RAW','; CUSTOM RAW\n; CUSTOM RAW'],
  ['; CUSTOM RAW','; CUSTOM INPUT'],['; CUSTOM RAW','; CUSTOM RAW\n; STRATEGY ADAPTIVE=0 EASE=1\n; LAYER_Z 0 2 4 6'],
  ['slices=4','slices=5'],['LAYER 2','LAYER 1'],['RAW  PATH 3','OPEN  PATH 3'],['PATH 3','PATH 2'],
  ['Z0 F1500','Z1 F1500'],['Z5 F900','Z5 F1800'],['Z-8 F900','ZNaN F900'],['strokes=4','strokes=3'],
  [/^; TRAVEL .*\n/m,''],[/^; TRAVEL .*$/m,'; JOIN'],[/^; TRAVEL .*$/m,'; RIM 1'],
  [/^; TRAVEL .*$/m,'; TURN R=0.55 STEPS=2\n; RIM 3'],
  ['; RESUME\n',''],['; RESUME','; RESUME\n; RESUME'],
  ['X1 Y2 Z0 F1500','X1 Y2 Z0.2 F1500'],['X8 Y4 Z3 F1500','X7 Y4 Z3 F1500'],
  ['X8 Y4 Z3 F1500','X8 Y4 Z3 F800'],['; END','; SEAM_CHECK LAYER=4 LOW_MM=1 LOOP_MM=5\n; END']);
reject(layered,['LAYER 2','LAYER 1'],['Z2 F900','Z-2 F900'],['; JOIN','; RIM 1'],
  ['; CUSTOM LAYERS','; CUSTOM RAW'],['OPEN  PATH 3','RAW  PATH 3'],
  ['; CUSTOM LAYERS','; CUSTOM LAYERS\n; STRATEGY ADAPTIVE=1 EASE=0\n; LAYER_Z 0 2 4']);
for(const folder of process.argv.slice(2)){
  const data=name=>read(path.join(folder,'curves-'+name+'.gcode'));
  auditLayers('curves-layers',data('layers'),false);
  auditLayers('curves-mixed',data('mixed'),true);
  auditRaw('curves-raw',data('raw'),[raw]);
  auditRaw('curves-raw-cross',data('raw-cross'),[cross]);
  auditRaw('curves-multi',data('multi'),multi);
  reject(data('multi'),['; RESUME\n',''],['; CUSTOM RAW','; CUSTOM LAYERS'],['strokes=3','strokes=1']);
}
console.log('PASS',rejected,'corrupt files, RAW stroke CSV, layer-only metrics blank, finite mesh');
// The first polyline reaches local Z 13 before descending to -5. With H=2,
// the last horizontal travel must clear that earlier peak, not just its end.
if(process.argv[2]){
 const exportText=read(path.join(process.argv[2],'curves-multi.gcode'));
 const horizon='G1 X-5 Y-14 Z15 F1500\nG1 X10 Y25 Z15 F1500\nG1 X10 Y25 Z-5 F1500';
 assert(exportText.includes('; CLEARANCE MAX_Z\n')&&exportText.includes(horizon));
 assert.throws(()=>parse(exportText.replace(horizon,horizon.replaceAll('Z15','Z14'))));
 assert.throws(()=>parse(exportText.replace('; CLEARANCE MAX_Z\n','')));
 console.log('PASS horizontal clearance above all preceding 3D strokes');
}
