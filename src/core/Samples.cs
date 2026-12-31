private static Brep Inclined()
{
  Brep cylinder=new Cylinder(new Circle(40.0),120.0).ToBrep(false,false);
  Brep[] cut=cylinder.Trim(new Plane(new Point3d(0,0,80),new Vector3d(-0.5,0,1)),0.001);
  Require(cut!=null && cut.Length==1 && cut[0].IsValid,"无法建立斜口示例。");
  return cut[0];
}
private static Brep Wall(double dx)
{
  var pts=new List<Point3d>();
  for (int i=0;i<=16;i++)pts.Add(new Point3d(dx+6*i,14*Math.Sin(Math.PI*i/8.0),0));
  Curve profile=Curve.CreateInterpolatedCurve(pts,3);
  return Surface.CreateExtrusion(profile,new Vector3d(0,0,60)).ToBrep();
}
private static Brep Vase()
{
  var rings=new List<Curve>();
  for(int j=0;j<=10;j++)
  {
    double t=j/10.0;
    double r=31+13*Math.Sin(Math.PI*1.42*t)-4*Math.Sin(3*Math.PI*t)+5*t;
    rings.Add(new ArcCurve(new Circle(new Plane(new Point3d(0,0,100*t),Vector3d.ZAxis),r)));
  }
  return Brep.CreateFromLoft(rings,Point3d.Unset,Point3d.Unset,LoftType.Normal,false)[0];
}
