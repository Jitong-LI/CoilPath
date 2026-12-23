"""Generate original open-ended shapes. Model space is in millimetres."""
import math
from pathlib import Path
import Rhino
import Rhino.Geometry as rg

def profile(closed):
    curves=[]
    for i in range(13):
        t=i/12.0
        radius=32+12*math.sin(math.pi*1.45*t)-4*math.sin(3*math.pi*t)+6*t
        plane=rg.Plane(rg.Point3d(140,85,12+96*t),rg.Vector3d.ZAxis)
        if closed:
            curve=rg.ArcCurve(rg.Circle(plane,radius))
        else:
            curve=rg.ArcCurve(rg.Arc(plane,35,math.pi*1.65))
        curves.append(curve)
    pieces=rg.Brep.CreateFromLoft(curves,rg.Point3d.Unset,rg.Point3d.Unset,rg.LoftType.Normal,False)
    assert len(pieces)==1 and pieces[0].IsValid
    return pieces[0]

def slot_vessel():
    # One joined, zero-thickness wall. Its missing upper quadrant creates
    # two open endpoints above the round, closed lower cross-sections.
    pieces=[]
    for rotation, angle, height in [(0,1.5*math.pi,96),(1.5*math.pi,0.5*math.pi,40)]:
        plane=rg.Plane(rg.Point3d(55,50,3),rg.Vector3d.ZAxis)
        plane.Rotate(rotation,rg.Vector3d.ZAxis)
        arc=rg.ArcCurve(rg.Arc(plane,32,angle))
        pieces.append(rg.Surface.CreateExtrusion(arc,rg.Vector3d(0,0,height)).ToBrep())
    joined=rg.Brep.JoinBreps(pieces,0.001)
    assert len(joined)==1 and joined[0].IsValid
    return joined[0]

def inclined():
    cylinder=rg.Cylinder(rg.Circle(40.0),120.0).ToBrep(False,False)
    cut=cylinder.Trim(rg.Plane(rg.Point3d(0,0,80),rg.Vector3d(-0.5,0,1)),0.001)
    assert len(cut)==1 and cut[0].IsValid
    return cut[0]

def samples(root):
    for name,closed in [('Vase',True),('SplitWall',False),('SlotVessel',None),('Inclined','rim')]:
        model=Rhino.FileIO.File3dm()
        model.Settings.ModelUnitSystem=Rhino.UnitSystem.Millimeters
        model.Settings.ModelAbsoluteTolerance=0.001
        model.Objects.AddBrep(inclined() if closed=='rim' else slot_vessel() if closed is None else profile(closed))
        # Serializing in memory avoids embedding an absolute build path.
        options=Rhino.FileIO.File3dmWriteOptions()
        options.Version=8
        try:
            payload=bytes(model.ToByteArray(options))
            assert payload and b'3D Geometry File Format' in payload[:80]
            (root/'examples'/(name+'.3dm')).write_bytes(payload)
        finally:
            model.Dispose()
if __name__=='__main__':
    samples(Path(__file__).resolve().parent.parent)
