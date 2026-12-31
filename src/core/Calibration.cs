// Calibration surfaces use the same internal millimetres as the bundled
// examples. The caller slices at (i + 0.5)*H, so even a one-layer wall
// spans a full H. No path samples, material settings or feeds are injected.
private static Brep Calibration(int mode,double h)
{
  if(mode<7 || mode>9)throw new ArgumentOutOfRangeException("mode");
  double height=(mode==7?1.0:10.0)*h;
  Require(h>0 && Finite(height),"层高、线宽和速度必须为正。");
  Brep wall;
  if(mode==9)
  {
    // Ten circular sections, diameter 100 mm. Both ends stay uncapped.
    wall=new Cylinder(new Circle(50.0),height).ToBrep(false,false);
  }
  else
  {
    // The 100 mm gauge length is x=50..150 on the 200 mm centreline.
    // Keep the full line intact so measurement marks add no motion vertices.
    using(var axis=new LineCurve(Point3d.Origin,new Point3d(200.0,0,0)))
    using(var face=Surface.CreateExtrusion(axis,new Vector3d(0,0,height)))
    {
      Require(face!=null && face.IsValid,"输入含无效几何。");
      wall=face.ToBrep();
    }
  }
  Require(wall!=null && wall.IsValid,"输入含无效几何。");
  return wall;
}
