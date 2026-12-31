"""Exercise local PNG/JPEG decoding, neutral alpha, conversion and error handling."""
from pathlib import Path
from viewer_test import chrome_path
import re, subprocess, tempfile, base64,zlib,os
root=Path(__file__).resolve().parents[1]
js="""
(async()=>{
 const test=(v,l)=>{if(!v)throw Error(l)};
 try{
 const c=document.createElement('canvas');c.width=c.height=32;
 const a=c.getContext('2d');
 a.fillStyle='black';a.fillRect(0,0,16,32);a.fillStyle='white';a.fillRect(16,0,16,32);
 a.clearRect(16,16,16,16);a.fillStyle='#808080';a.fillRect(0,16,16,16);
 const file=type=>new File([Uint8Array.from(atob(c.toDataURL(type).split(',')[1]),x=>x.charCodeAt(0))],'example',{type});
 $('size').value='32';
 await readImage(file('image/png'));test(!invalid,'decode');
 const code=$('code').value,at=i=>atob($('code').value.split(':')[3]).charCodeAt(i);
 test(at(0)===0&&at(31)===255&&at(1023)===128&&at(992)===128,'levels');
 $('invert').click();test(at(0)===255&&at(31)===0&&at(1023)===128,'invert');
 await readImage(file('image/jpeg'));test(!invalid&&at(0)>240,'jpeg');
 for (const f of [new File(['bad'],'a',{type:'image/png'}),new File(['x'],'b',{type:'image/svg+xml'}),{size:12*1024*1024+1,type:'image/png'}]){
   await readImage(f);test(invalid&&!$('code').value&&$('copy').disabled,'invalid')
 }
 $('reset').click();$('lang').click();test(en&&!invalid&&document.documentElement.scrollWidth<=innerWidth,'lang or overflow');
 $('size').value='128';paint();test(atob($('code').value.split(':')[3]).length===16384,'resample');
 document.body.textContent='RESULT=' + code;
 }catch(e){document.body.textContent='FAILED='+String(e)}
})();
"""
for w in [1250,450]:
 with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'run.html'
    p.write_text((root/'Texture.html').read_text().replace('</script>',js+'</script>'))
    dom=subprocess.run([chrome_path(),'--headless','--disable-background-networking','--no-first-run','--disable-extensions','--window-size=%d,930'%w,'--user-data-dir='+td+'/profile','--virtual-time-budget=12000','--dump-dom',p.as_uri()],capture_output=True,timeout=60,check=True).stdout.decode()
    found=re.search(r'RESULT=(CPIMG1:32:\d+:[A-Za-z0-9+/=]+)',dom)
    assert found,dom[-190:]
    banner,n,cs,s=found[1].split(':')
    data=base64.b64decode(s,validate=True)
    assert data==(bytes(16)+b'\xff'*16)*16+b'\x80'*512 and zlib.adler32(data)==int(cs)
    if os.environ.get('CP_MAP'):Path(os.environ['CP_MAP']).write_text(found[1])
    print('PASS texture image check',w,len(data),cs)
