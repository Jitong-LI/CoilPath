// For a sloping rim, neighbouring slice endpoints can be far apart in XY.
// Follow a short, monotone subarc of one actual naked edge loop. Failure
// here is a break, never a licence to span the opening with a chord.
private static List<Point3d> RimLink(Brep body,Point3d a,Point3d b,Point3d origin,double tol,double pitch=1.0)
{
  if(body==null) return null;
  Curve[] raw=body.DuplicateNakedEdgeCurves(true,true);
  if(raw==null || raw.Length==0)return null;
  foreach(Curve c in Curve.JoinCurves(raw,tol,false))
  {
    double x,y;
    if(!c.ClosestPoint(a,out x) || !c.ClosestPoint(b,out y))continue;
    if(c.PointAt(x).DistanceTo(a)>tol*3 || c.PointAt(y).DistanceTo(b)>tol*3)continue;
    double length=c.GetLength();
    if(length<tol)continue;
    double u=c.GetLength(new Interval(c.Domain.T0,x))/length;
    double v=c.GetLength(new Interval(c.Domain.T0,y))/length;
    double delta=v-u;
    if(c.IsClosed)delta-=Math.Round(delta);
    double travel=Math.Abs(delta)*length;
    if(travel<tol || travel>1.5*a.DistanceTo(b)+tol) continue;
    int steps=Math.Max(2,(int)Math.Ceiling(travel/pitch));
    if(steps>5000)continue;
    var route=new List<Point3d>();
    double z=a.Z;
    bool good=true;
    for(int j=1;j<steps;j++)
    {
      double f=u+delta*j/steps;
      if(c.IsClosed)f-=Math.Floor(f);
      Point3d p=c.PointAtNormalizedLength(f);
      if(!p.IsValid || p.Z<z-0.00005 || p.Z>b.Z+0.00005){good=false;break;}
      route.Add(Rounded(p,origin));
      z=p.Z;
    }
    if(good)return route;
  }
  return null;
}

// The side elevation of a turn uses the incoming tangent and world Z.
// A circle resting on the lower pass first touches the rising rim when
// its centre reaches min(x - sqrt(z*(2R-z))) along that rim.
private static int PrepareArcs(List<Part> parts,List<GeometryBase> shapes,Point3d origin,
  double h,double radius,double tol,bool automatic,ref int fallback)
{
  int count=0;
  for(int i=1;i<parts.Count;i++)
  {
    Part low=parts[i-1], high=parts[i];
    if(!low.single || !high.single || low.kind!="OPEN" || high.kind!="OPEN" ||
       low.source!=high.source || high.layer!=low.layer+1) continue;
    Brep wall=shapes[low.source-1] as Brep;
    Point3d a=low.pts.Last(), b=high.pts.First();
    if(wall==null || XY(a,b)<=tol || Math.Abs(b.Z-a.Z-h)>0.0002)continue;
    var rim=RimLink(wall,a,b,origin,tol,Math.Min(0.25,h/10));
    if(rim==null)continue;
    rim.Insert(0,Rounded(a,origin));
    rim.Add(Rounded(b,origin));
    Vector3d u=a-low.pts[low.pts.Count-2];
    u.Z=0;
    if(!u.Unitize() || (rim[1]-rim[0])*u>=0)continue;
    // Finish all fitting checks before touching either path.
    try
    {
      string msg="第 "+(high.layer+1)+" 层无法容纳此圆弧。请减小折返半径，关闭自动半径并设 R 为 0 可直接折返。";
      Require(radius>=0.01 && 2*radius<h,msg);
      double best=double.PositiveInfinity, touchZ=0;
      int segment=-1;
      for(int j=1;j<rim.Count;j++)
      {
        Vector3d v=rim[j]-rim[j-1];
        double dx=v*u, z0=rim[j-1].Z-rim[0].Z;
        if(z0>=2*radius)break;
        Require(v.Z>0 && dx<0,msg);
        double z=radius*(1-dx/Math.Sqrt(dx*dx+v.Z*v.Z));
        z=Math.Max(z0,Math.Min(z0+v.Z,z));
        double x=(rim[j-1]-rim[0])*u+dx*(z-z0)/v.Z;
        double cx=x-Math.Sqrt(Math.Max(0,z*(2*radius-z)));
        if(cx<best){best=cx;segment=j;touchZ=z;}
      }
      Require(segment>0 && touchZ>0 && touchZ<2*radius && best<0,msg);
      int end=low.pts.Count-1;
      while(end>0 && (low.pts[end-1]-a)*u>best)
      {
        Vector3d t=low.pts[end]-low.pts[end-1];
        Require(t*u>0.8*t.Length,msg);
        --end;
      }
      Require(end>0,msg);
      Point3d left=low.pts[end-1];
      Vector3d step=low.pts[end]-left;
      Require(step*u>0.8*step.Length,msg);
      Point3d start=left+step*((best-(left-a)*u)/(step*u));
      Require(start.DistanceTo(low.pts[0])>tol,msg);
      double theta=Math.Acos(1-touchZ/radius);
      int n=Math.Max(12,(int)Math.Ceiling(theta/(Math.PI/36)));
      var link=new List<Point3d>();
      // Restore the third coordinate from the trimmed wall while preserving
      // the circular side profile. Pin the final sample to the measured rim.
      for(int k=0;k<=n;k++)
      {
        double angle=theta*k/n;
        double z=radius*(1-Math.Cos(angle));
        Point3d target=start+u*(radius*Math.Sin(angle))+Vector3d.ZAxis*z;
        Vector3d lateral=new Vector3d(-u.Y,u.X,0);
        Point3d p=target;
        for(int it=0;it<18;it++)
        {
          Point3d near=wall.ClosestPoint(p);
          Require(near.IsValid,msg);
          if(near.DistanceTo(p)<0.00005)break;
          p+=lateral*((near-p)*lateral);
        }
        Point3d q=Rounded(p,origin);
        if(k==n)
        {
          Point3d p0=rim[segment-1];
          Vector3d v=rim[segment]-p0;
          q=Rounded(p0+v*((rim[0].Z+touchZ-p0.Z)/v.Z),Point3d.Origin);
        }
        Require(wall.ClosestPoint(origin+new Vector3d(q)).DistanceTo(origin+new Vector3d(q))<0.01,msg);
        if(k>0)Require(q.Z>=link.Last().Z && q.DistanceTo(link.Last())>0.0001,msg);
        link.Add(q);
      }
      Point3d trim=origin+new Vector3d(link[0]);
      low.pts.RemoveRange(end,low.pts.Count-end);
      if(trim.DistanceTo(low.pts.Last())>0.001)low.pts.Add(trim);
      else low.pts[low.pts.Count-1]=trim;
      link.RemoveAt(0);
      for(int j=segment;j<rim.Count-1;j++)
        if(rim[j].DistanceTo(link.Last())>0.001)link.Add(rim[j]);
      high.turn=link;
      high.arcSteps=n;
      count++;
    }
    catch(InvalidOperationException)
    {
      if(!automatic)throw;
      fallback++;
    }
  }
  return count;
}
