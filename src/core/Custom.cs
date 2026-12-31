// A layer stack explicitly denotes a single wall. With no Brep there is
// no evidence for a rim, so only the standard half-width join is allowed.
// Raw records instead retain distinct identities even at shared endpoints.
private static SliceCache CustomSections(List<GeometryBase> inputs,double h,bool raw,out int[] sourceOrder)
{
  var nc=new SliceCache();
  var curves=inputs.Cast<Curve>().ToList();
  sourceOrder=Enumerable.Range(0,curves.Count).ToArray();
  if(!raw)sourceOrder=sourceOrder.OrderBy(j=>curves[j].PointAtStart.Z).ToArray();
  double z0=curves[sourceOrder[0]].PointAtStart.Z;
  // Smaller than half a coordinate unit at four decimals. Check the whole
  // bounding box against the expected elevation, not just the endpoints.
  double eps=Math.Min(0.00001,h*0.001);
  for(int i=0;i<curves.Count;i++)
  {
    Curve c=curves[sourceOrder[i]];
    if(!raw)
    {
      var bounds=c.GetBoundingBox(true);
      double z=z0+i*h;
      Require(bounds.IsValid && bounds.Max.Z-bounds.Min.Z<=eps,
        "分层输入仅接受水平曲线。三维折线请用原始路径。");
      Require(Math.Abs(bounds.Min.Z-z)<=eps && Math.Abs(bounds.Max.Z-z)<=eps,
        "每层只接受一条曲线。相邻高度差必须等于层高，不可跳层。");
      var self=Rhino.Geometry.Intersect.Intersection.CurveSelf(c,eps);
      Require(self!=null && self.Count==0,"分层截线存在自交或无法验证，请拆分后重试。");
      if(c.IsClosed)
      {
        CurveOrientation dir=c.ClosedCurveOrientation(Plane.WorldXY);
        Require(dir!=CurveOrientation.Undefined,"第 "+(i+1)+" 层闭路方向不明确。请检查自交。");
        if(dir==CurveOrientation.Clockwise)Require(c.Reverse(),"开路反向失败。");
      }
      else if(Before(c.PointAtEnd,c.PointAtStart))Require(c.Reverse(),"开路反向失败。");
    }
    var s=new Section{c=c,layer=i,ring=c.IsClosed,source=raw?i+1:1,single=!raw};
    if(s.ring)nc.closed++;else nc.open++;
    nc.layers.Add(new List<Section>{s});
  }
  nc.baseline=raw?nc.layers.Select(q=>q[0]).ToList():Plan(nc.layers,false);
  nc.auto=raw?nc.baseline:Plan(nc.layers,true);
  return nc;
}
private static List<Part> RawPaths(List<Section> records)
{
  var result=new List<Part>();
  Point3d origin=records[0].A;
  long total=0;
  foreach(Section s in records)
  {
    Polyline pl;
    Require(s.c.TryGetPolyline(out pl) && pl!=null && pl.Count>=2 && pl.IsValid,
      "原始路径只接受有效直线和折线。请先自行离散曲线。");
    total+=pl.Count;
    Require(total<=1600000,"采样超过 160 万点，请分段求解。");
    Point3d first=Rounded(pl[0],origin), prev=first;
    for(int j=1;j<pl.Count;j++)
    {
      Point3d next=Rounded(pl[j],origin);
      Require(prev.DistanceTo(next)>0.00001,"导出精度会合并相邻顶点，请调整原始折线。");
      prev=next;
    }
    Require(s.ring==(prev.DistanceTo(first)<0.00001),"导出精度会改变开闭状态，请调整原始折线。");
    result.Add(new Part{layer=s.layer,source=s.source,single=false,kind="RAW",pts=pl.ToList()});
  }
  return result;
}
