#!/usr/bin/env node
// CoilPath · Jitong-LI · https://github.com/Jitong-LI/CoilPath
// Noncommercial use under LICENSE. Retain attribution and mark modifications.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {once} = require('node:events');

const SCHEMA = '1.0.0';
const USAGE = 'node tools/inspect.cjs [--ndjson] [--flow TABLE.flow.csv] MOTION.gcode';
const LIMIT = 80_000_000;
class InspectionError extends Error {
  constructor(code, message) { super(message); this.code=code; }
}
function fail(code, message) { throw new InspectionError(code, message); }

function options(argv) {
  let motion, flow, ndjson=false;
  for (let i=0; i<argv.length; i++) {
    const a=argv[i];
    if (a==='--ndjson' && !ndjson) ndjson=true;
    else if (a==='--flow' && !flow && argv[i+1] && !argv[i+1].startsWith('-')) flow=argv[++i];
    else if (a && !a.startsWith('-') && !motion) motion=a;
    else fail('usage', USAGE);
  }
  if (!motion) fail('usage', USAGE);
  return {motion,flow,ndjson};
}

// Only use the installed viewer and analysis source, never caller-supplied
// code. Extract the same pure helpers as the existing offline viewer tests.
// If a source boundary moves, refuse the job rather than use a stale parser.
function loadEngine() {
  const source=file=>fs.readFileSync(path.join(__dirname,'..','src',file),'utf8');
  const html=source('viewer.html');
  function fragment(start,stop) {
    const a=html.indexOf(start), b=html.indexOf(stop,a);
    if (a<0 || b<=a) fail('engine','Missing viewer parser. Check the installed package.');
    return html.slice(a,b);
  }
  const helpers=fragment('const sub=', 'let program,')+
    fragment('function verify(', 'function geometry(');
  return new Function('"use strict";\n'+helpers+'\n'+source('analysis.js')+
    '\nreturn {parse,readFlow,analyzePath,sectionArea,supportedProducerVersion};')();
}

function input(file,role) {
  const message='Expected a non-empty, regular UTF-8 '+role+' file up to 80,000,000 bytes.';
  let fd;
  try {
    if (!fs.statSync(file).isFile()) fail('input',message);
    fd=fs.openSync(file,fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    const stat=fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size>LIMIT) fail('input',message);
    const data=Buffer.alloc(stat.size);
    let offset=0;
    while (offset<data.length) {
      const count=fs.readSync(fd,data,offset,data.length-offset,null);
      if (!count) fail('input',message);
      offset+=count;
    }
    if (fs.readSync(fd,Buffer.alloc(1),0,1,null)) fail('input',message);
    return new TextDecoder('utf-8',{fatal:true}).decode(data).trim();
  } catch {
    fail('input',message);
  } finally {
    if (fd!==undefined) fs.closeSync(fd);
  }
}

function totals(t) {
  return {print_mm:t.print,travel_mm:t.travel,duration_s:t.seconds,
    volume_mm3:t.volume,nominal_mm3:t.nominalVolume,missing_ramp_table:t.nominal};
}
function inspect(args) {
  const engine=loadEngine();
  const motion=input(args.motion,'motion');
  const title=motion.match(/^; (CoilPath|SiltPath) ([\d.]+) \| XYZ MOTION ONLY\b/);
  if (!title || !engine.supportedProducerVersion(title[2])) fail('format','Unsupported motion export or producer version.');
  let j;
  try { j=engine.parse(motion); }
  catch { fail('motion','Incomplete or invalid CoilPath motion data.'); }
  if (args.flow) {
    const csv=input(args.flow,'flow');
    try { j.table=engine.readFlow(csv,j); }
    catch { fail('flow','Invalid ramp table or mismatch with this job.'); }
  }
  // An adapter must never mistake an invalid number for JSON null. Check the
  // whole input and all derived values before emitting even the stream header.
  const expected=j.measured || engine.sectionArea(j.w,j.h,j.profile);
  if (!Number.isFinite(expected) || expected<=0 ||
      (j.area!=null && Math.abs(j.area-expected)>1e-6+1e-7*expected))
    fail('motion','Inconsistent effective cross-section.');
  const result=engine.analyzePath(j);
  const {segments,layers,total}=result;
  const min=[0,0,0],max=[0,0,0];
  const finite=v=>{ if(!Number.isFinite(v)) fail('range','Non-finite derived value.'); };
  for (const s of segments) {
    for (const v of [s.length,s.feed,s.seconds,s.time,s.area,s.targetPerMM,s.flow,s.volume,s.nominalVolume]) finite(v);
    for (const v of [s.localH,s.gap,s.offset,s.overhang,s.overlap,s.delay,s.angle]) if(v!==null)finite(v);
    if (j.cap && s.flow>j.cap+1e-6+1e-7*j.cap) fail('motion','Target flow exceeds the recorded job cap.');
    const p=j.pts[s.index];
    for (let k=0;k<3;k++) {
      min[k]=Math.min(min[k],p[k]); max[k]=Math.max(max[k],p[k]);
    }
  }
  for (const t of [total,...layers]) {
    for(const v of [t.print,t.travel,t.seconds,t.volume,t.nominalVolume])finite(v);
  }
  const pairing=!j.ramps?'not_required':!j.table?'missing':j.jobId?'matched_id':'legacy_geometry';
  const risks=['xyz_only','geometric_estimates'];
  if (!j.jobId) risks.push('no_job_id');
  if (total.nominal) risks.push('missing_ramp_table');
  if (j.idles) risks.push('travel_requires_material_control');
  if (j.raw) risks.push('no_layer_reference');
  if (j.raw && j.idles && !j.maxClearance) risks.push('legacy_raw_clearance');
  if (j.seams.some(s=>s.low>0)) risks.push('tight_level_lap');
  if (j.adaptive) risks.push('scaled_section_estimate');
  const header={
    schema_version:SCHEMA,
    source:{product:title[1],version:title[2],motion_file:path.basename(args.motion),
      flow_file:args.flow?path.basename(args.flow):null},
    units:{length:'mm',area:'mm2',volume:'mm3',time:'s',feed:'mm/min',flow:'mL/min',
      volume_per_length:'mm3/mm',angle:'deg',overlap:'%'},
    job:{id:j.jobId??null,pairing,kind:j.kind,custom:j.custom,group_type:j.raw?'stroke':'layer',
      raw_clearance:j.raw?(j.maxClearance?'max_z':'legacy'):null,
      slice_count:j.raw?null:j.n,group_count:layers.length,stroke_count:j.idles+1,
      movement_count:segments.length,ramp_count:j.ramps,turn_count:j.arcs.length,
      adaptive:j.adaptive,ease_seam:j.easeSeam,section_z_mm:j.layerZ,
      origin_xyz_mm:j.origin??null,
      section:{profile_id:j.profile,height_mm:j.h,width_mm:j.w,
        effective_mm2:segments[0].area,measured_mm2:j.measured||null,
        gain:j.metaGain??j.table?.[0]?.gain??null,cap_ml_min:j.cap||null}},
    bounds:{min_xyz_mm:min,max_xyz_mm:max},
    totals:totals(total),
    seam_checks:j.seams.map(s=>({layer:s.layer,low_mm:s.low,loop_mm:s.loop})),
    risks
  };
  return {header,j,layers,segments};
}

function* movements(j,segments) {
  let stroke=1;
  for (const s of segments) {
    if (s.travel && !j.jump[s.index-1]) stroke++;
    const volumeSource=!s.index||s.travel?'none':
      s.kind==='ramp'?(s.nominal?'ramp_nominal':'ramp_csv'):j.measured?'measured':
      j.measured==null && j.table?'legacy_table':'profile';
    yield {index:s.index,group:s.layer,stroke,kind:s.kind,end_xyz_mm:j.pts[s.index],
      length_mm:s.length,feed_mm_min:s.feed,duration_s:s.seconds,end_s:s.time,
      local_h_mm:s.localH,effective_mm2:s.area,target_mm3_per_mm:s.targetPerMM,
      target_ml_min:s.flow,volume_mm3:s.volume,nominal_mm3:s.nominalVolume,volume_source:volumeSource,
      gap_mm:s.gap,offset_mm:s.offset,overhang_deg:s.overhang,overlap_pct:s.overlap,
      delay_s:s.delay,heading_change_deg:s.angle};
  }
}

// Serialize in order, with no extra copy of a potentially large movement list.
function* records({header,j,layers,segments},ndjson) {
  yield ndjson?JSON.stringify({type:'header',...header})+'\n':
    JSON.stringify(header).slice(0,-1)+',"groups":[';
  for (const [i,l] of layers.entries()) {
    const group={number:l.layer,first:l.first,last:l.last,local_h_mm:l.localH,...totals(l)};
    yield ndjson?JSON.stringify({type:'group',...group})+'\n':(i?',':'')+JSON.stringify(group);
  }
  if (!ndjson) yield '],"movements":[';
  for (const m of movements(j,segments))
    yield ndjson?JSON.stringify({type:'movement',...m})+'\n':(m.index?',':'')+JSON.stringify(m);
  yield ndjson?JSON.stringify({type:'end',group_count:layers.length,movement_count:segments.length})+'\n':']}\n';
}

async function main(argv) {
  if (argv.length===1 && argv[0]==='--help') {
    process.stdout.write(USAGE+'\nRead-only geometric estimates. No printer connection.\n');
    return;
  }
  const args=options(argv), result=inspect(args);
  let chunk='';
  for (const text of records(result,args.ndjson)) {
    chunk+=text;
    if (chunk.length>=65536) {
      if (!process.stdout.write(chunk)) await once(process.stdout,'drain');
      chunk='';
    }
  }
  if (chunk) process.stdout.write(chunk);
}
module.exports={loadEngine};
if (require.main===module) {
  process.stdout.on('error',()=>{process.exitCode=1;});
  main(process.argv.slice(2)).catch(e=>{
    if (e.code==='EPIPE') { process.exitCode=1; return; }
    const known=e instanceof InspectionError;
    process.exitCode=!known||e.code==='engine'?1:e.code==='usage'?2:3;
    const error=known?e.code:'engine';
    const message=known?e.message:'Inspection failed. Check the installed source files and input size.';
    process.stderr.write(JSON.stringify({error,message})+'\n');
  });
}
