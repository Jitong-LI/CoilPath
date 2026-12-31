#! python 3
"""CoilPath v0.6 curve gates. Invoke in Rhino 8 with ROOT, OUT, LOGFILE as for adaptive_check.
Inputs are original Rhino curves. Compare all directed vertices, previews, branch
boundaries and exported motion. No candidate may regenerate the expected paths.
"""
import json
from pathlib import Path
import shutil
import tempfile


def need(ok, reason):
    if not ok:
        raise AssertionError(reason)


def run():
    import Rhino
    import Grasshopper as GH
    from GH_IO.Serialization import GH_Archive
    R = Rhino.Geometry
    P = R.Point3d
    need(Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem == Rhino.UnitSystem.Millimeters, 'Use mm')
    script = ROOT/'tests'/'rhino_test.py'
    ns = dict(__file__=str(script), __name__='qa')
    setup = script.read_text().split('    # Every object belongs')[0]
    exec(setup+'    return solve,settings,click,val,count,controls\n', ns)
    labels = []
    def poly(coords):
        pl = R.Polyline()
        for v in coords:
            pl.Add(P(*v))
        return R.PolylineCurve(pl)
    def vertices(curve):
        ok, points = curve.TryGetPolyline()
        need(ok, 'Expected a polyline')
        return [tuple(ns['pt'](p)) for p in points]
    def local(points, origin):
        return [tuple(round(p[k]-origin[k],4) for k in range(3)) for p in points]
    for language in ['CoilPath.gh','CoilPath.en.gh']:
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/language
            shutil.copyfile(ROOT/language,path)
            ar = GH_Archive()
            need(ar.ReadFromFile(str(path)), 'Open GH')
            doc = GH.Kernel.GH_Document()
            try:
                need(ar.ExtractObject(doc,'Definition'), 'Read GH')
                doc.FilePath = str(path)
                solve,settings,click,val,count,controls = ns['check'](doc,path.parent)
                def install(curves):
                    obj = controls['Models']
                    obj.PersistentData.Clear()
                    for c in curves:
                        obj.PersistentData.Append(GH.Kernel.Types.GH_Curve(c),GH.Kernel.Data.GH_Path(0))
                    obj.ExpireSolution(False)
                def save(name, mode):
                    g = val('Code')
                    need([s for s in g if s.startswith('; CUSTOM ')] == ['; CUSTOM '+mode], 'Mode metadata')
                    payload = click(True).read_bytes()
                    target = OUT/('curves-'+name+'.gcode')
                    if language == 'CoilPath.gh':
                        target.write_bytes(payload)
                    else:
                        need(target.read_bytes() == payload, 'Bilingual parity')
                    labels.append([language,name,count('Stroke'),count('Travel'),count('Sections')])
                    print(labels[-1], file=LOGFILE, flush=True)
                settings(H=2,W=4,Feed=900,Auto=True,AutoRadius=True,Spiral=True,Adaptive=False,
                         EaseSeam=False,Ripple=0,AllowGaps=False,Bead=True,Layer=0)
                line = lambda z, x=0: R.LineCurve(P(40+x,2,z),P(x,2,z))
                install([line(18),line(14),line(16)])
                solve('layer-lines', Mode=5)
                need((count('Stroke'),count('Travel'),count('Beads')) == (1,0,3), 'Layer path and preview')
                need([c.PointAtStart.Z for c in val('Sections')] == [0,2,4], 'Ascending planes')
                need([tuple(ns['pt'](p.PointAtEnd)) for p in val('Paths')] ==
                     [(40,0,0),(0,0,2),(40,0,4)], 'Alternating direction')
                save('layers','LAYERS')
                circle = lambda z: R.ArcCurve(R.Circle(P(0,0,z),18))
                arc = R.ArcCurve(R.Arc(R.Circle(P(0,0,10),18),4.0))
                install([arc,circle(8),circle(4),circle(6)])
                solve('layer-mixed')
                need((count('Stroke'),count('Travel'),count('Beads')) == (1,0,4), 'Mixed plan')
                need([s.split()[3] for s in val('Code') if s.startswith('; LAYER ')] ==
                     ['SPIRAL','SPIRAL','CLOSED','OPEN'], 'Spiral and level link')
                save('mixed','LAYERS')
                install([line(4),line(6,200)])
                solve('gap')
                click(False)
                for why,inputs in [
                    ('duplicate-z',[line(4),line(4,100)]), ('gap-z',[line(4),line(8)]),
                    ('non-horizontal',[line(4),poly([(0,0,6),(10,1,7),(20,0,6)])]),
                    ('self-crossing',[poly([(0,0,4),(6,6,4),(0,6,4),(6,0,4),(0,0,4)])])]:
                    install(inputs)
                    solve(why,True)
                install([line(4),line(6)])
                solve('adaptive-incompatible',True,Adaptive=True)
                settings(Adaptive=False)
                raw = [(70,-5,8),(45,-5,8),(45,-5,21),(42,9,10),(49,2,3),(55,2,3),(64,2,3)]
                cross = [(0,0,0),(16,16,0),(0,16,0),(16,0,0),(0,0,0)]
                for key, coords in [('raw',raw),('raw-cross',cross)]:
                    source = poly(coords)
                    install([source])
                    got = solve(key,Mode=6)
                    expected = local(coords,coords[0])
                    need([tuple(p) for p in got] == expected, 'All vertices and directions unchanged')
                    need(vertices(source) == coords, 'Input mutated')
                    need(tuple(ns['pt'](val('Origin')[0])) == coords[0], 'Original start')
                    need((count('Stroke'),count('Travel'),count('Beads')) == (1,0,1), 'Raw mesh')
                    need(vertices(val('Paths')[0]) == expected, 'Raw preview path')
                    need([s.split() for s in val('Code') if s.startswith('; LAYER ')] ==
                         [[';','LAYER','1','RAW','PATH','1']], 'Raw record')
                    save(key,'RAW')
                other = [raw[-1],(78,-16,-3),(65,-19,-11)]
                third = [(80,20,3),(58,17,6)]
                inputs = [raw,other,third]
                install([poly(c) for c in inputs])
                solve('gap')
                need((count('Stroke'),count('Travel')) == (3,2), 'Even touching ends remain separate')
                click(False)
                solve('explicit-multiple',AllowGaps=True)
                need([vertices(c) for c in val('Stroke')] == [local(c,raw[0]) for c in inputs],
                     'Do not change direction, order or vertices')
                need(sum(s.startswith('; TRAVEL') for s in val('Code')) == 2, 'Explicit travel markers')
                need(not any(s.startswith(('; JOIN','; TURN','; RIM')) for s in val('Code')), 'No auto joins')
                save('multi','RAW')
                solve('inspect',Layer=2)
                need(count('Beads')==1 and count('Paths')==3, 'Preview isolation')
                settings(Layer=0,AllowGaps=False)
                install([poly(raw)])
                solve('reject-raw-ripple',True,Ripple=1)
                solve('reject-raw-easing',True,Ripple=0,EaseSeam=True)
                settings(EaseSeam=False)
                install([circle(4)])
                solve('reject-raw-arc',True)
                install([poly([(0,0,0),(.00003,0,0),(30,0,0)])])
                solve('reject-rounded-vertex-loss',True)
                click(False)
                solve('surface-mode-restored',Mode=4)
                need(count('Stroke')==1 and not any(s.startswith('; CUSTOM') for s in val('Code')),
                     'Surface mode isolation')
            finally:
                doc.Dispose()
    (OUT/'curves.json').write_text(json.dumps(labels,indent=2))
    print('PASS: custom layers, raw paths, blocked cases and exported coordinates',file=LOGFILE,flush=True)


if __name__ == '__main__':
    run()
