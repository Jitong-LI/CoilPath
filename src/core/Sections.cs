private class Section
{
  public Curve c;
  public bool ring;
  public int layer;
  public bool single;
  public int source;
  public Point3d A { get {return c.PointAtStart;} }
  public Point3d B { get {return c.PointAtEnd;} }
}
private class Part
{
  public List<Point3d> pts;
  public int layer;
  public bool single;
  public string kind;
  public List<Point3d> turn;
  public int arcSteps;
  public int source;
}
private static List<Section> Cut(List<GeometryBase> shapes,double z,int i,double tol)
{
  var set=new List<Section>();
  Plane plane=new Plane(new Point3d(0,0,z),Vector3d.ZAxis);
  int index=0;
  foreach (GeometryBase shape in shapes)
  {
    ++index;
    BoundingBox b=shape.GetBoundingBox(false);
    if(z<b.Min.Z-tol || z>b.Max.Z+tol)continue;
    Curve[] curves=null;
    if(shape is Mesh)
    {
      Polyline[] lines=Rhino.Geometry.Intersect.Intersection.MeshPlane((Mesh)shape,plane);
      if(lines!=null) curves=lines.Select(q=>(Curve)new PolylineCurve(q)).ToArray();
    }
    else
    {
      Point3d[] points;
      Rhino.Geometry.Intersect.Intersection.BrepPlane((Brep)shape,plane,tol,out curves,out points);
    }
    if(curves==null || curves.Length==0) continue;
    Curve[] joined=Curve.JoinCurves(curves,tol,false);
    Require(joined!=null && joined.Length>0,"第 "+(i+1)+" 层无法拼接截线。");
    foreach(Curve c in joined)
    {
      if(c==null || !c.IsValid || c.GetLength()<tol*2)continue;
      if(!c.IsClosed && c.PointAtStart.DistanceTo(c.PointAtEnd)<tol) c.MakeClosed(tol);
      if(c.IsClosed)
      {
        CurveOrientation dir=c.ClosedCurveOrientation(Plane.WorldXY);
        Require(dir!=CurveOrientation.Undefined,"第 "+(i+1)+" 层闭路方向不明确。请检查自交。");
        if(dir==CurveOrientation.Clockwise)c.Reverse();
      }
      else if (Before(c.PointAtEnd,c.PointAtStart)) c.Reverse();
      set.Add(new Section{c=c,layer=i,ring=c.IsClosed,source=index});
    }
  }
  return set;
}
