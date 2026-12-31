// Offline port of the Bambu V2 package writer. Takes generated, validated
// CoilPath machine moves only. No network access, device discovery or upload.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./bambu-templates.js'));
  else root.bambuPackage = factory(root.CoilPathBambuTemplates).bambuPackage;
})(globalThis, function (templates) {
  'use strict';
  const bytes = text => new TextEncoder().encode(text);
  const check = (ok, reason) => { if (!ok) throw new Error('Bambu V2: ' + reason); };
  const join = chunks => {
    const data = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let cursor = 0;
    for (const c of chunks) { data.set(c, cursor); cursor += c.length; }
    return data;
  };
  // RFC 1321. The Bambu 3MF container requires this legacy compatibility
  // checksum for the exact UTF-8 toolpath bytes. It does not sign the job.
  function md5(data) {
    const input = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
    input.set(data); input[data.length] = 128;
    const view = new DataView(input.buffer);
    view.setUint32(input.length - 8, data.length * 8, true);
    view.setUint32(input.length - 4, Math.floor(data.length / 0x20000000), true);
    const k = Array.from({length:64}, (_,i) => Math.abs(Math.sin(i + 1)) * 0x100000000 | 0);
    const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
    const h = [0x67452301,0xefcdab89,0x98badcfe,0x10325476];
    for (let off = 0; off < input.length; off += 64) {
      let [a,b,c,d] = h;
      for (let i = 0; i < 64; ++i) {
        let f, j;
        if (i < 16) { f = b & c | ~b & d; j = i; }
        else if (i < 32) { f = d & b | ~d & c; j = 5*i + 1; }
        else if (i < 48) { f = b ^ c ^ d; j = 3*i + 5; }
        else { f = c ^ (b | ~d); j = 7*i; }
        const s = shifts[(i >> 4) * 4 + (i & 3)];
        const t = a + f + k[i] + view.getUint32(off + 4*(j & 15), true) | 0;
        a = d; d = c; c = b; b = b + ((t << s) | (t >>> (32 - s))) | 0;
      }
      h[0] = h[0]+a|0; h[1] = h[1]+b|0; h[2] = h[2]+c|0; h[3] = h[3]+d|0;
    }
    return h.map(v => [0,8,16,24].map(s => ((v >>> s) & 255).toString(16).padStart(2,'0')).join('')).join('');
  }
  const crcTable = Uint32Array.from({length:256}, (_,n) => {
    for (let i=0; i<8; ++i) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });
  function crc32(data) {
    let n = -1;
    for (const v of data) n = crcTable[(n ^ v) & 255] ^ (n >>> 8);
    return (n ^ -1) >>> 0;
  }
  const le16 = n => Uint8Array.of(n,n>>>8);
  const le32 = n => Uint8Array.of(n,n>>>8,n>>>16,n>>>24);
  const be32 = n => le32(n).reverse();

  // ZIP STORE with fixed date 1980-01-01. Identical inputs give identical files.
  function zip(files) {
    const parts = [], directory = [];
    let offset = 0;
    for (const [name, raw] of Object.entries(files)) {
      const path = bytes(name), data = typeof raw === 'string' ? bytes(raw) : raw;
      const length = le32(data.length);
      const meta = join([le16(20),le16(0x800),le16(0),le16(0),le16(33),
        le32(crc32(data)),length,length,le16(path.length),le16(0)]);
      const head = join([le32(0x04034b50),meta,path]);
      parts.push(head,data);
      directory.push(join([le32(0x02014b50),le16(20),meta,new Uint8Array(10),le32(offset),path]));
      offset += head.length + data.length;
    }
    const index = join(directory), count = le16(directory.length);
    check(offset + index.length < 0xffffffff, 'ZIP size limit exceeded');
    return join([...parts,index,le32(0x06054b50),le32(0),count,count,le32(index.length),le32(offset),le16(0)]);
  }

  // Indexed PNG with uncompressed DEFLATE blocks. Works without a DOM/canvas.
  function png(size, scan) {
    function chunk(type, data) {
      const block = join([bytes(type), data]);
      return join([be32(data.length), block, be32(crc32(block))]);
    }
    const stream = [Uint8Array.of(120,1)];
    for (let pos = 0; pos < scan.length; pos += 65535) {
      const block = scan.subarray(pos, pos+65535);
      stream.push(Uint8Array.of(+(pos+block.length === scan.length)), le16(block.length), le16(~block.length), block);
    }
    let a=1,b=0;
    for (const v of scan) { a=(a+v)%65521; b=(b+a)%65521; }
    stream.push(be32((b<<16)|a));
    return join([Uint8Array.of(137,80,78,71,13,10,26,10),
      chunk('IHDR', join([be32(size),be32(size),Uint8Array.of(8,3,0,0,0)])),
      chunk('PLTE', Uint8Array.of(255,255,255,29,116,112)),chunk('tRNS',Uint8Array.of(0,255)),
      chunk('IDAT',join(stream)),chunk('IEND',new Uint8Array())]);
  }

  function preview(job, size) {
    const [x0,y0,x1,y1] = job.bbox, scale = size*.88/Math.max(job.width,x1-x0,y1-y0);
    const pixels = new Uint8Array(size*(size+1));
    let x,y;
    for (const move of job.body.matchAll(/^G[01] +([^;\r\n]+)/gm)) {
      const line=move[1], mx=/\bX([-+.\d]+)/.exec(line), my=/\bY([-+.\d]+)/.exec(line);
      const u=mx ? size/2+(+mx[1]-(x0+x1)/2)*scale : x;
      const v=my ? size/2-(+my[1]-(y0+y1)/2)*scale : y;
      if ((mx || my) && x!==undefined && y!==undefined && /\bE\+?[.\d]/.test(line)) {
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))));
        check(n <= size, 'motion exceeds preview bounds');
        for (let i=0; i<=n; i++) {
          const px=Math.round(x+i*(u-x)/n), py=Math.round(y+i*(v-y)/n);
          if (px>=0 && px<size && py>=0 && py<size) pixels[py*(size+1)+1+px]=1;
        }
      }
      x=u; y=v;
    }
    return png(size,pixels);
  }

  function bambuPackage(job) {
    const {model,material,body,bbox,height,layerHeight,width,speed,layers,filament,seconds} = job;
    const key = model + '/' + material, t = templates && templates[key];
    check(t && ['H2S','A1'].includes(model) && ['PLA Basic','PLA Lite'].includes(material),'unsupported profile');
    check(typeof body === 'string' && !/CUSTOM_TOOLPATH_|@@|\0/.test(body) &&
      ['G90','G21','M83'].every(c => new RegExp('^' + c + '\\b','m').test(body)), 'invalid body or modes');
    check(Array.isArray(bbox) && bbox.length===4 && bbox.every(Number.isFinite),'invalid bounding box');
    const [x0,y0,x1,y1] = bbox, h2 = model==='H2S';
    const bedX=h2?340:256, bedY=h2?320:256, maxZ=h2?340:256;
    const firstSpeed=job.firstLayerSpeed ?? speed;
    check([height,layerHeight,width,speed,firstSpeed,filament,seconds].every(v=>Number.isFinite(v)&&v>0) &&
      Number.isSafeInteger(layers) && layers>0 && layerHeight<=.4 && width>=layerHeight && width<=1.2,
      'invalid dimensions or estimates');
    check(x1>=x0 && y1>=y0 && x0>=width/2 && y0>=width/2 && x1<=bedX-width/2 && y1<=bedY-width/2 &&
      height<=(h2?327.5:254), 'job exceeds print envelope');
    const pad=width/2+5, bx=Math.max(0,x0-pad), by=Math.max(0,y0-pad);
    const prediction=Math.ceil(seconds+360), minutes=Math.ceil(prediction/60);
    const params={
      BX:bx, BY:by, BW:Math.min(bedX,x1+pad)-bx, BH:Math.min(bedY,y1+pad)-by,
      LIFT:height+(h2?.4:.5), CY:(y0+y1)/2,
      FINISH1:h2?Math.max(132.5,height+12.5):Math.min(256,height+100),
      FINISH2:h2?Math.max(130.5,height+10.5):height+100<256?height+98:256
    };
    if (h2) params.PARK=height+10;
    check(['LIFT','PARK','FINISH1','FINISH2'].every(k=>!(k in params)||params[k]<=maxZ), 'end position exceeds printer height');
    function fill(source) {
      return source.replace(/@@(\w+)@@/g, (_,k)=> k==='MINUTES'?minutes:params[k].toFixed(3));
    }
    const volume=filament*Math.PI*1.75**2/4000, grams=volume*Number(t.settings.filament_density[0]);
    const headers={
      'model printing time': Math.ceil(seconds/60)+'m; total estimated time: '+minutes+'m',
      'total layer number':layers, 'max_z_height':height.toFixed(3),
      'total filament length [mm] ':filament.toFixed(3),
      'total filament volume [cm^3] ':volume.toFixed(5),
      'total filament weight [g] ':grams.toFixed(3)
    };
    let prefix=fill(t.start);
    for (const [label,value] of Object.entries(headers)) {
      const field='; '+label+': 0\n';
      check(prefix.includes(field),'missing header '+label);
      prefix=prefix.replace(field,'; '+label+': '+value+'\n');
    }
    const settings={...t.settings};
    if(Math.abs(layerHeight-.2)>1e-8) {
      settings.print_settings_id='CoilPath '+(+layerHeight.toFixed(5))+'mm @BBL '+model;
      prefix=prefix.replace(/^; print_settings_id = .*$/m,'; print_settings_id = '+settings.print_settings_id);
    }
    const print={
      layer_height:layerHeight,initial_layer_print_height:layerHeight,
      line_width:width,initial_layer_line_width:width,outer_wall_line_width:width,inner_wall_line_width:width,
      outer_wall_speed:speed,inner_wall_speed:speed,initial_layer_speed:firstSpeed
    };
    for (const [name,n] of Object.entries(print)) {
      const value=String(+n.toFixed(6));
      settings[name]=Array.isArray(settings[name]) ? settings[name].map(()=>value) : value;
      const rx=new RegExp('^; '+name+' = .*$','m'), line='; '+name+' = '+value;
      prefix=rx.test(prefix)?prefix.replace(rx,line):prefix.replace('; CONFIG_BLOCK_END',line+'\n; CONFIG_BLOCK_END');
    }
    const gcode=prefix+'; CUSTOM_TOOLPATH_START\n'+body+(body.endsWith('\n')?'':'\n')+'; CUSTOM_TOOLPATH_END'+fill(t.end);
    check(!gcode.includes('@@'),'invalid template parameters');
    const raw=bytes(gcode);
    const first=job.firstLayerSeconds ?? seconds/layers;
    check(Number.isFinite(first) && first>=0,'invalid first layer time');
    const stats={prediction,weight:grams.toFixed(3),first_layer_time:first.toFixed(3)};
    const slice=t.slice.replace(/key="(prediction|weight|first_layer_time)" value="0"/g,
      (_,k)=>'key="'+k+'" value="'+stats[k]+'"')
      .replace(/used_m="0"/g,'used_m="'+(filament/1000).toFixed(6)+'"')
      .replace(/used_g="0"/g,'used_g="'+grams.toFixed(3)+'"')
      .replace(/layer_ranges="0 0"/g,'layer_ranges="0 '+(layers-1)+'"');
    const plate={
      bbox_all:bbox,bbox_objects:[{area:(x1-x0)*(y1-y0),bbox,id:1,layer_height:layerHeight,name:'CoilPath'}],
      bed_type:'textured_plate',filament_colors:settings.filament_colour,filament_ids:[0],
      first_extruder:0,first_layer_time:+first.toFixed(3),is_seq_print:false,nozzle_diameter:.4,version:2
    };
    const image=preview(job,512);
    const archive=zip({...t.files,
      'Metadata/project_settings.config':JSON.stringify(settings),
      'Metadata/slice_info.config':slice,'Metadata/plate_1.json':JSON.stringify(plate),
      'Metadata/plate_1.gcode':raw,'Metadata/plate_1.gcode.md5':md5(raw),
      'Metadata/plate_1.png':image,'Metadata/plate_1_small.png':preview(job,128),
      'Metadata/plate_no_light_1.png':image,'Metadata/top_1.png':image,'Metadata/pick_1.png':image
    });
    return {gcode,archive};
  }
  return {bambuPackage};
});
