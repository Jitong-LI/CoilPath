// CoilPath · Jitong-LI · https://github.com/Jitong-LI/CoilPath
// Noncommercial use under LICENSE. Retain attribution and mark modifications.
// Input is a validated viewer job. For equal sections rampOverlap() matches
// the exporter. For different pitches intersect the two footprints in Z.
// No geometry, machine settings or mutable analysis state live on the job.
function analyzePath(j) {
  const {pts, layer, moves, cmd, table, arcs, w, profile, raw} = j;
  const segments = new Array(pts.length);
  const layers = [];
  // A layer here means the paths carrying that LAYER number. A 50-section
  // helix has 49 such laps. RAW groups are strokes in source order, without
  // any layer relationship. Travel belongs to the destination group.
  const summary = (number, first) => ({
    layer: number, first, last: first, print: 0, travel: 0, seconds: 0,
    volume: 0, nominalVolume: 0, nominal: false
  });
  const total = summary(null, 0);
  const degrees = 180 / Math.PI;
  const defaultArea = j.area || table?.[0]?.parts[0]?.area;
  const crossSection = h => profile === 2 ? w*h :
    profile === 1 ? h*(w-h) + Math.PI*h*h/4 : Math.PI*w*h/4;

  // Geometric percentage of the current footprint in the previous one.
  // Width offsets are unsigned, and neither shape simulates material flow.
  function overlapFraction(dx,dz,h,lowerH) {
    if (Math.abs(h-lowerH)<1e-7) return rampOverlap(dx,dz,section);
    const lo=Math.max(-h/2,dz-lowerH/2), hi=Math.min(h/2,dz+lowerH/2);
    if (dx>=w || lo>=hi) return 0;
    if (profile===2) return (hi-lo)*(w-dx)/(w*h);
    const halfWidth=(y,H)=>{
      const f=Math.sqrt(Math.max(0,1-4*y*y/(H*H)));
      return profile===1 ? (w-H+H*f)/2 : w*f/2;
    };
    let sum=0;
    const dy=(hi-lo)/128;
    for(let i=0;i<128;i++) {
      const y=lo+dy*(i+.5), a=halfWidth(y,h), b=halfWidth(y-dz,lowerH);
      sum+=Math.max(0,Math.min(2*a,2*b,a+b-dx));
    }
    return dy*sum/crossSection(h);
  }

  // A hierarchy of XY bounds for contiguous runs of deposited segments.
  // Only the layer directly below the current layer needs an index. Bounds
  // include segment interiors, so long un-subdivided edges are not missed.
  function indexLayer(first, last) {
    if (last-first >= 12) {
      const mid = Math.floor((first+last)/2);
      const left = indexLayer(first, mid), right = indexLayer(mid+1, last);
      if (!left || !right) return left || right;
      return {left, right,
        minX: Math.min(left.minX, right.minX), maxX: Math.max(left.maxX, right.maxX),
        minY: Math.min(left.minY, right.minY), maxY: Math.max(left.maxY, right.maxY)};
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i=first; i<=last; i++) {
      if (segments[i].travel) continue;
      const a = pts[i-1], b = pts[i];
      minX = Math.min(minX, a[0], b[0]); maxX = Math.max(maxX, a[0], b[0]);
      minY = Math.min(minY, a[1], b[1]); maxY = Math.max(maxY, a[1], b[1]);
    }
    return minX === Infinity ? null : {first, last, minX, maxX, minY, maxY};
  }
  function bound(node, x, y) {
    const dx = Math.max(0, node.minX-x, x-node.maxX);
    const dy = Math.max(0, node.minY-y, y-node.maxY);
    return dx*dx + dy*dy;
  }
  function visit(node, x, y, hit) {
    if (node.left) {
      const a = node.left, b = node.right, d1 = bound(a,x,y), d2 = bound(b,x,y);
      if (Math.min(d1,d2) > hit.d2) return;
      visit(d1 <= d2 ? a : b, x, y, hit);
      if (Math.max(d1,d2) <= hit.d2) visit(d1 <= d2 ? b : a, x, y, hit);
      return;
    }
    for (let i=node.first; i<=node.last; i++) {
      const s = segments[i];
      if (s.travel) continue;
      const a = pts[i-1], b = pts[i], u = x-a[0], v = y-a[1];
      const vx = b[0]-a[0], vy = b[1]-a[1], d = vx*vx+vy*vy;
      // Repeated XY / vertical joins: choose the most recent deposition.
      const t = d ? Math.max(0, Math.min(1,(u*vx+v*vy)/d)) : 1;
      const dx = u-t*vx, dy = v-t*vy, d2 = dx*dx+dy*dy;
      if (d2 > hit.d2) continue;
      const time = s.time-(1-t)*s.seconds;
      if (d2 === hit.d2 && time <= hit.time) continue;
      hit.d2 = d2;
      hit.z = a[2]+t*(b[2]-a[2]);
      hit.time = time;
    }
  }
  let current, below = null, section = j, area, arcIndex = 0;
  for (let i=0; i<pts.length; i++) {
    const b = pts[i], a = i ? pts[i-1] : b;
    const vx=b[0]-a[0], vy=b[1]-a[1], vz=b[2]-a[2];
    const length = Math.hypot(vx,vy,vz);
    const kind = moves[i], travel = kind === 'travel';
    const feed = Number(cmd[i].slice(cmd[i].lastIndexOf(' F')+2));
    const seconds = length*60/feed;
    const time = total.seconds+seconds;
    if (!current || current.layer !== layer[i]) {
      below = !raw && current && current.layer+1 === layer[i] ?
        indexLayer(Math.max(1,current.first),current.last) : null;
      current = summary(layer[i],i);
      layers.push(current);
      const z = layer[i]-1;
      // A spiral lap bridges two successive section centres. The final
      // horizontal loop and open passes retain the nominal thickness.
      const pitch = j.layerZ && moves[i || 1] === 'spiral' ? j.layerZ[z+1]-j.layerZ[z] : j.h;
      const h = j.layerHeights?.[z] ?? pitch;
      // In RAW the bead dimensions still define volume, never layer pitch.
      current.localH = raw ? null : h;
      section = {w,h,profile};
      // Measured area is calibrated at H. Other pitches retain its ratio
      // to the nominal cross-section. This is still a geometric estimate.
      area = defaultArea ? defaultArea * (crossSection(h) / crossSection(j.h)) : crossSection(h);
    }
    const nominalVolume = travel ? 0 : length*area;
    let volume = nominalVolume, nominal = false;
    let targetPerMM = travel || !i ? 0 : area;
    let flow = feed*targetPerMM/1000;
    if (kind === 'ramp') {
      while (arcIndex < arcs.length && arcs[arcIndex].end < i) arcIndex++;
      const arc = arcs[arcIndex], group = table?.[arcIndex];
      const row = group?.parts[i-arc.start-arc.steps-1];
      if (row) {
        // Prefer the validated segment volume, including a valid zero.
        volume = row.volume ?? row.ds*area*(1-group.gain*row.overlap/100);
        targetPerMM = row.targetPerMM ?? volume/length;
        flow = row.flow ?? feed*targetPerMM/1000;
      } else nominal = true;
    }
    let angle = null;
    if (i > 1 && length && segments[i-1].length) {
      const c = pts[i-2];
      const dot = vx*(a[0]-c[0])+vy*(a[1]-c[1])+vz*(a[2]-c[2]);
      angle = Math.acos(Math.max(-1,Math.min(1,dot/(length*segments[i-1].length))))*degrees;
    }
    let gap = null, offset = null, overhang = null, overlap = null, delay = null;
    // Sample the middle of this move, then interpolate both height and clock
    // at the nearest projection on the preceding deposited layer. Offsets are
    // geometric indicators, not contact, stability or collision guarantees.
    if (below && !travel && i) {
      const hit = {d2:Infinity, z:0, time:-Infinity};
      visit(below,a[0]+vx/2,a[1]+vy/2,hit);
      gap = Math.abs(a[2]+vz/2-hit.z);
      offset = Math.sqrt(hit.d2);
      if (offset || gap) overhang = Math.atan2(offset,gap)*degrees;
      const fraction=overlapFraction(offset,gap,section.h,layers.at(-2).localH);
      overlap = Math.max(0,Math.min(100,100*fraction));
      delay = Math.max(0,total.seconds+seconds/2-hit.time);
    }
    segments[i] = {index:i, layer:layer[i], kind, travel, length, feed, seconds, time,
      localH:current.localH, area, targetPerMM, flow,
      volume, nominalVolume, nominal, gap, offset, overhang, overlap, delay, angle};
    for (const dest of [current, total]) {
      dest.last = i;
      if (travel) dest.travel += length;
      else dest.print += length;
      dest.seconds += seconds;
      dest.volume += volume;
      dest.nominalVolume += nominalVolume;
      if (nominal) dest.nominal = true;
    }
  }
  return {segments, layers, total, strategy:j.strategy??null, raw:!!raw};
}

// Coordinates remain in the paired motion file. movement_index refers to
// its G1 sequence, counted from the zero-length positioning move at index 0.
function pathAnalysisCSV(result, includeExtrusion=!!result.strategy) {
  const group=result.raw?'stroke':'layer';
  const base = 'movement_index,'+group+',kind,travel,length_mm,feed_mm_min,seconds,end_seconds,volume_mm3,nominal_volume_mm3,missing_ramp_table,gap_mm,offset_mm,overhang_deg,estimated_overlap_pct,delay_s,angle_deg';
  const rows = [base+(includeExtrusion?',local_h_mm,effective_mm2,target_mm3_per_mm,target_ml_min':'')];
  for (const s of result.segments) {
    const fields = [s.index,s.layer,s.kind,+s.travel,s.length,s.feed,s.seconds,s.time,
      s.volume,s.nominalVolume,+s.nominal,s.gap,s.offset,s.overhang,s.overlap,s.delay,s.angle];
    if (includeExtrusion) fields.push(s.localH,s.area,s.targetPerMM,s.flow);
    rows.push(fields.join(','));
  }
  return rows.join('\r\n')+'\r\n';
}
