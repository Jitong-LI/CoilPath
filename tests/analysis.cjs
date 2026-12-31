// Node 18+. node tests/analysis.cjs [additional exported .gcode files ...]
// Recompute elapsed time and extrusion directly from XYZ, F and raw CSV.
// A separate brute-force reference checks the spatial index on real jobs.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim();
const src = read(path.join(root,'src','viewer.html'));
const code = read(path.join(root,'src','analysis.js'));
function extract(a,b) {
  const i=src.indexOf(a), k=src.indexOf(b,i);
  assert(i>=0&&k>i, 'Missing viewer source '+a);
  return src.slice(i,k);
}
const {parse,readFlow,analyzePath,pathAnalysisCSV} = new Function(
  '"use strict";'+extract('const sub=', 'let program,')+
  extract('function verify(', 'function geometry(')+code+
  'return {parse,readFlow,analyzePath,pathAnalysisCSV}')();
function close(actual,expected,eps=1e-7) {
  assert(Number.isFinite(actual)&&Math.abs(actual-expected)<=eps,
    'Expected '+expected+' ± '+eps+', got '+actual);
}
const area = (j,h) => j.profile===2 ? h*j.w :
  j.profile===1 ? (j.w-h)*h+(Math.PI/4)*h*h : (Math.PI/4)*h*j.w;
const distance = (a,b) => Math.sqrt(a.reduce((s,q,k)=>s+(b[k]-q)**2,0));

function projection(j,result,i,previous) {
  const p = j.pts[i].map((v,k)=>(v+j.pts[i-1][k])*.5);
  let distanceXY = Infinity, dz, clock = -Infinity;
  for (let k=Math.max(previous.first,1);k<=previous.last;k++) {
    if(j.jump[k])continue;
    const a = j.pts[k-1], b = j.pts[k];
    const dx = b[0]-a[0], dy = b[1]-a[1], d = dx*dx + dy*dy;
    const t = d ? Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)) : 1;
    const offset = Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);
    const time = result.segments[k-1].time + t*result.segments[k].seconds;
    if (offset<distanceXY || (offset===distanceXY && time>clock)) {
      distanceXY=offset;
      dz=Math.abs(p[2]-(a[2]+(b[2]-a[2])*t));
      clock=time;
    }
  }
  const s=result.segments[i];
  close(s.offset,distanceXY);
  close(s.gap,dz);
  close(s.delay,s.time-s.seconds/2-clock);
  if (distanceXY||dz) close(s.overhang,Math.atan2(distanceXY,dz)*180/Math.PI);
  if (!j.profile&&!j.layerZ) {
    const d=Math.min(1,Math.hypot(distanceXY/j.w,dz/j.h));
    const phi=200*(Math.acos(d)-d*Math.sqrt(1-d*d))/Math.PI;
    close(s.overlap,phi,1e-5);
  }
}

function verifyFile(filename,example) {
  const text=read(filename), j=parse(text);
  const side=filename.replace(/\.gcode(?:\.txt)?$/i,'.flow.csv');
  let rawVolume=[];
  if (j.ramps) {
    assert(side!==filename&&fs.existsSync(side),'Missing ramp table for '+filename);
    const before=analyzePath(j);
    assert(before.total.nominal);
    assert.equal(before.total.volume,before.total.nominalVolume);
    assert.equal(before.segments.filter(s=>s.nominal).length,j.ramps);
    const csv=read(side),[header,...lines]=csv.split('\n');
    const vi=header.split(',').indexOf('target_mm3');
    assert(vi>=0);
    rawVolume=lines.map(r=>Number(r.split(',')[vi]));
    j.table=readFlow(csv,j);
  }
  const result=analyzePath(j), {segments,layers,total}=result;
  assert.equal(segments.length,j.pts.length);
  assert.equal(segments[0].kind,'position');
  assert.equal(segments[0].seconds,0);
  assert.equal(segments[0].volume,0);
  assert.equal(segments[0].angle,null);
  assert.equal(layers.length,j.layer.at(-1));
  assert.equal(total.nominal,false);
  const commands=text.split('\n').filter(line=>line.startsWith('G1 '));
  assert.equal(commands.length,segments.length);
  let print=0,travel=0,seconds=0,volume=0,ramps=0,nominal=0,checks=0;
  for (const [i,s] of segments.entries()) {
    assert.equal(s.index,i);
    assert.equal(s.layer,j.layer[i]);
    assert.equal(s.travel,j.jump[i]);
    assert.equal(s.travel,s.kind==='travel');
    const feed=Number(commands[i].split(' F')[1]);
    const ds=i?distance(j.pts[i-1],j.pts[i]):0;
    if(s.travel)travel+=ds;else print+=ds;
    seconds+=60*ds/feed;
    const localH=j.layerZ&&s.kind==='spiral'?j.layerZ[s.layer]-j.layerZ[s.layer-1]:j.h;
    const A=(j.area??area(j,j.h)) * area(j,localH) / area(j,j.h);
    const base=s.travel?0:A*ds;
    const target=s.kind==='ramp'?rawVolume[ramps++]:base;
    nominal+=base; volume+=target;
    close(s.length,ds);
    close(s.feed,feed);
    close(s.seconds,60*ds/feed);
    close(s.time,seconds,1e-6);
    close(s.volume,target);
    close(s.nominalVolume,base);
    if (s.kind==='ramp') assert.equal(s.volume,target);
    if(s.travel||s.layer===1){
      for(const k of ['offset','gap','overhang','overlap','delay'])assert.equal(s[k],null);
    }else{
      for(const k of ['offset','gap','overlap','delay'])assert(Number.isFinite(s[k])&&s[k]>=0,k);
      assert(s.overlap<=100&&s.delay<=s.time);
      assert(s.overhang===null || s.overhang>=0&&s.overhang<=90);
      const stride=Math.max(1,Math.ceil(segments.length/600));
      if(i%stride===0 || s.kind==='ramp' || s.kind==='join'){
        projection(j,result,i,layers[s.layer-2]);
        checks++;
      }
    }
  }
  assert.equal(ramps,rawVolume.length);
  for(const [key,value] of Object.entries({print,travel,seconds,volume,nominalVolume:nominal})){
    close(total[key],value,2e-6);
    close(layers.reduce((sum,l)=>sum+l[key],0),value,2e-6);
  }
  for(const [i,l] of layers.entries()){
    assert.equal(l.layer,i+1);
    assert.equal(l.first,i?layers[i-1].last+1:0);
    assert.equal(segments[l.first].layer,l.layer);
    assert.equal(segments[l.last].layer,l.layer);
  }
  if(example==='Inclined'){
    assert.equal(segments.filter(s=>s.kind==='arc').length,609);
    assert.equal(segments.filter(s=>s.kind==='join').length,1);
    assert.equal(segments.filter(s=>s.kind==='closed').length,126);
    assert.equal(segments.filter(s=>s.layer===30&&s.gap<1).length,63);
    close(total.seconds,671.7660072148734);
    close(total.volume,63289.35830048,1e-5);
    const csv=pathAnalysisCSV(result).trim().split('\r\n');
    assert.equal(csv.length,j.pts.length+1);
    const header=csv.shift().split(',');
    assert.equal(header.length,17);
    assert.equal(csv[0].split(',')[header.indexOf('gap_mm')],'');
    csv.forEach((r,i)=>{
      assert(!/null|undefined|Infinity|NaN/.test(r));
      const fields=r.split(',');
      assert.equal(fields.length,header.length);
      assert.equal(+fields[0],i);
      close(+fields[header.indexOf('volume_mm3')],segments[i].volume);
    });
  }
  if(example==='Vase'){
    assert.equal(layers.length,49);
    assert(segments.slice(1).every(s=>s.kind==='spiral'));
  }
  if(example==='Wall'){
    assert.equal(segments.filter(s=>s.kind==='join').length,29);
    for(const s of segments)if(s.kind==='join')close(s.angle,90);
  }
  if(example==='Slot')assert.equal(segments.filter(s=>s.kind==='join').length,28);
  if(path.basename(filename)==='original.gcode'){
    assert.equal(layers.length,274);
    assert.equal(segments.length,99510);
    assert.equal(rawVolume.length,1346);
    close(total.travel,0);
    close(total.print,392618.64784169,1e-5);
    close(total.seconds,26174.57652278,1e-5);
    close(total.volume,14800597.10961,1e-4);
  }
  console.log('PASS',path.basename(filename),segments.length,'moves',checks,'projections',
    total.seconds.toFixed(4),'s',total.volume.toFixed(4),'mm3');
}

for(const name of ['Inclined','Slot','Vase','Wall']){
  verifyFile(path.join(root,'examples',name+'Motion.gcode.txt'),name);
}
for(const filename of process.argv.slice(2))verifyFile(filename);

// The nearest projection is in the middle of a 100 mm edge, not at a point.
// A three-millimetre lateral offset should persist across the empty travel.
const short = [
 '; CoilPath 0.2 | XYZ MOTION ONLY | no extrusion or homing',
 '; H=2 W=4 slices=2 | mm','G21','G90','; START','G1 X0 Y0 Z0 F1500',
 '; LAYER 1  OPEN  PATH 1','G1 X100 Y0 Z0 F60',
 '; LAYER 2  OPEN  PATH 2','; TRAVEL | disengage material externally',
 'G1 X100 Y0 Z2 F120','G1 X100 Y3 Z2 F120','; RESUME','G1 X0 Y3 Z2 F60',
 '; END | strokes=2'
].join('\n');
const checked=analyzePath(parse(short));
close(checked.total.travel,5);
close(checked.total.seconds,202.5);
close(checked.total.volume,400*Math.PI);
const top=checked.segments.at(-1);
close(top.delay,102.5);
close(top.offset,3);
close(top.gap,2);
close(top.overhang,Math.atan2(3,2)*180/Math.PI);
assert(checked.segments.slice(2,4).every(s=>s.travel&&s.volume===0&&s.delay===null));

// Unequal 1.5/2.5 mm pitches, independently measured area at 2 mm.
const irregular={
  pts:[[0,0,0],[10,0,1.5],[0,0,4]], layer:[1,1,2], moves:['position','spiral','spiral'],
  cmd:['G1 X0 Y0 Z0 F1500','G1 X10 Y0 Z1.5 F60','G1 X0 Y0 Z4 F60'],
  w:4,h:2,profile:1,area:7.8,measured:7.8,layerZ:[0,1.5,4]
};
const varying=analyzePath(irregular);
close(varying.segments[2].gap,2);
close(varying.segments[2].delay,(Math.hypot(10,1.5)+Math.hypot(10,2.5))/2);
for(const [i,pitch] of [[1,1.5],[2,2.5]]){
  close(varying.segments[i].volume,Math.hypot(10,pitch)*7.8*area(irregular,pitch)/area(irregular,2));
}

// Count reads rather than timing a particular machine. A full search over
// 4096 by 4096 segments would require more than 16 million point accesses.
const count=4096,pts=[];
for (let i=0;i<=count;i++)pts.push([i,0,0]);
for (let i=count;i>=0;i--)pts.push([i,0,2]);
let reads=0;
const indexed=analyzePath({
  pts:new Proxy(pts,{get(a,k){if(k!=='length')reads++;return a[k]}}),
  layer:pts.map((_,i)=>i<=count?1:2),moves:pts.map((_,i)=>!i?'position':i===count+1?'join':'open'),
  cmd:pts.map(p=>'G1 X'+p[0]+' Y0 Z'+p[2]+' F60'),w:4,h:2,profile:0
});
assert(reads<1000000,'Spatial lookup inspected too many points');
assert(indexed.segments.slice(count+2).every(s=>s.gap===2&&s.offset===0));
console.log('PASS travel, adaptive geometry, spatial index',reads,'point reads');
