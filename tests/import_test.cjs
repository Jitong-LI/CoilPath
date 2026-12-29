// Node 18+. Run with optional paths to real CoilPath / SiltPath exports.
// Only the shipped viewer code is executed. All fixtures stay in memory.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
const shipped = read(path.join(root, 'Preview.html'));
const src = read(path.join(root, 'src', 'viewer.html'));
function functions(s) {
  const range = (a, b) => {
    const i = s.indexOf(a), j = s.indexOf(b, i);
    assert(i >= 0 && j > i);
    return s.slice(i, j);
  };
  return range('const sub=', 'let program,') + range('function verify(', 'function geometry(');
}
assert.equal(functions(shipped), functions(src), 'Rebuild Preview.html first');
const {parse, readFlow} = new Function('"use strict";' + functions(shipped) + 'return {parse,readFlow}')();
const example = name => read(path.join(root, 'examples', name + 'Motion.gcode.txt'));
const motion = example('Inclined');
const table = read(path.join(root, 'examples', 'InclinedMotion.flow.csv'));
const j = parse(motion);
assert.match(j.jobId, /^\d{32}$/);
assert.equal(j.ramps, 267);
assert.equal(j.arcs.length, 19);
assert.equal(readFlow(table, j).length, 19);
for (const [name, slices, runs] of [['Vase',50,49],['Wall',30,30],['Slot',48,48],['Inclined',50,50]]) {
  const original = example(name);
  const a = parse(original.replace(/\n/g,'\r\n'));
  assert.match(a.jobId, /^\d{32}$/);
  assert.equal(a.n, slices);
  assert.equal(a.layer.at(-1), runs);
  assert.equal(a.idles, 0);
  assert.equal(a.pts.at(-1)[2], (slices-1)*a.h);
}
let rejected = 0;
function reject(data, source=motion) {
  assert.notEqual(data, source, 'Mutation did not change the fixture');
  assert.throws(() => parse(data), /^(Error: )?(format|count|point)$/);
  rejected++;
}
function rejectCSV(data) {
  assert.notEqual(data, table, 'Mutation did not change the table');
  assert.throws(() => readFlow(data, j), /^(Error: )?flow$/);
  rejected++;
}
for (const altered of [
  motion.split('; LAYER 2 ')[0],
  motion.replace(/^; END .*$/m,''),
  motion.replace('strokes=1','strokes=2'),
  motion.replace('slices=50','slices=51'),
  motion.replace(/^; JOB .*\n/m,''),
  motion.replace(/POINTS=\d+/,'POINTS=2'),
  motion.replace(/RAMPS=\d+/,'RAMPS=0'),
  motion.replace('G90','G91'),
  motion.replace('G1 X0 ','G1 X1 '),
  motion.replace(/^G1 .*\n/m,''),
  motion.replace(/^; LAYER 2 /m,'; LAYER 4 '),
  motion.replace('PATH 2\n','PATH 1\n'),
  motion.replace(/^; RIM .*\n/m,''),
  motion.replace(/^; RIM \d+/m,'; RIM 1000000'),
  motion.replace(/^; TURN .*\n/m,''),
  motion.replace(/^; TURN R=\S+/m,'; TURN R=0'),
  motion.replace('G21','G21\nG90'),
  motion.replace(/Z\S+ F\S+\n; END/,'Z99 F900\n; END'),
  motion.replace(/^(; LAYER 50 .*\n)[\s\S]+/m,'$1; END | strokes=1'),
  motion+'\nG1 X1 Y2 Z3 F4'
]) reject(altered);
const vase = example('Vase');
reject(vase.split('; LAYER 2 ')[0], vase);
reject(vase.replace('slices=50','slices=49'), vase);
reject(vase.replace(/^(; LAYER 49 .*\n)[\s\S]+/m,'$1; END | strokes=1'), vase);
const rows = table.split('\n'), keys = rows[0].split(',');
assert.equal(keys.at(-1), 'job_id');
assert.equal(keys.length, 21);
function edit(col, value) {
  const clone = rows.slice(), fields = clone[1].split(',');
  fields[col] = value;
  clone[1] = fields.join(',');
  return clone.join('\n');
}
for (let i=0;i<20;i++) {
  rejectCSV(edit(i, 'NaN'));
  rejectCSV(edit(i, 'Infinity'));
  rejectCSV(edit(i, ''));
  rejectCSV(edit(i, '1000000'));
}
// Differ in only the final digit, far beyond JS Number precision.
const other = j.jobId.slice(0,-1) + (j.jobId.endsWith('9') ? '8' : '9');
rejectCSV(edit(20, other));
rejectCSV(rows.slice(0,-1).join('\n'));
rejectCSV(table+'\n'+rows.at(-1));
rejectCSV(table.replace('target_mm3,','ds_mm,'));
const old = motion.replace(/^; CoilPath \S+ /,'; CoilPath 0.3 ').replace(/^; JOB .*\n/m,'').replace(/^; SEAM_CHECK .*\n/m,'');
const oldFlow = rows.map(r => r.slice(0,r.lastIndexOf(','))).join('\n');
assert.equal(readFlow(oldFlow,parse(old)).length,19);
rejectCSV(oldFlow);
assert.throws(() => readFlow(table,parse(old)), /flow/);
const multi = [
  '; SiltPath 0.1 | XYZ MOTION ONLY | no extrusion or homing',
  '; H=2 W=4 slices=2 | mm','G21','G90','; START','G1 X0 Y0 Z0 F1500',
  '; LAYER 1  OPEN  PATH 1','G1 X5 Y0 Z0 F900',
  '; LAYER 1  OPEN  PATH 2','; TRAVEL | disengage material externally',
  'G1 X5 Y0 Z2 F1500','G1 X8 Y0 Z2 F1500','G1 X8 Y0 Z0 F1500','; RESUME','G1 X10 Y0 Z0 F900',
  '; LAYER 2  OPEN  PATH 3','; TRAVEL | disengage material externally',
  'G1 X10 Y0 Z2 F1500','; RESUME','G1 X8 Y0 Z2 F900','; END | strokes=3'
].join('\n');
assert.equal(parse(multi).idles,2);
reject(multi.replace('; RESUME\n',''),multi);
reject(multi.replace('; RESUME','; RESUME\n; RESUME'),multi);
reject(multi.replace(/^; TRAVEL .*\n/m,''),multi);
reject(multi.replace('strokes=3','strokes=1'),multi);
reject(multi.replace('Z2 F900','Z3 F900'),multi);
console.log('PASS 4 examples, helix, multi-stroke and legacy pairing, '+rejected+' rejected mutations');
for (const filename of process.argv.slice(2)) {
  const input = parse(read(filename));
  const csv = filename.replace(/\.gcode(?:\.txt)?$/i,'.flow.csv');
  if (csv !== filename && fs.existsSync(csv)) {
    const result = readFlow(read(csv),input);
    assert.equal(result.reduce((s,t)=>s+(t?.parts.length||0),0),input.ramps);
  }
  console.log('PASS',path.basename(filename),input.pts.length,'points',input.arcs.length,'turns',input.ramps,'ramps');
}
