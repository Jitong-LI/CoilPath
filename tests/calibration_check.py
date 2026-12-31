#! python 3
"""Frozen v0.7 gates for the Grasshopper calibration geometries.
Run in a millimetre Rhino document with ROOT, OUT and LOGFILE, as in adaptive_check.
Calibration is numerical and produces local XYZ motion only. No physical test is implied.
"""
import json
import math
from pathlib import Path
import shutil
import tempfile


def need(ok, reason):
    if not ok:
        raise AssertionError(reason)


def close(x, y, tol=.0002):
    return math.isfinite(x) and abs(x-y) <= tol


def run():
    import Rhino
    import Grasshopper as GH
    from GH_IO.Serialization import GH_Archive
    need(Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem == Rhino.UnitSystem.Millimeters, 'Use a mm document')
    script = ROOT/'tests'/'rhino_test.py'
    ns = dict(__file__=str(script), __name__='qa')
    setup = script.read_text().split('    # Every object belongs')[0]
    exec(setup+'    return solve,settings,click,val,count\n', ns)
    records = []
    for language in ['CoilPath.gh','CoilPath.en.gh']:
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/language
            shutil.copyfile(ROOT/language,path)
            archive = GH_Archive()
            need(archive.ReadFromFile(str(path)), 'Open GH')
            doc = GH.Kernel.GH_Document()
            try:
                need(archive.ExtractObject(doc,'Definition'), 'Read GH')
                doc.FilePath = str(path)
                solve,settings,click,val,count = ns['check'](doc,path.parent)
                settings(Feed=900,Auto=True,AutoRadius=True,Adaptive=False,EaseSeam=False,
                         Ripple=0,AllowGaps=False,Bead=True,Layer=0,Profile=0)
                for mode in (7,8,9):
                    n = 1 if mode==7 else 10
                    trials = [('default',4,12,0,0,True),('size',1.75,6.5,0,0,True),
                              ('cap',4,12,0,9.75,True),('measured',4,12,31.2345,9.75,True)]
                    if mode==9:
                        trials.append(('level',4,12,0,0,False))
                    for kind,h,w,meas,qmax,spiral in trials:
                        label = f'cal-{mode}-{kind}'
                        xyz=solve(label,Mode=mode,H=h,W=w,Spiral=spiral,AreaMM2=meas,QMax=qmax)
                        g = val('Code')
                        need(g[-1]=='; END | strokes=1', 'Single stroke')
                        need(not any(s.startswith(('; CUSTOM','; TURN','; TRAVEL','; STRATEGY')) for s in g),
                             'Regular unmodified surface case')
                        need((count('Stroke'),count('Travel'),count('Sections'))==(1,0,n), 'Topology')
                        helix = mode==9 and spiral
                        passes = n-1 if helix else n
                        need(count('Beads')==count('Paths')==passes, 'Preview pass count')
                        need([s.split()[3] for s in g if s.startswith('; LAYER ')] ==
                             [('SPIRAL' if helix else 'CLOSED') if mode==9 else 'OPEN']*passes,
                             'Wrong pass type')
                        need(all(mesh.IsValid and mesh.IsClosed for mesh in val('Beads')), 'Invalid preview')
                        o = val('Origin')[0]
                        need(close(o.Z,h*.5), 'Slices centred on half layer')
                        need(xyz[0]==[0,0,0] and close(xyz[-1][2],(n-1)*h), 'Z limits')
                        need(all(a[2]<=b[2] for a,b in zip(xyz,xyz[1:])), 'Descending move')
                        for i,c in enumerate(val('Sections')):
                            bb=c.GetBoundingBox(True)
                            need(close(bb.Min.Z,i*h) and close(bb.Max.Z,i*h), 'Slice height')
                            need(c.IsClosed==(mode==9), 'Contour closure')
                            need(close(c.GetLength(),100*math.pi if mode==9 else 200,.001), 'Contour length')
                        if mode==9:
                            need(all(close(math.hypot(x+o.X,y+o.Y),50,.001) for x,y,z in xyz),
                                 'Diameter must be 100 mm, including sampled motion')
                            need(all(close(c.GetBoundingBox(True).Diagonal.X,100,.001)
                                     and close(c.GetBoundingBox(True).Diagonal.Y,100,.001)
                                     for c in val('Sections')), 'Cylinder section diameter')
                            if helix:
                                need(all(a[2]<b[2] for a,b in zip(xyz,xyz[1:])), 'Continuous cylinder rise')
                        else:
                            need(close(o.X,0) and close(o.Y,0), 'Straight centreline start')
                            need(all(0<=x<=200 and y==0 for x,y,z in xyz), 'Stay on 200 mm wall')
                            for i,path_curve in enumerate(val('Paths')):
                                end=path_curve.PointAtEnd
                                need(close(end.X,200 if i%2==0 else 0) and close(end.Z,i*h), 'Alternating passes')
                            length=sum(math.dist(a,b) for a,b in zip(xyz,xyz[1:]))
                            need(close(length,200*n+(n-1)*h), 'Straight travel and layer rises')
                            if mode==7:
                                span=val('Beads')[0].GetBoundingBox(True).Diagonal
                                need(close(span.X,200) and close(span.Y,w) and close(span.Z,h), 'Bead dimensions')
                                need(all(a[0]<b[0] for a,b in zip(xyz,xyz[1:])), 'Straight forward path')
                                middle=sum(max(0,min(150,b[0])-max(50,a[0])) for a,b in zip(xyz,xyz[1:]))
                                need(close(middle,100), 'Central 100 mm sample')
                        # Independently compare the complete GH stroke with every G1.
                        ok,pl=val('Stroke')[0].TryGetPolyline()
                        moves=[s for s in g if s.startswith('G1 ')]
                        need(ok and [ns['pt'](p) for p in pl]==xyz and len(moves)==len(xyz), 'G1 vs stroke')
                        flow=next(s for s in g if s.startswith('; FLOW '))
                        meta=dict(s.split('=') for s in flow.split()[2:])
                        area=meas or math.pi*w*h/4
                        expected=min(900,math.floor(1e7*qmax/area)/1e4) if qmax else 900
                        need(close(float(meta['EFFECTIVE_MM2']),area,1e-7) and
                             close(float(meta['MEASURED_MM2']),meas) and
                             close(float(meta['MAX_ML_MIN']),qmax) and
                             close(float(meta['FEED_MM_MIN']),expected,1e-6), 'Calibration metadata')
                        need(all(close(float(s.split(' F')[-1]),expected,1e-6) for s in moves[1:]), 'F mismatch')
                        need(not qmax or expected*area/1000<=qmax+1e-9, 'Flow cap exceeded')
                        if kind=='default':
                            base=xyz
                        elif kind in ('cap','measured'):
                            need(xyz==base, 'Calibration cannot move vertices')
                        fp=click(True)
                        need(not fp.with_suffix('.flow.csv').exists(), 'Unexpected ramp CSV')
                        target=OUT/(label+'.gcode')
                        if language=='CoilPath.gh':
                            target.write_bytes(fp.read_bytes())
                        else:
                            need(target.read_bytes()==fp.read_bytes(), 'Bilingual byte mismatch')
                        row=dict(language=language,name=label,slices=n,passes=passes,points=len(xyz),
                                 area=area,feed=expected,ml_min=area*expected/1000)
                        print(row,file=LOGFILE,flush=True)
                        records.append(row)
                solve('invalid-section',True,Mode=7,H=4,W=1,Profile=1)
                click(False)
                solve('invalid-calibration-layer',True,Mode=8,W=12,Profile=0,Layer=11)
                click(False)
                solve('invalid-seam',True,Mode=9,Layer=0,Spiral=True,EaseSeam=True)
                click(False)
                solve('gap',Mode=8,Auto=False,EaseSeam=False)
                click(False)
                restored=solve('restored-calibration',Auto=True,Mode=7,H=4,W=12,QMax=0,AreaMM2=0)
                need(restored[-1]==[200,0,0], 'Recovery failed')
            finally:
                doc.Dispose()
    (OUT/'calibration.json').write_text(json.dumps(records,indent=2))
    print('PASS: calibration geometry, extrusion, preview, bilingual motion and protection',
          file=LOGFILE,flush=True)


if __name__=='__main__':
    run()
