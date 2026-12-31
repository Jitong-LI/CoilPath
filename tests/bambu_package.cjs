// Independent reader: Python's zip/XML/JSON/zlib, and Node's native MD5.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const {bambuPackage} = require('../src/bambu-package.js');
const browser = vm.createContext({TextEncoder});
for (const name of ['bambu-templates','bambu-package']) {
  vm.runInContext(fs.readFileSync(require.resolve('../src/'+name+'.js'),'utf8'),browser);
}
const read = String.raw`
import hashlib, io, json, struct, sys, xml.etree.ElementTree as ET, zipfile, zlib
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None and len(set(z.namelist()))==len(z.namelist())==17
    assert not any('filament_settings_' in key for key in z.namelist())
    for key in z.namelist():
        raw=z.read(key)
        if key.endswith(('.xml','.rels','.model')) or raw.startswith(b'<?xml'):
            ET.fromstring(raw)
        if key.endswith('.png'):
            assert raw[:8]==b'\x89PNG\r\n\x1a\n'
            pos=8
            while pos<len(raw):
                n,kind=struct.unpack('>I4s',raw[pos:pos+8])
                content=raw[pos+8:pos+8+n]
                assert zlib.crc32(kind+content)==struct.unpack('>I',raw[pos+8+n:pos+12+n])[0]
                if kind==b'IDAT':
                    size=128 if 'small' in key else 512
                    pixels=zlib.decompress(content)
                    assert len(pixels)==size*(size+1) and pixels.count(1)>30
                pos+=n+12
            assert kind==b'IEND' and pos==len(raw)
    def read(s): return z.read('Metadata/'+s)
    g=read('plate_1.gcode')
    checksum=read('plate_1.gcode.md5').decode()
    assert hashlib.md5(g).hexdigest()==checksum
    s=ET.fromstring(read('slice_info.config'))
    p=json.loads(read('plate_1.json'))
    c=json.loads(read('project_settings.config'))
    assert p['bbox_all']==[110,115,114,117] and p['first_layer_time']==1.25
    assert s.find('.//layer_filament_list').get('layer_ranges')=='0 1'
    assert s.find('.//object').get('identify_id')==str(p['bbox_objects'][0]['id'])
    assert s.find('.//filament').get('used_m')=='0.000200'
    assert s.find('.//metadata[@key="prediction"]').get('value')=='363'
    assert c['initial_layer_line_width']==c['line_width']=='0.6'
    assert c['nozzle_diameter']==['0.4']
    assert c['print_settings_id']=='0.20mm Standard @BBL '+c['printer_model'].split()[-1]
    assert ('; print_settings_id = '+c['print_settings_id']+'\n').encode() in g
    print(json.dumps([checksum,c['filament_settings_id'][0],len(s.findall('.//warning'))]))
`;
const body = ['G90','G21','M83','M106 S0','G0 Z2.2 F1200','G0 X110 Y115 F6000','G0 Z0.2 F600',
  '; CHANGE_LAYER','; Z_HEIGHT: 0.2','; LAYER_HEIGHT: 0.2','M73 L1',
  'G1 X114 Y115 Z0.2 E0.1 F1000','; CHANGE_LAYER','; Z_HEIGHT: 0.4','; LAYER_HEIGHT: 0.2','M73 L2',
  'G1 X114 Y117 Z0.4 E0.1 F1100'].join('\n');
const job = {model:'H2S',material:'PLA Basic',body,bbox:[110,115,114,117],height:.4,layerHeight:.2,
  width:.6,speed:1100/60,firstLayerSpeed:1000/60,layers:2,filament:.2,seconds:2.5,firstLayerSeconds:1.25};
for (const model of ['H2S','A1']) for (const material of ['PLA Basic','PLA Lite']) {
  const test={...job,model,material};
  const {gcode,archive}=bambuPackage(test);
  const web=browser.bambuPackage(test);
  assert.equal(web.gcode,gcode);
  assert(Buffer.from(archive).equals(Buffer.from(web.archive)));
  assert(!/@@|P1S|\.3mf|\.stl|GH_custom_path|NaN|Infinity/.test(gcode));
  assert(gcode.includes('; CUSTOM_TOOLPATH_START\n'+body+'\n; CUSTOM_TOOLPATH_END'));
  assert(gcode.includes('; total layer number: 2\n'));
  assert(gcode.includes('; max_z_height: 0.400\n'));
  assert(gcode.includes('X104.700 Y109.700 I14.600 J12.600'));
  assert(gcode.includes(model==='H2S'?'G1 Z132.500':'G1 X0 Y116.000'));
  const result=spawnSync('python3',['-c',read],{input:archive,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),[crypto.createHash('md5').update(gcode).digest('hex'),
    'Bambu '+material+' @BBL '+model,model==='H2S' && material==='PLA Lite'?0:1]);
}
for (const bad of [{model:'X1'},{material:'PETG'},{height:327.501},{model:'A1',height:254.001},
  {bbox:[0,10,90,10]},{speed:Infinity},{width:NaN},{body:'M82'},{body:body+'\n; CUSTOM_TOOLPATH_END'}]) {
  assert.throws(()=>bambuPackage({...job,...bad}),/Bambu V2:/);
}
console.log('Bambu V2 package: 4 profiles, browser/Node parity, offline readback and rejection checks passed.');
