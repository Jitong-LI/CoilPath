// The references in this test use the original numeric samples and CSV,
// independently of the adapter's segment grouping and filament rounding.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {loadEngine}=require('../tools/inspect.cjs');
const {bambuConvert}=require('../src/bambu.js');
const {bambuPackage}=require('../src/bambu-package.js');
const engine=loadEngine();
const read=name=>fs.readFileSync(path.resolve(__dirname,'../examples/'+name),'utf8');
const convert=(j,options={})=>bambuConvert(j,{model:'H2S',material:'PLA Basic',scale:.1,...options},engine.analyzePath);
const sample=name=>engine.parse(read(name+'Motion.gcode.txt'));
const j=sample('Inclined');
assert.throws(()=>convert(j),/CSV/);
j.table=engine.readFlow(read('InclinedMotion.flow.csv'),j);
for(const variant of [{model:'A1 mini'},{material:'PC'},{scale:Infinity},{scale:NaN},{scale:.15},{scale:.01}])
  assert.throws(()=>convert(j,variant));
for(const invalid of [{idles:1},{raw:true},{measured:2},{jobId:null},{feed:6001},{feed:500},{table:[]},
  {pts:j.pts.map(([x,y,z])=>[x*100,y,z])},{pts:j.pts.map(([x,y,z])=>[x,y,z*1000])}])
  assert.throws(()=>convert({...j,...invalid}));
const k=.1,vol=j.h*k*((j.w-j.h)*k)+Math.PI*(j.h*k)**2/4,ratio=.98/(Math.PI*.875**2);
const coords=line=>line.split(' ').slice(1,4).map(x=>Number(x.slice(1)));
for(const name of ['Inclined','Vase','Wall','Slot']){
  const source=name==='Inclined'?j:sample(name);
  for(const model of ['H2S','A1']) {
    const result=convert(source,{model});
    const {body,bbox,filament,layers,height}=result;
    const [cx,cy]=model==='H2S'?[170,160]:[128,128];
    assert(Math.abs(bbox[0]+bbox[2]-2*cx)<1e-7&&Math.abs(bbox[1]+bbox[3]-2*cy)<1e-7);
    const strokes=body.split(/^; CP_LAYER /m),head=strokes.shift();
    assert.match(head,/^G90\nG21\nM83$/m);
    assert.equal(strokes.length,layers);
    assert.equal(strokes[0].includes('BASE'),source.moves[1]==='spiral');
    const xy=head.match(/^G0 X(\S+) Y(\S+)/m).slice(1,3).map(Number);
    let prev=[...xy,result.layerHeight],e=0;
    for(const [index,pass] of strokes.entries()){
      assert(!pass.includes('G0 '));
      const moves=pass.split('\n').filter(x=>x.startsWith('G1 '));
      assert(moves.length>0);
      for(const line of moves){
        const next=coords(line);
        assert(next[2]>=prev[2]&&next.some((x,i)=>x!==prev[i]));
        const emitted=Number(line.split(' E')[1].split(' ')[0]);
        assert(emitted>=0&&Number.isFinite(emitted));
        e+=emitted;
        if(!index)assert(Math.abs(next[2]-result.layerHeight)<1e-6);
        prev=next;
      }
      if(!index&&pass.includes('BASE'))assert.deepEqual(prev.slice(0,2),xy);
    }
    assert(Math.abs(e-filament)<1e-7&&Math.abs(prev[2]-height)<1e-5);
    // Slot has a spiral base and a final level pass. Include the extra
    // closed ring, then integrate only the unfilled height of both laps.
    let length=source.dist*k;
    const distance=(p,q)=>Math.hypot(...p.map((x,i)=>x-q[i]));
    if(source.moves[1]==='spiral'){
      const n=source.layer.lastIndexOf(1),pts=source.pts;
      assert.equal(n,source.layer.lastIndexOf(2)-n);
      let prev=[0,0,0];
      for(let i=1;i<=n;i++){
        const b=pts[i],a=pts[i-1],c=pts[i+n];
        const next=i===n?[0,0,0]:[b[0]-(c[0]-b[0])*i/n,b[1]-(c[1]-b[1])*i/n,0];
        length+=k*(distance(prev,next)-distance(a,b)*(1-(a[2]+b[2])/(2*source.h)));
        prev=next;
      }
      for(const seam of source.seams){
        const start=source.layer.indexOf(seam.layer)-1,stop=source.layer.lastIndexOf(seam.layer);
        for(let i=start+1;i<=stop;i++){
          const phase=(i-start-.5)/(stop-start);
          length-=k*distance(pts[i-1],pts[i])*phase;
        }
      }
    }
    for(const arc of source.arcs){
      const cuts=source.table[source.arcs.indexOf(arc)];
      for(const [n,row] of cuts.parts.entries()){
        const i=arc.start+arc.steps+1+n;
        const ds=distance(source.pts[i],source.pts[i-1]);
        length-=k*ds*cuts.gain*row.overlap/100;
      }
    }
    assert(Math.abs(e-length*vol*ratio)<1e-5, name+' emitted '+e+' expected '+length*vol*ratio);
    const pkg=bambuPackage(result);
    assert(pkg.gcode.includes(body));
    assert(!pkg.gcode.includes('0.16mm High Quality'));
    console.log(name,model,layers,'passes',e.toFixed(4),'mm filament');
  }
}
// A valid machine profile is independent of the source JSON's display labels.
const custom=bambuPackage(convert(j,{scale:.14})).gcode;
assert(custom.includes('; print_settings_id = CoilPath 0.28mm @BBL H2S'));
console.log('PASS Bambu path conversion, dimensions, E totals, pairing and rejection cases');
