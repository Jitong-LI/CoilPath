#! python 3
"""Run with RhinoCode in a millimetre Rhino 8 document. No active model is modified."""
import os, re, sys, math, tempfile, traceback, json, shutil, hashlib
from pathlib import Path
import Rhino
import Rhino.Geometry as R
import Grasshopper as GH
from GH_IO.Serialization import GH_Archive
import System

ROOT=Path(__file__).resolve().parent.parent
LOG=ROOT/'tests'/'rhino.log'
results=[]
P=R.Point3d
def log(*args):
    with open(LOG,'a',encoding='utf8') as f:print(*args,file=f)
def array(p):return [getattr(q,'Value',q) for q in p.VolatileData.AllData(True)]
def pt(p):return [round(v,4) for v in (p.X,p.Y,p.Z)]
def model(name):
    d=Rhino.FileIO.File3dm.Read(str(ROOT/'examples'/(name+'.3dm')))
    try: return list(d.Objects)[0].Geometry.Duplicate()
    finally:d.Dispose()
def check(doc,location):
    cs=next(o for o in doc.Objects if o.NickName=='CoilPath')
    controls={a.NickName:a.Sources[0] for a in cs.Params.Input}
    outputs={a.NickName:a for a in cs.Params.Output}
    def val(name):return array(outputs[name])
    def count(name):return outputs[name].VolatileDataCount
    def settings(**kwargs):
        for k,v in kwargs.items():
            o=controls[k]
            if k in ('Mode','Profile'):
                for j,it in enumerate(o.ListItems):it.Selected=(j==v)
            elif k=='Export':o.ButtonDown=v
            elif k=='Models':
                o.PersistentData.Clear()
                for geom in v:
                    typ=GH.Kernel.Types.GH_Mesh if isinstance(geom,R.Mesh) else GH.Kernel.Types.GH_Brep
                    o.PersistentData.Append(typ(geom),GH.Kernel.Data.GH_Path(0))
            elif isinstance(v,bool):o.Value=v
            else:o.SetSliderValue(System.Decimal.Parse(str(v),System.Globalization.CultureInfo.InvariantCulture))
            o.ExpireSolution(False)
    def solve(label,expect_error=False,**kwargs):
        settings(**kwargs)
        doc.NewSolution(False)
        errs=[(o.NickName,str(m)) for o in doc.Objects if hasattr(o,'RuntimeMessages') for m in o.RuntimeMessages(GH.Kernel.GH_RuntimeMessageLevel.Error)]
        log(label,errs, str(next(iter(val('Report')),''))[:230])
        if expect_error:
            assert errs and not count('Code')
            return
        assert not errs,errs
        assert all(m.IsValid and m.IsClosed for m in val('Beads')),label
        assert count('Paths')>0
        assert all(c.IsValid for c in val('Sections'))
        assert val('Stroke')[0].PointAtStart.DistanceTo(P.Origin)<1e-8
        g=val('Code')
        if label in ('fixed-wall','mixed','gap','slot-no-lookahead','split-mesh','touching-parts'):
            assert not g and count('Travel')>0
            results.append(dict(name=label,sections=count('Sections'),strokes=count('Stroke'),travel=count('Travel'),commands=0))
            return []
        assert g[0].startswith('; CoilPath ')
        cmds=[q for q in g if not q.startswith(';')]
        assert cmds[:2]==['G21','G90']
        assert cmds[2].startswith('G1 X0 Y0 Z0 F'),cmds[2]
        coords=[]
        for line in cmds[2:]:
            assert re.fullmatch(r'G1 X-?[0-9.]+ Y-?[0-9.]+ Z-?[0-9.]+ F[0-9.]+',line),line
            coords.append([float(w[1:]) for w in line.split()[1:4]])
        if count('Stroke')==1:
            assert not any(q.startswith('; TRAVEL') for q in g)
            ok,poly=val('Stroke')[0].TryGetPolyline()
            assert ok and [pt(p) for p in poly]==coords
        row=dict(name=label,sections=count('Sections'),passes=count('Paths'),strokes=count('Stroke'),
                 travel=count('Travel'),meshes=count('Beads'),commands=len(coords),end=coords[-1])
        log('PASS',row)
        results.append(row)
        return coords
    def click(allowed):
        dest=location/'CoilPath-output'
        before=set(dest.glob('*.gcode'))
        g=val('Code')
        settings(Export=True)
        doc.NewSolution(False)
        log('export',str(val('File'))[:70])
        doc.NewSolution(True)
        settings(Export=False)
        doc.NewSolution(False)
        new=set(dest.glob('*.gcode'))-before
        assert len(new)==int(allowed),(len(new),str(val('File')))
        if allowed:
            fp=next(iter(new))
            assert fp.name.startswith('CoilPath-')
            assert fp.read_text().splitlines()==g
            return fp
    def record(name):
        path=click(True)
        # Keep motion evidence as data, never as an executable printer job.
        (ROOT/'examples'/(name+'.gcode.txt')).write_text(path.read_text())
    doc.Enabled=True
    doc.NewSolution(True)
    assert not (location/'CoilPath-output').exists()
    # Every object belongs to exactly one named native group, with a panel.
    groups=[g for g in doc.Objects if isinstance(g,GH.Kernel.Special.GH_Group)]
    members=[str(u) for group in groups for u in group.ObjectIDs]
    assert len(groups)==15
    assert len(members)==len(set(members))==len(doc.Objects)-len(groups)
    for group in groups:
        assert group.NickName and any(isinstance(o,GH.Kernel.Special.GH_Panel) for o in group.Objects())
    demo=solve('first-open')
    assert len(val('Sections'))==50 and count('Stroke')==1 and count('Travel')==0
    assert [x.IsClosed for x in val('Sections')]==[True]*30+[False]*20
    assert sum(t.startswith('; TURN R=0.55 ') for t in val('Code'))==19
    assert any(t.startswith('; FLOW EFFECTIVE_MM2=6.28318531 MEASURED_MM2=0 GAIN=0.5 ') for t in val('Code'))
    assert any(t.startswith('; ORIGIN_MM X=') for t in val('Code'))
    assert len(val('FlowPlan'))>1
    initial=click(True)
    assert initial.with_suffix('.flow.csv').read_text().splitlines()==val('FlowPlan')
    (ROOT/'examples'/'InclinedMotion.gcode.txt').write_text(initial.read_text())
    (ROOT/'examples'/'InclinedMotion.flow.csv').write_text(initial.with_suffix('.flow.csv').read_text())
    solve('missing-geometry',True,Mode=0)
    assert not val('Stroke') and not val('FlowPlan')
    click(False)
    assert solve('inclined-import',Models=[model('Inclined')])==demo
    assert solve('auto-radius',Mode=4,H=2.5)!=demo
    assert any(t.startswith('; TURN R=0.6875 ') for t in val('Code'))
    solve('invalid-inspection',True,Layer=51)
    base=solve('vase',Mode=2,Layer=0,H=2,Ripple=0.8,AutoRadius=False,Gain=0)
    assert (count('Sections'),count('Stroke'),count('Travel'))==(50,1,0)
    assert base[-1][2]==98 and all(a[2]<b[2] for a,b in zip(base,base[1:]))
    record('VaseMotion')
    assert solve('inspect-one',Layer=10)==base and count('Beads')==1
    assert solve('no-bead',Layer=0,Bead=False)==base and count('Beads')==0
    assert solve('no-texture',Ripple=0)!=base
    assert solve('rib-count',Ripple=0.8,Ribs=24)!=base
    solve('vase-planar',Spiral=False,Ribs=16,Ripple=0)
    assert all(c.IsClosed for c in val('Sections'))
    wall=solve('open-wall',Mode=1,Bead=True,Spiral=True)
    assert (count('Sections'),count('Travel'),count('Stroke'))==(30,0,1)
    assert all(not c.IsClosed for c in val('Sections'))
    assert all(abs(p.PointAtEnd.X-(0 if i%2 else 96))<1e-4 for i,p in enumerate(val('Paths')))
    assert sum(1 for a,b in zip(wall,wall[1:]) if a[:2]==b[:2] and b[2]>a[2])==29
    record('WallMotion')
    solve('fixed-wall',Auto=False)
    assert count('Travel')==29 and count('Stroke')==30
    click(False)
    solve('mixed',Mode=3,Auto=True)
    assert any(c.IsClosed for c in val('Sections')) and any(not c.IsClosed for c in val('Sections'))
    assert count('Travel')>0 and count('Stroke')>1
    click(False)
    solve('mixed-allow',AllowGaps=True)
    click(True)
    solve('layer-height',Mode=1,H=3,AllowGaps=False)
    assert count('Sections')==20
    solve('remainder',H=3.5)
    assert count('Sections')==17
    solve('import-vase',Mode=0,H=2,Models=[model('Vase')],Ripple=0.8)
    assert count('Sections')==48 and count('Stroke')==1
    solve('import-open',Models=[model('SplitWall')])
    assert count('Sections')==48 and count('Stroke')==1 and count('Travel')==0
    slot=solve('slot-vessel',Models=[model('SlotVessel')],Ripple=0)
    sections=val('Sections')
    assert [x.IsClosed for x in sections]==[True]*20+[False]*28
    assert count('Stroke')==1 and count('Travel')==0
    assert count('Paths')==48 and val('Paths')[19].IsClosed
    assert sections[19].PointAtEnd.DistanceTo(sections[20].PointAtStart)<2.001
    record('SlotMotion')
    solve('slot-no-lookahead',Auto=False)
    assert count('Stroke')>1
    settings(Auto=True)
    # Inclined cylindrical rim, z = 80 + x/2, independent of external models.
    # With 2 mm layers, centres 1..59 are closed and 61..99 are open.
    cylinder=R.Cylinder(R.Circle(40.0),120.0).ToBrep(False,False)
    cut=cylinder.Trim(R.Plane(P(0,0,80),R.Vector3d(-0.5,0,1)),0.001)
    assert len(cut)==1 and cut[0].IsValid
    slant=solve('inclined-rim',Models=[cut[0]],H=2,W=4,Ripple=0)
    assert [s.IsClosed for s in val('Sections')]==[True]*30+[False]*20
    assert count('Paths')==50 and val('Paths')[29].IsClosed
    assert count('Stroke')==1 and count('Travel')==0
    assert all(a[2]<=b[2] for a,b in zip(slant,slant[1:]))
    assert sum(l.startswith('; RIM ') for l in val('Code'))==19
    origin=val('Origin')[0]
    left=seen=0
    for line in val('Code'):
        if line.startswith('; RIM '):
            assert left==0
            left=int(line.split()[-1])
        elif left and line.startswith('G1 '):
            x,y,z=[float(w[1:]) for w in line.split()[1:4]]
            x+=origin.X
            y+=origin.Y
            z+=origin.Z
            assert abs(z-80-x/2)<0.01 and abs(math.hypot(x,y)-40)<0.01
            left-=1
            seen+=1
    assert left==0 and seen>19
    arc=solve('inclined-arc',TurnR=0.55)
    assert arc==demo
    assert arc!=slant and count('Stroke')==1 and count('Travel')==0
    assert all(a[2]<=b[2] for a,b in zip(arc,arc[1:]))
    turns=[l for l in val('Code') if l.startswith('; TURN ')]
    assert len(turns)==19 and all(int(t.split('STEPS=')[1])>=12 for t in turns)
    for x,y,z in arc:
        assert z+origin.Z<=80+(x+origin.X)/2+0.01
    assert solve('arc-inspect',Layer=40)==arc and count('Beads')==1
    assert len(val('FlowPlan'))>1
    assert solve('flow-estimate',Gain=0.5)==arc
    plan=val('FlowPlan')
    values=[[float(x) for x in row.split(',')] for row in plan[1:]]
    assert len(set(row[0] for row in values))==19
    assert all(0<=r[11]<=50 and abs(r[11]-r[9]*.5)<1e-6 for r in values)
    assert any(r[11]>0 for r in values)
    assert all(abs(r[14]-r[13]*(1-r[11]/100))<1e-5 for r in values)
    fp=click(True)
    assert fp.with_suffix('.flow.csv').read_text().splitlines()==plan
    assert solve('supply-cap',QMax=3)==arc
    feed=min(900,3000/(math.pi*2))
    assert all(abs(float(l.split(' F')[-1])-feed)<.00011 for l in val('Code') if l.startswith('G1 ') and l!='G1 X0 Y0 Z0 F1500')
    def check_profile(label,profile,expected,measured=0):
        assert solve(label,Profile=profile,AreaMM2=measured,QMax=0,Layer=0)==arc
        assert count('Beads')==50
        rows=[[float(x) for x in row.split(',')] for row in val('FlowPlan')[1:]]
        assert len(rows)==len(values)
        assert all(r[17]==profile and abs(r[18]-expected)<1e-7 and r[19]==measured for r in rows)
        assert all(abs(r[13]-expected*0.9)<1e-6 and abs(r[16]-r[5]*r[15])<1e-6 for r in rows)
        assert all(0<=r[9]<=100 and abs(r[11]-r[9]*0.5)<1e-6 for r in rows)
        if profile==2:
            assert all(abs(r[9]-100*max(0,1-r[7]/4)*max(0,1-r[8]/2))<1e-5 for r in rows)
        assert ('; PROFILE '+str(profile)) in val('Code')
        return rows
    cap_rows=check_profile('round-ends',1,4+math.pi)
    rect_rows=check_profile('rectangle',2,8)
    measured=check_profile('measured-volume',2,7.42,7.42)
    assert any(a[9]!=b[9] for a,b in zip(rect_rows,cap_rows))
    assert all(a[9]==b[9] for a,b in zip(measured,rect_rows))
    solve('invalid-profile-dimensions',True,W=1,Profile=1)
    settings(QMax=0,Gain=0,AreaMM2=0,Profile=0,W=4)
    solve('radius-too-large',True,Layer=0,TurnR=1)
    assert solve('return-to-direct',TurnR=0)==slant
    def rect(x,y,z,length,height):
        return R.Surface.CreateExtrusion(R.LineCurve(P(x,y,z),P(x+length,y,z)),R.Vector3d(0,0,height)).ToBrep()
    big=solve('large-offset',Models=[rect(521,-370,85,650,10)],H=2,W=6)
    assert big[0]==[0,0,0] and max(p[0] for p in big)==650
    assert pt(val('Origin')[0])==[521,-370,86]
    assert count('Sections')==5
    b=val('Beads')[0].GetBoundingBox(True)
    assert abs(b.Diagonal.Y-6)<1e-5 and abs(b.Diagonal.Z-2)<1e-5
    solve('change-width',W=3)
    assert abs(val('Beads')[0].GetBoundingBox(True).Diagonal.Y-3)<1e-5
    solve('gap',Models=[rect(0,0,0,25,4),rect(0,0,10,25,4)])
    assert count('Stroke')==2
    click(False)
    solve('touching-parts',Models=[rect(0,0,0,10,2),rect(10,0,0,10,2)])
    assert count('Stroke')==2
    split=R.Mesh()
    for z1,z2 in [(0,3.9),(4.1,8)]:
        q=split.Vertices.Count
        for x,z in [(0,z1),(20,z1),(20,z2),(0,z2)]:split.Vertices.Add(x,0,z)
        split.Faces.AddFace(q,q+1,q+2,q+3)
    solve('split-mesh',Models=[split])
    assert count('Stroke')==2
    mesh=R.Mesh()
    for p in [(0,0,0),(30,0,0),(30,0,10),(0,0,10)]:mesh.Vertices.Add(*p)
    mesh.Faces.AddFace(0,1,2,3)
    solve('mesh',Models=[mesh])
    assert count('Sections')==5 and count('Stroke')==1
    solve('thin',True,Models=[rect(0,0,0,35,1)])
    solve('empty',True,Models=[])
    assert solve('recover',Mode=2,H=2,W=4,Ripple=0.8,Ribs=16)==base

def test(name="CoilPath.gh"):
    results.clear()
    LOG.write_text('')
    original=ROOT/name
    assert Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem==Rhino.UnitSystem.Millimeters
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'CoilPath.gh'
        shutil.copyfile(original,path)
        ar=GH_Archive();assert ar.ReadFromFile(str(path))
        doc=GH.Kernel.GH_Document()
        try:
            assert ar.ExtractObject(doc,'Definition')
            assert not [m for m in ar.Messages if str(m.Type)=='error']
            doc.FilePath=str(path)
            check(doc,Path(d))
        finally:doc.Dispose()
    report=dict(rhino=str(Rhino.RhinoApp.Version),sha256=hashlib.sha256(original.read_bytes()).hexdigest(),
                cases=results,rejected=['missing-geometry','invalid-inspection','thin','empty','radius-too-large','invalid-profile-dimensions'],file_checks=['first-open','vase','open-wall','mixed-allow','slot-vessel','flow-estimate'],
                blocked=['touching-parts','split-mesh','fixed-wall','mixed','gap','slot-no-lookahead'])
    filename='results.en.json' if original.name=='CoilPath.en.gh' else 'results.json'
    (ROOT/'tests'/filename).write_text(json.dumps(report,indent=2)+'\n')
    log('DONE')
if __name__=='__main__':
    try:
        test()
        source=[f.read_bytes() for f in sorted((ROOT/'examples').glob('*Motion.*'))]
        test('CoilPath.en.gh')
        assert source==[f.read_bytes() for f in sorted((ROOT/'examples').glob('*Motion.*'))]
        log('Both definitions give identical motion and flow examples.')
    except Exception:
        log(traceback.format_exc())
        raise
