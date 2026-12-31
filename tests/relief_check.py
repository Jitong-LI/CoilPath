#! python 3
"""Independent wall-coverage and inward-relief regression. Rhino 8, active mm document.
The synthetic image has 32x32 black pixels. For concentric CCW circles, an inward
displacement r collapses a circle; any displacement larger than r reverses its tangents.
"""
import base64
import json
import math
from pathlib import Path
import shutil
import tempfile
import zlib


def need(ok, why):
    if not ok:
        raise AssertionError(why)


def run():
    import Rhino
    import Grasshopper as GH
    from GH_IO.Serialization import GH_Archive
    R = Rhino.Geometry
    P = R.Point3d
    need(Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem == Rhino.UnitSystem.Millimeters, 'Use mm')
    pixels=bytes(32*32)
    black='CPIMG1:32:'+str(zlib.adler32(pixels))+':'+base64.b64encode(pixels).decode('ascii')
    script=ROOT/'tests'/'rhino_test.py'
    ns=dict(__file__=str(script),__name__='qa')
    setup=script.read_text().split('    # Every object belongs')[0]
    exec(setup+'    return solve,settings,click,val,count,controls\n',ns)
    results=[]
    for language in ['CoilPath.gh','CoilPath.en.gh']:
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/language
            shutil.copyfile(ROOT/language,path)
            archive=GH_Archive()
            need(archive.ReadFromFile(str(path)), 'Open GH')
            doc=GH.Kernel.GH_Document()
            try:
                need(archive.ExtractObject(doc,'Definition'), 'Read GH')
                doc.FilePath=str(path)
                solve,settings,click,val,count,controls=ns['check'](doc,path.parent)
                def image(code):
                    field=controls['ImageField']
                    field.UserText=code
                    field.ExpireSolution(False)
                def save(name):
                    payload=click(True).read_bytes()
                    target=OUT/(name+'.gcode')
                    if language=='CoilPath.gh':
                        target.write_bytes(payload)
                    else:
                        need(target.read_bytes()==payload,'Bilingual parity '+name)
                def blocked(label,**kwargs):
                    settings(**kwargs)
                    doc.NewSolution(False)
                    need(not count('Code') and not count('FlowPlan'), 'Unblocked export: '+label)
                    need(count('Report')>0 and count('File')>0,'No message for '+label)
                    click(False)
                    results.append([language,label,'blocked'])
                    print(results[-1],file=LOGFILE,flush=True)
                settings(Mode=5,H=1,W=1,Feed=900,Auto=True,AutoRadius=True,Adaptive=False,EaseSeam=False,
                         TextureFrom=0,TextureTo=0,Twist=0,Layer=0,Profile=0,AllowGaps=False)
                controls['Models'].PersistentData.Clear()
                for z in [0,1,2]:
                    circle=R.ArcCurve(R.Circle(P(0,0,z),2))
                    controls['Models'].PersistentData.Append(GH.Kernel.Types.GH_Curve(circle),
                                                             GH.Kernel.Data.GH_Path(0))
                controls['Models'].ExpireSolution(False)
                image(black)
                for spiral in [True,False]:
                    preview_off=None
                    for bead in [False,True]:
                        name=('spiral' if spiral else 'loops')+('-mesh' if bead else '-line')
                        coords=solve(name,Spiral=spiral,Bead=bead,Ripple=.25)
                        need((count('Stroke'),count('Travel'),count('Sections'))==(1,0,3),name)
                        need(count('Beads')==((2 if spiral else 3) if bead else 0),'Mesh '+name)
                        o=val('Origin')[0]
                        need(all(abs(math.hypot(x+o.X,y+o.Y)-1.75)<.001 for x,y,z in coords),
                             'Expected true 0.25 mm inward displacement')
                        need(abs(coords[-1][2]-2)<.0002,'Final height')
                        if not bead:
                            preview_off=val('Code')
                        else:
                            need(val('Code')==preview_off,'Preview changed XYZ motion')
                        save('relief-'+name)
                        results.append([language,name,'pass',len(coords)])
                        for amplitude in (2,3):
                            blocked(name+'-inward-'+str(amplitude),Ripple=amplitude)
                def wall(y,z0,z1):
                    line=R.LineCurve(P(0,y,z0),P(100,y,z0))
                    return R.Surface.CreateExtrusion(line,R.Vector3d(0,0,z1-z0)).ToBrep()
                a,b=wall(0,0,10),wall(100,9.3,11.8)
                image('OFF')
                settings(Mode=0,H=2,W=4,Ripple=0,Bead=True,Spiral=True)
                for name,obj,n,z0 in [('A',a,5,1),('B',b,1,10.3)]:
                    solve('wall-'+name,Models=[obj])
                    need(count('Sections')==n and abs(val('Origin')[0].Z-z0)<.0001,'Single '+name)
                    save('relief-wall-'+name)
                # Sampling the union at 1,3,5,7,9 misses B completely. No global
                # empty layer exists. AllowGaps may never waive source coverage.
                for i,pair in enumerate([[a,b],[b,a]]):
                    for allow in (False,True):
                        blocked('missing-source-'+str(i)+'-allow-'+str(allow),Models=pair,AllowGaps=allow)
                # A valid second wall is still exportable with explicit consent.
                solve('two-covered',Models=[a,wall(100,0,10)],AllowGaps=True)
                need(count('Sections')==10 and count('Travel')>0,'Both sources represented')
                save('relief-covered')
                results.append([language,'both','pass',count('Sections')])
            finally:
                doc.Dispose()
    (OUT/'relief.json').write_text(json.dumps(results,indent=2))
    print('PASS: inward texture limits, source coverage, preview and export',file=LOGFILE,flush=True)


if __name__=='__main__':
    run()
