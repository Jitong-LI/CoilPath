// Independent motion checks, including legacy jobs with no integrity field.
// node tests/motion_edges.cjs [folder containing the real Rhino exports]
'use strict';
const path=require('node:path'), fs=require('node:fs'), cp=require('node:child_process');
const os=require('node:os'), assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), inspect=path.join(root,'tools/inspect.cjs');
const read=p=>fs.readFileSync(p,'utf8').trim().replace(/\r\n/g,'\n');
const html=read(path.join(root,'src/viewer.html'));
function span(a,b){
 const i=html.indexOf(a),k=html.indexOf(b,i);
 assert(i>=0&&k>i);
 return html.slice(i,k);
}
let vertices;
const {parse,draw}=new Function('gl','"use strict";let job;'+span('const sub=','let program,')+
 span('function verify(','function paint(')+';return {parse,draw(j){job=j;geometry()}};')({bufferData(_,v){vertices=v}});
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'coilpath-edges-'));
function fixture(moves,options={}){
 const {h=4,w=12,n=2,p=0,strokes=1}=options;
 const area=p===2?w*h:p===1?(w-h)*h+Math.PI*h*h/4:Math.PI*w*h/4;
 const rows=[
    '; CoilPath 0.7.0 | XYZ MOTION ONLY | no extrusion or homing',
    '; H='+h+' W='+w+' slices='+n+' | mm',
    '; FLOW EFFECTIVE_MM2='+area.toFixed(8)+' MEASURED_MM2=0 GAIN=0.5 MAX_ML_MIN=0 FEED_MM_MIN=900',
    '; ORIGIN_MM X=0 Y=0 Z='+h/2
 ];
 if(p)rows.push('; PROFILE '+p);
 const count=1+moves.split('\n').filter(s=>s.startsWith('G1 ')).length;
 return rows.concat('; JOB '+'7'.repeat(32)+' POINTS='+count+' RAMPS=0',
   'G21','G90','; START','G1 X0 Y0 Z0 F1500',moves,'; END | strokes='+strokes).join('\n');
}
let accepted=0,rejected=0;
function check(name,text,ok){
 const f=path.join(temp,name+'.gcode');
 fs.writeFileSync(f,text+'\n');
 const child=cp.spawnSync(process.execPath,[inspect,f],{encoding:'utf8'});
 assert.ifError(child.error);
 if(!ok){
   assert.throws(()=>parse(text),/format|point|integrity|checksum|count/,name);
   assert.equal(child.status,3,name);
   assert.equal(child.stdout,'',name);
   ++rejected;return;
 }
 const parsed=parse(text);
 assert.equal(child.status,0,name+' '+child.stderr);
 const output=JSON.parse(child.stdout);
 assert.equal(output.movements.length,parsed.pts.length,name);
 assert.deepEqual(output.movements.map(m=>m.end_xyz_mm),parsed.pts,name);
 ++accepted;
 return parsed;
}
const sub=(a,b)=>a.map((x,i)=>x-b[i]),mid=(a,b)=>a.map((x,i)=>(x+b[i])/2);
const distance=(a,b)=>Math.hypot(...sub(a,b));
function checkMesh(job){
 draw(job);
 const N=job.pts.length,count=job.stride/2-1;
 assert(job.mesh&&vertices?.every(Number.isFinite));
 let folds=0;
 for(let i=1;i<N;i++){
   const at=(side,m)=>{
     const k=6*(N+(i-1)*job.stride+2*m+side);
     return Array.from(vertices.subarray(k,k+3));
   };
   if(job.jump[i])continue;
   assert(job.pts[i].every((x,k)=>vertices[6*i+k]===Math.fround(x)));
   if(job.moves[i]==='join')++folds;
   for(let m=0;m<count/2;m++){
     const a=at(0,m), b=at(1,m), c=at(0,m+count/2), d=at(1,m+count/2);
     // Opposite longitudinal edges of the swept section must not intersect.
     // Finite, forward-pointing edges alone cannot detect a twisted strip.
     const x=sub(a,c),y=sub(sub(b,d),x);
     const dot=(p,q)=>p.reduce((s,v,k)=>s+v*q[k],0);
     const t=Math.min(1,Math.max(0,-dot(x,y)/(dot(y,y)||1)));
     const gap=Math.hypot(...x.map((v,k)=>v+t*y[k]));
     assert(gap>1e-4,'fold on layer '+job.layer[i]+' at fraction '+t+' gap '+gap);
     assert(distance(mid(a,b),mid(c,d))>1e-4);
   }
 }
 return folds;
}
const gauge=`; LAYER 1 OPEN PATH 1
G1 X200 Y0 Z0 F900
; LAYER 2 OPEN PATH 2
; JOIN
G1 X200 Y0 Z4 F900
G1 X0 Y0 Z4 F900`;
const parts=`; LAYER 1 OPEN PATH 1
G1 X100 Y0 Z0 F900
; LAYER 1 OPEN PATH 2
; TRAVEL | disengage material externally
G1 X100 Y0 Z4 F1500
G1 X100 Y50 Z4 F1500
G1 X100 Y50 Z0 F1500
; RESUME
G1 X0 Y50 Z0 F900`;
const seam=`; LAYER 1 SPIRAL PATH 1
G1 X10 Y0 Z1 F900
G1 X10 Y10 Z2 F900
G1 X0 Y10 Z3 F900
G1 X0 Y0 Z4 F900
; LAYER 2 CLOSED PATH 2
G1 X10 Y0 Z4 F900
G1 X10 Y10 Z4 F900
G1 X0 Y10 Z4 F900
G1 X0 Y0 Z4 F900
; SEAM_CHECK LAYER=2 LOW_MM=20 LOOP_MM=40
; LAYER 3 OPEN PATH 3
; JOIN
G1 X0 Y0 Z8 F900
G1 X20 Y0 Z8 F900`;
try{
 for(let p=0;p<3;p++){
   const j=check('gauge'+p,fixture(gauge,{p}),true);
   assert.equal(checkMesh(j),1);
 }
 const r=fixture(gauge);
 // Fixed independent CRC vector from Python zlib.crc32 over the body,
 // with LF after every row, before appending the CRC suffix to JOB.
 const marked=r.replace('0.7.0','1.0.0').replace('or homing','or homing | LOCAL RC 2');
 const crc=marked.replace('RAMPS=0','RAMPS=0 CRC32=189F24F6');
 check('checksum',crc,true);
 check('checksum-crlf',crc.replaceAll('\n','\r\n'),true);
 check('checksum-missing',marked,false);
 check('checksum-bad',crc.replace('189F24F6','189F24F5'),false);
 const stable=crc.replace(' | LOCAL RC 2','');
 check('release-checksum',stable,true);
 check('release-checksum-missing',stable.replace(' CRC32=189F24F6',''),false);
 check('release-checksum-bad',stable.replace('189F24F6','189F24F5'),false);
 check('release-checksum-damaged',stable.replace('X0 Y0 Z4','X9999 Y0 Z4'),false);
 check('rc1-legacy',marked.replace(' | LOCAL RC 2',' | LOCAL RC'),true);
 check('edit-outside-ramp',crc.replace('X0 Y0 Z4','X9999 Y0 Z4'),false);
 check('edit-origin',crc.replace('X=0 Y=0','X=100 Y=0'),false);
 check('inside',r.replace('X200 Y0 Z4','X206 Y0 Z4'),true);
 check('outside',r.replace('X200 Y0 Z4','X206.0001 Y0 Z4'),false);
 check('opposite',r.replace('X200 Y0 Z4','X-200 Y0 Z4'),false);
 check('cap',r.replace('MAX_ML_MIN=0','MAX_ML_MIN=1'),false);
 check('area',r.replace('EFFECTIVE_MM2=37.69911184','EFFECTIVE_MM2=376.9911184'),false);
 check('unknown',r.replace('0.7.0','12.0.0'),false);
 const multi={n:1,strokes:2},t=fixture(parts,multi);
 check('disjoint',t,true);
 check('low',t.replace('Y50 Z4','Y50 Z-5'),false);
 check('wrong-speed',t.replace('Y50 Z4 F1500','Y50 Z4 F15000'),false);
 check('diagonal',t.replace('X100 Y0 Z4','X110 Y0 Z4'),false);
 const same=parts.replace('G1 X100 Y50 Z4 F1500\n','').replaceAll('Y50','Y0');
 check('same-legacy',fixture(same,multi),true);
 check('same-split',fixture(same.replace('G1 X100 Y0 Z4','G1 X100 Y0 Z2 F1500\nG1 X100 Y0 Z4'),multi),true);
 const lap=fixture(seam,{n:3});
 check('seam',lap,true);
 check('missing',lap.replace(/^; SEAM_CHECK .*\n/m,''),false);
 check('low-zero',lap.replace('LOW_MM=20','LOW_MM=0'),false);
 check('length',lap.replace('LOOP_MM=40','LOOP_MM=60'),false);
 check('moved-lap',lap.replace('G1 X10 Y0 Z4','G1 X11 Y0 Z4'),false);
 const wall=checkMesh(parse(read(path.join(root,'examples/WallMotion.gcode.txt'))));
 assert.equal(wall,29);
 for(const folder of process.argv.slice(2)){
   for(const [name,expected] of [['cal-8-default',9],['cal-8-size',9],['curves-layers',2],['curves-raw-cross',0]])
     assert.equal(checkMesh(parse(read(path.join(folder,name+'.gcode')))),expected,name);
 }
 console.log('PASS',accepted,'positive and',rejected,'negative motion cases in viewer and CLI, all three profiles,',wall,'wall connectors');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
