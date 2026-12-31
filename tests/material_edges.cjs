// Exercise the original browser functions in Node without Chromium.
// Run from any directory with: node tests/material_edges.cjs
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const page=fs.readFileSync(path.join(__dirname,'..','Materials.html'),'utf8');
const a=page.indexOf('const $='),b=page.indexOf('function plot(');
assert(a>0&&b>a);
const config={h:1,w:1,feed:100,length:200,profile:2};
const document={getElementById:id=>({value:String(config[id]),checked:Boolean(config[id])})};
const {fit,predict,parseMeasurements,checkData,schema}=new Function('document',page.slice(a,b)+'\nreturn {fit,predict,parseMeasurements,checkData,schema};')(document);
let checked=0;
function calibration(rows){
  const text=schema+'\n'+rows.map(row=>'synthetic,Test,rpm,'+row).join('\n');
  return fit(checkData(parseMeasurements(text)));
}
function check(m,feeds){
  for(const [feed,expected] of feeds){
    config.feed=feed;
    const {setting:u}=predict(m);
    assert(expected===null ? u===null : u!==null&&Math.abs(u-expected)<1e-12,
      'F='+feed+' expected '+expected+', got '+u);
    checked++;
  }
}
// Straight line Q = 0.1 u. Both limits must be selectable. Neighbouring
// representable input feeds outside them must still be rejected.
const regular=calibration(['1,60,0.1,,','2,60,0.2,,','3,60,0.3,,']);
assert.deepEqual([regular.q_min,regular.q_max],[0.1,0.3]);
assert.deepEqual(JSON.parse(JSON.stringify(regular)),regular);
check(regular,[[100,1],[300,3],[200,2],[99.99999999999999,null],[300.00000000000006,null],
 [99.9999999,null],[300.0000001,null]]);
const upper=calibration(['1,60,0.01,,','2,60,0.03,,','3,60,0.05,,']);
assert.deepEqual([upper.q_min,upper.q_max],[0.01,0.05]);
check(upper,[[10,1],[50,3],[9.999999999999998,null],[50.00000000000001,null]]);
// Negative intercept. Cancellation in Q at the first setting can move its last bits.
const steep=calibration(['3,60,0.41,,','2,60,0.21,,','1,60,0.01,,']);
check(steep,[[10,1],[410,3],[9.999999999999998,null],[410.00000000000006,null]]);
// Replicates, mixed volume/mass and fractional duration. Fit is exactly 0.1 u.
const repeated=calibration(['1,3,,0.01,2','2,60,0.1,,','2,20,0.1,,','3,30,,0.45,3']);
check(repeated,[[100,1],[300,3],[99.99999999999999,null],[300.00000000000006,null]]);
// Positive residual at the middle setting: the lower fitted bound 0.11
// and the upper observed bound 0.30, not the untrimmed model interval.
const mid=calibration(['1,60,0.10,,','2,60,0.23,,','3,60,0.30,,']);
check(mid,[[110,1],[300,2.9],[109.99999999999999,null],[300.00000000000006,null]]);
const inverse=calibration(['1,60,0.10,,','2,60,0.17,,','3,60,0.30,,']);
check(inverse,[[100,1.1],[290,3],[99.99999999999999,null],[290.00000000000006,null]]);
// Do not introduce a fixed mL/min tolerance at low flow.
const tiny=calibration(['1,60,1e-9,,','2,60,2e-9,,','3,60,3e-9,,']);
Object.assign(config,{override:true,sampleVolume:'1e-9',sampleLength:100});
check(tiny,[[100,1],[300,3],[99.99999999999999,null],[300.00000000000006,null]]);
console.log('PASS',checked,'decimal material endpoints, repeated trials, strict no extrapolation');
