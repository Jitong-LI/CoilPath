// Run from an extracted package with Node 18+:
// node tests/bends.cjs [extra-vessel.gcode ...]
// The baseline case is always checked. The extra files are local inputs only.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = filename => fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '');
const src = read(path.join(root, 'src', 'viewer.html'));
const between = (a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  assert(i >= 0 && j > i, 'Missing renderer section ' + a);
  return src.slice(i, j);
};
// Capture the actual float vertices sent to the WebGL context, not an
// independent implementation of the sweep. The external file is data only.
let vertices;
const viewer = new Function('gl',
  "'use strict'; let job;\n" +
  between('const sub=', 'let program,') +
  between('function verify(', 'function paint(') +
  'return {parse, draw(item){job=item; geometry()}}'
)({bufferData(_, v) {vertices = v;}});
const sub = (a,b) => a.map((x,k) => x - b[k]);
const norm = a => Math.hypot(...a);
const dot = (a,b) => a.reduce((s,x,k) => s + x*b[k], 0);
const area2 = (a,b,c) => {
  const [x,y,z] = sub(b,a), [u,v,w] = sub(c,a);
  return Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
};
function check(j) {
  const original = j.pts.flat();
  vertices = undefined;
  viewer.draw(j);
  assert(j.mesh && vertices && vertices.every(Number.isFinite), 'Expected finite bead geometry');
  assert.deepEqual(j.pts.flat(),original,'Preview changed the source path');
  const N = j.pts.length, count = j.stride/2-1;
  assert.equal(vertices.length,6*(N+(N-1)*j.stride));
  const ring = (i,m) => {
    const at = 6*(N + (i-1)*j.stride + m*2 + 1);
    return Array.from(vertices.subarray(at,at+3));
  };
  for(let i=0;i<N;i++) for(let k=0;k<3;k++)
    assert.equal(vertices[6*i+k],Math.fround(j.pts[i][k]),'Centerline changed');
  let edges=0, segments=0, inside=0;
  for(const turn of j.arcs) {
    const {start,steps,end,layer} = turn;
    assert(start>=2 && end+1<N && end>=start+steps);
    // Include the incoming edge, BOTH endpoints of the arc, the complete
    // ascending ramp and the first edge on the next horizontal contour.
    for(let i=start-1;i<=end;i++) {
      const travel=sub(j.pts[i+1],j.pts[i]);
      assert(norm(travel)>0 && !j.jump[i+1]);
      for(let m=0;m<count;m++) {
        const a=ring(i,m), b=ring(i+1,m), c=ring(i,m+1), d=ring(i+1,m+1);
        const label='layer '+layer+' step '+(i-start)+' vertex '+m;
        assert(dot(sub(b,a),travel)>0,'Reversed or collapsed sweep edge at '+label);
        assert(area2(a,b,c)>0 && area2(c,b,d)>0,'Degenerate triangle at '+label);
        edges++;
      }
      segments++;
      if(i>start && i<start+steps-1)inside++;
    }
    // Outer half of the initial cross-section still reaches full nominal
    // height. The two extreme points have opposite local height signs.
    const sample=j.profile===1 && j.w>j.h ? count/2-1 : count/4;
    const reach=[sample,sample+count/2].map(m=>norm(sub(ring(start,m),j.pts[start])));
    const expected=j.profile===1 && j.w>j.h ? Math.hypot(j.w-j.h,j.h)/2 : j.h/2;
    assert(Math.abs(Math.max(...reach)-expected)<.0002,'Changed outer envelope on layer '+layer);
  }
  console.log('PASS profile %d | %d turns | %d internal arc segments | %d segments with transitions | %d forward mesh edges',
    j.profile,j.arcs.length,inside,segments,edges);
}
const example=path.join(root,'examples','InclinedMotion.gcode.txt');
for(const filename of [example,...process.argv.slice(2)]){
  const gcode=read(filename);
  const j=viewer.parse(gcode);
  assert.equal(j.arcs.length,(gcode.match(/^; TURN /gm)||[]).length);
  assert(j.arcs.length>0,'No fitted arcs in '+path.basename(filename));
  if(filename===example)assert.equal(j.arcs.length,19);
  console.log(path.basename(filename));
  for(const profile of [0,1,2])check({...j,profile});
}
