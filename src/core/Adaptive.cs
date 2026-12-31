// A separate candidate is cached alongside, never instead of, the fixed plan.
// All lengths are in mm. Z holds section centres relative to the first layer.
private class LayerSchedule
{
  public List<Section> plan;
  public double[] z;
  public bool changed;
}
private static double ShapeArea(int profile,double width,double height)
{
  return profile==0 ? Math.PI*width*height/4 :
         profile==1 ? height*(width-height)+Math.PI*height*height/4 : width*height;
}
private static double LateralShift(Curve a,Curve b)
{
  // Sample both directions at the call site. This is a contour slope proxy,
  // not a guarantee that every unsupported feature has been detected.
  double largest=0;
  for(int j=0;j<24;j++)
  {
    Point3d p=a.PointAtNormalizedLength(j/24.0);
    double u=0;
    Require(p.IsValid && b.ClosestPoint(p,out u),"无法测量相邻闭路。");
    largest=Math.Max(largest,XY(p,b.PointAt(u)));
  }
  return largest;
}
private LayerSchedule AdaptivePlan(SliceCache source,int prefix)
{
  if(source.adaptive!=null)return source.adaptive;
  List<Section> fixedPlan=source.auto;
  double h=source.pitch,tol=source.tolerance;
  var candidate=new LayerSchedule {
    plan=new List<Section>(fixedPlan),
    z=Enumerable.Range(0,fixedPlan.Count).Select(i=>i*h).ToArray()
  };
  // Keep the first interval, last four helical intervals, level lap and
  // entire rim untouched. Equidistribute cumulative density in the middle.
  // Since density is in [1,1.25], every resulting pitch is in [0.8H,1.25H].
  int stop=prefix-5;
  double[] mass=new double[stop+1];
  for(int i=1;i<stop;i++)
  {
    Curve a=fixedPlan[i].c,b=fixedPlan[i+1].c;
    double d=Math.Max(LateralShift(a,b),LateralShift(b,a));
    if(d<tol)d=0;
    mass[i+1]=mass[i]+1+0.25*d/(h+d);
  }
  int bin=1;
  for(int i=2;i<stop;i++)
  {
    double target=mass[stop]*(i-1)/(stop-1);
    while(bin+1<stop && mass[bin+1]<target)++bin;
    double z=h*(bin+(target-mass[bin])/(mass[bin+1]-mass[bin]));
    if(Math.Abs(z-i*h)<1e-7)continue;
    // Re-intersect the original wall instead of stretching a nominal contour.
    var cut=Cut(source.input,source.minZ+h*0.5+z,i,tol);
    Require(cut.Count==1 && cut[0].ring && cut[0].source==fixedPlan[i].source,
      "自适应层改变了轮廓拓扑，请恢复固定层高。");
    Section s=cut[0];
    double t;
    Require(s.c.ClosestPoint(fixedPlan[i].A,out t),"找不到接缝位置。");
    if(s.c.PointAt(t).DistanceTo(s.A)>1e-7)
      Require(s.c.ChangeClosedCurveSeam(t),"闭路接缝调整失败。");
    s.single=true;
    candidate.plan[i]=s;
    candidate.z[i]=z;
    candidate.changed=true;
  }
  if(candidate.changed)++cutRun;
  source.adaptive=candidate;
  return candidate;
}
