// Node 18+. Run from any working directory. The optional release gate requires
// actual archived packages and a current 1.0.0 export, without regenerated IDs.
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'), cli=path.join(root,'tools','inspect.cjs');
const read=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim();
const schema=JSON.parse(read(path.join(root,'docs','inspect-v1.schema.json')));
const reference=JSON.parse(read(path.join(__dirname,'inspect-v1.snapshot.json')));
const args=process.argv.slice(2);
assert(!args.length||args.length===2&&args[0]==='--history','node tests/inspect.cjs [--history ARCHIVES]');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'coilpath-inspect-'));
const write=(name,text)=>{const file=path.join(temp,name);fs.writeFileSync(file,text);return file};
let rejected=0;
function run(argv,error) {
  const child=spawnSync(process.execPath,[cli,...argv],{cwd:temp,encoding:'utf8',maxBuffer:180*1024*1024});
  assert.ifError(child.error);
  if(error){
    assert.equal(child.status,error==='usage'?2:3,child.stderr);
    assert.equal(child.stdout,'','No partial result, even on the final bad CSV row');
    assert.equal(JSON.parse(child.stderr).error,error);
    rejected++;return;
  }
  assert.equal(child.status,0,child.stderr);
  assert.equal(child.stderr,'');return child.stdout;
}
const json=argv=>JSON.parse(run(argv));
function fromLines(text){
  const [start,...lines]=text.trimEnd().split('\n').map(row=>JSON.parse(row));
  const {type,...header}=start;
  assert.equal(type,'header');
  const result={...header,groups:[],movements:[]};
  const end=lines.pop();
  assert.deepEqual(end,{type:'end',group_count:header.job.group_count,movement_count:header.job.movement_count});
  for(const {type,...row} of lines){
    if(result.groups.length<header.job.group_count){
      assert.equal(type,'group');result.groups.push(row);
    }else{
      assert.equal(type,'movement');result.movements.push(row);
    }
  }
  assert.equal(result.groups.length,end.group_count);assert.equal(result.movements.length,end.movement_count);
  return result;
}
function close(a,b,tol=1e-7){assert(Number.isFinite(a)&&Math.abs(a-b)<=tol, a+' vs '+b)}
function keys(value,shape){
  assert.deepEqual(Object.keys(value).sort(),shape.required.slice().sort());
}
function audit(file,csv,version) {
  const motion=read(file),table=csv?read(csv):null;
  const lines=motion.split('\n'),moves=lines.filter(s=>s.startsWith('G1 '));
  const argv=csv?[file,'--flow',csv]:[file];
  const r=json(argv), {source,job,groups,movements,totals,risks}=r;
  assert.equal(read(file),motion);if(csv)assert.equal(read(csv),table);
  keys(r,schema);assert.equal(r.schema_version,'1.0.0');
  assert.equal(r.schema_version,schema.properties.schema_version.const);
  assert.deepEqual(r.units,schema.properties.units.const);
  for(const key of ['source','job','totals','bounds'])keys(r[key],schema.$defs[key]);
  keys(job.section,schema.$defs.section);
  const title=lines[0].split(' ');
  assert.equal(source.product,title[1]);assert.equal(source.version,title[2]);
  if(version)assert.equal(source.version,version);
  assert.equal(source.motion_file,path.basename(file));
  assert.equal(source.flow_file,csv?path.basename(csv):null);
  const id=motion.match(/^; JOB (\d+) /m)?.[1]??null;
  assert.equal(job.id,id);
  assert.equal(risks.includes('no_job_id'),!id);
  assert(risks.includes('xyz_only')&&risks.includes('geometric_estimates'));
  for(const code of risks)assert(schema.properties.risks.items.enum.includes(code));
  const raw=motion.includes('; CUSTOM RAW');
  assert.equal(job.group_type,raw?'stroke':'layer');
  assert.equal(job.slice_count,raw?null:+motion.match(/ slices=(\d+)/)[1]);
  assert.equal(job.stroke_count,+lines.at(-1).split('=').at(-1));
  assert.equal(job.group_count,groups.length);
  assert.equal(job.movement_count,moves.length);assert.equal(movements.length,moves.length);
  assert.equal(job.turn_count,lines.filter(s=>s.startsWith('; TURN ')).length);
  assert.equal(job.adaptive,motion.includes('ADAPTIVE=1'));assert.equal(job.ease_seam,motion.includes('EASE=1'));
  const z=motion.match(/^; LAYER_Z (.+)$/m)?.[1].split(' ').map(Number)??null;
  assert.deepEqual(job.section_z_mm,z);
  const origin=motion.match(/^; ORIGIN_MM X=(\S+) Y=(\S+) Z=(\S+)/m);
  // JSON encodes both +0 and -0 as 0. WallMotion has a literal -0 origin.
  const canonical=v=>Number(v)===0?0:Number(v);
  assert.deepEqual(job.origin_xyz_mm,origin?origin.slice(1).map(canonical):null);
  const maxZ=motion.includes('; CLEARANCE MAX_Z');
  assert.equal(job.raw_clearance,raw?maxZ?'max_z':'legacy':null);
  assert.equal(risks.includes('legacy_raw_clearance'),raw&&!maxZ&&job.stroke_count>1);
  assert.equal(risks.includes('no_layer_reference'),raw);
  const seams=Array.from(motion.matchAll(/^; SEAM_CHECK LAYER=(\d+) LOW_MM=(\S+) LOOP_MM=(\S+)/gm),
    m=>({layer:+m[1],low_mm:+m[2],loop_mm:+m[3]}));
  assert.deepEqual(r.seam_checks,seams);
  assert.equal(risks.includes('tight_level_lap'),seams.some(s=>s.low_mm>0));
  const rawTable=table?table.split('\n').slice(1).map(s=>s.split(',')):[];
  const min=[0,0,0],max=[0,0,0],stats=()=>({print_mm:0,travel_mm:0,duration_s:0,volume_mm3:0,nominal_mm3:0});
  const total=stats();
  let stroke=1,ramps=0,cursor=0;
  for(const [index,g] of groups.entries()){
    const subtotal=stats();
    keys(g,schema.$defs.group);
    assert.equal(g.number,index+1);assert.equal(g.first,cursor);assert(g.last>=g.first);
    for(;cursor<=g.last;cursor++){
      const s=movements[cursor],prev=movements[cursor-1];
      assert.equal(s.index,cursor);assert.equal(s.group,g.number);
      if(!cursor||s.kind!==prev.kind)keys(s,schema.$defs.movement);
      assert(schema.$defs.movement.properties.kind.enum.includes(s.kind));
      assert(schema.$defs.movement.properties.volume_source.enum.includes(s.volume_source));
      const [x,y,z1,feed]=moves[cursor].split(' ').slice(1).map(f=>canonical(f.slice(1)));
      assert.equal(s.feed_mm_min,feed);
      let d2=0;
      for(const [k,v] of [x,y,z1].entries()){
        assert.equal(s.end_xyz_mm[k],v);
        min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);
        if(cursor)d2+=(v-prev.end_xyz_mm[k])**2;
      }
      close(s.length_mm,Math.sqrt(d2));close(s.duration_s,60*s.length_mm/feed);
      const travel=s.kind==='travel';
      if(travel&&prev.kind!=='travel')stroke++;
      assert.equal(s.stroke,stroke);
      if(raw){
        assert.equal(s.stroke,s.group);
        for(const field of ['gap_mm','offset_mm','overhang_deg','overlap_pct','delay_s','local_h_mm'])
          assert.equal(s[field],null);
      }else{
        const h=z&&s.kind==='spiral'?z[s.group]-z[s.group-1]:job.section.height_mm;
        close(s.local_h_mm,h);
      }
      assert.equal(s.local_h_mm,g.local_h_mm);
      if(!cursor||travel){
        assert.equal(s.volume_source,'none');assert.equal(s.volume_mm3+s.target_mm3_per_mm+s.target_ml_min,0);
      }else if(s.kind==='ramp'){
        if(csv){
          const row=rawTable[ramps];assert.equal(s.volume_source,'ramp_csv');
          assert.equal(s.group,+row[0]);assert.equal(s.target_ml_min,+row[14]);
          assert.equal(s.target_mm3_per_mm,+row[15]);assert.equal(s.volume_mm3,+row[16]);
        }else{
          assert.equal(s.volume_source,'ramp_nominal');assert.equal(s.volume_mm3,s.nominal_mm3);
          assert(g.missing_ramp_table);
        }
        ramps++;
      }else{
        assert.equal(s.volume_mm3,s.nominal_mm3);close(s.target_mm3_per_mm,s.effective_mm2);
        close(s.volume_mm3,s.length_mm*s.target_mm3_per_mm);close(s.target_ml_min,s.feed_mm_min*s.target_mm3_per_mm/1000);
      }
      for(const box of [subtotal,total]){
        box[travel?'travel_mm':'print_mm']+=s.length_mm;
        box.duration_s+=s.duration_s;box.volume_mm3+=s.volume_mm3;box.nominal_mm3+=s.nominal_mm3;
      }
      close(s.end_s,total.duration_s,2e-6);
    }
    for(const key in subtotal)close(g[key],subtotal[key],2e-6);
  }
  assert.equal(cursor,moves.length);assert.equal(stroke,job.stroke_count);assert.equal(ramps,job.ramp_count);
  assert.deepEqual(r.bounds,{min_xyz_mm:min,max_xyz_mm:max});
  for(const key in total)close(totals[key],total[key],2e-6);
  if(csv)assert.equal(ramps,rawTable.length);
  assert.equal(job.pairing,!ramps?'not_required':!csv?'missing':id?'matched_id':'legacy_geometry');
  assert.equal(totals.missing_ramp_table,!!ramps&&!csv);
  assert.equal(risks.includes('missing_ramp_table'),!!ramps&&!csv);
  console.log('PASS',source.version,source.motion_file,job.pairing,cursor,'moves',totals.volume_mm3.toFixed(4),'mm3');
  return r;
}
const ref=`; CoilPath 0.3.1 | XYZ MOTION ONLY | no extrusion or homing
; H=2 W=4 slices=1 | mm
; FLOW EFFECTIVE_MM2=5 MEASURED_MM2=5 GAIN=0.5 MAX_ML_MIN=0 FEED_MM_MIN=60
; ORIGIN_MM X=-7 Y=1 Z=2
; JOB 00000000000000000000000000000001 POINTS=3 RAMPS=0
G21
G90
; START
G1 X0 Y0 Z0 F120
; LAYER 1 OPEN PATH 1
G1 X3 Y0 Z0 F60
G1 X3 Y4 Z0 F60
; END | strokes=1`;
const raw=ref.replace('0.3.1','0.6.0').replace('slices=1 | mm','slices=2 | mm\n; CUSTOM RAW\n; CLEARANCE MAX_Z')
  .replace('POINTS=3','POINTS=7').replace('OPEN','RAW').replace('strokes=1','strokes=2')
  .replace('G1 X3 Y0 Z0 F60\nG1 X3 Y4 Z0 F60',`G1 X0 Y1 Z8 F60
G1 X1 Y2 Z-1 F60
; LAYER 2 RAW PATH 2
; TRAVEL | disengage material externally
G1 X1 Y2 Z10 F120
G1 X3 Y2 Z10 F120
G1 X3 Y2 Z-1 F120
; RESUME
G1 X3 Y4 Z-4 F60`);
const motion=path.join(root,'examples','InclinedMotion.gcode.txt');
const flow=path.join(root,'examples','InclinedMotion.flow.csv');
function pairedExample(dir,version){
  const sample=name=>path.join(dir,'examples','InclinedMotion.'+name);
  const r=audit(sample('gcode.txt'),sample('flow.csv'),version);
  assert.equal(r.job.ramp_count,267);
  close(r.totals.volume_mm3,63289.35830048,1e-5);close(r.totals.duration_s,671.7660072148734);
  return r;
}

function local(){
  const f=write('reference.gcode','\uFEFF'+ref.replace(/\n/g,'\r\n'));
  assert.deepEqual(audit(f),reference);
  const stream=run(['--ndjson',f]);
  assert.deepEqual(fromLines(stream),reference);
  assert.throws(()=>fromLines(stream.trim().split('\n').slice(0,-1).join('\n')));
  audit(write('raw.gcode',raw));
  audit(write('legacy-raw.gcode',raw.replace('; CLEARANCE MAX_Z\n','').replaceAll('Z10 F120','Z1 F120')));
  for(const name of ['Slot','Vase','Wall'])audit(path.join(root,'examples',name+'Motion.gcode.txt'));
  const r=pairedExample(root);
  assert.deepEqual(fromLines(run(['--flow',flow,'--ndjson',motion])),r);
  const standalone=audit(motion);
  assert(standalone.totals.volume_mm3>r.totals.volume_mm3);
  const id='1'.repeat(32);
  // Numeric ramp fixture including an exact zero from full overlap at gain 1.
  const zero=ref.replace('slices=1','slices=2').replace('EFFECTIVE_MM2=5 MEASURED_MM2=5 GAIN=0.5','EFFECTIVE_MM2=8 MEASURED_MM2=0 GAIN=1')
    .replace('FEED_MM_MIN=60','FEED_MM_MIN=1000').replace(/^; JOB .+$/m,'; PROFILE 2\n; JOB '+id+' POINTS=7 RAMPS=2')
    .replace('G1 X3 Y0 Z0 F60\nG1 X3 Y4 Z0 F60',`G1 X10 Y0 Z0 F1000
; LAYER 2 OPEN PATH 2
; TURN R=0.5 STEPS=2
; RIM 4
G1 X11 Y0 Z0 F1000
G1 X10 Y0 Z0 F1000
G1 X9 Y0 Z0 F1000
G1 X8 Y0 Z2 F1000
G1 X7 Y0 Z2 F1000`);
  const table=[read(flow).split('\n')[0],'2,1,9,0,0,1,0.5,0,0,100,1,100,1000,8,0,0,0,2,8,0,'+id,
    '2,2,8,0,2,2.23606798,2.11803399,0,1,50,1,50,1000,8,4,4,8.94427191,2,8,0,'+id].join('\n');
  const compensated=audit(write('zero.gcode',zero),write('zero.flow.csv',table));
  assert.equal(compensated.movements[4].volume_mm3,0);
  assert.equal(compensated.movements[4].volume_source,'ramp_csv');
}
function damaged(){
  for(const input of [[],['--flow'],[motion,motion],['--unknown',motion],['--ndjson','--ndjson',motion]])run(input,'usage');
  for(const file of [temp,path.join(temp,'absent'),write('empty',''),write('bad-utf',Buffer.from([255]))])run([file],'input');
  const big=write('oversize','');fs.truncateSync(big,80_000_001);run([big],'input');
  run([write('fake',ref.replace('0.3.1','99.0'))],'format');
  run([write('fake','throw Error("must not execute")')],'format');
  for(const altered of [ref.split('; END')[0],ref.replace('POINTS=3','POINTS=2'),ref.replace('F60','FNaN'),
    ref.replace('Z0 F60','Z2 F60'),ref.replace('EFFECTIVE_MM2=5','EFFECTIVE_MM2=3'),
    raw.replaceAll('Z10 F120','Z1 F120'),raw.replace('; RESUME','')]){
    assert.notEqual(altered,ref);assert.notEqual(altered,raw);
    run(['--ndjson',write('broken.gcode',altered)],'motion');
  }
  const lines=read(flow).split('\n');
  for(const [i,value] of [[20,'0'.repeat(32)],[16,'0'],[16,'NaN'],[15,'Infinity'],[2,'-1234'],[18,'']]){
    const fields=lines.at(-1).split(',');
    assert.notEqual(fields[i],value);fields[i]=value;
    const wrong=lines.slice(0,-1).concat(fields.join(',')).join('\n');
    run(['--ndjson',motion,'--flow',write('broken.csv',wrong)],'flow');
  }
  run([motion,'--flow',write('short.csv',lines.slice(0,-1).join('\n'))],'flow');
  run([path.join(root,'examples','VaseMotion.gcode.txt'),'--flow',flow],'flow');
  console.log('PASS',rejected,'invalid inputs with empty stdout');
}
function history(dir){
  const archive=v=>path.join(dir,v,...(v==='v0.3.0-beta'?[]:['CoilPath']));
  for(const [tag,v] of [['v0.3.0-beta','0.3'],['v0.3.1','0.3.1'],['v0.4','0.4.0'],['v0.5','0.5.0'],
    ['v0.6','0.6.0'],['v0.7','0.7.0']])pairedExample(archive(tag),v);
  pairedExample(root,'1.0.0');
  const sample=(tag,name,version,table)=>{
    const base=path.join(dir,tag,name);
    return audit(base+'.gcode',table?base+'.flow.csv':null,version);
  };
  const adaptive=sample('v0.5','adaptive-ease-original','0.5.0',true);
  assert(adaptive.job.adaptive&&adaptive.job.ease_seam&&adaptive.job.slice_count===274);
  close(adaptive.totals.volume_mm3,14800365.0930,.0001);
  assert.equal(sample('v0.6','curves-layers','0.6.0').job.custom,'LAYERS');
  assert.equal(sample('v0.6','curves-multi','0.6.0').job.stroke_count,3);
  const texture=sample('v0.6','texture-original','0.6.0',true);
  assert.equal(texture.job.turn_count,51);
  assert.equal(texture.job.stroke_count,1);
  for(const mode of [7,8,9]){
    const cases=['default','size','cap','measured'];
    if(mode===9)cases.push('level');
    for(const which of cases){
      const cal=sample('v0.7','cal-'+mode+'-'+which,'0.7.0',false);
      if(which==='measured'){
        assert.equal(cal.job.section.measured_mm2,31.2345);
        assert(cal.movements.some(m=>m.volume_source==='measured'));
      }
      if(which==='cap'||which==='measured'){
        assert.equal(cal.job.section.cap_ml_min,9.75);
        assert(cal.movements.every(m=>m.target_ml_min<=9.750001));
      }
    }
  }
  console.log('PASS archive and 1.0.0 release matrix');
}
try{
  local();damaged();
  if(args.length)history(path.resolve(args[1]));
  else console.log('Archive gate not requested. Use --history ARCHIVES with a 1.0.0 candidate.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
