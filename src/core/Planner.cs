private static bool Before(Point3d a,Point3d b)
{
  return a.X<b.X-1e-6 || (Math.Abs(a.X-b.X)<=1e-6 && a.Y<b.Y);
}
private static List<Section> Plan(List<List<Section>> layers,bool auto)
{
  // A lower run of rings may feed a slot higher up the same wall.
  // Anchor the seam to a future endpoint, then project it down the shell.
  // Forward-only nearest selection would lock onto the wrong side.
  var anchors=new Dictionary<int,Point3d>();
  if(auto && layers.Count>1 && layers[0].Count==1 && layers[0][0].ring)
  {
    int end=0;
    int id=layers[0][0].source;
    while(end<layers.Count && layers[end].Count==1 && layers[end][0].ring && layers[end][0].source==id)end++;
    if(end<layers.Count && layers[end].Count==1 && !layers[end][0].ring && layers[end][0].source==id)
    {
      var next=layers[end][0];
      double bestCost=Double.PositiveInfinity;
      foreach(Point3d endpoint in new Point3d[]{next.A,next.B})
      {
        var route=new Dictionary<int,Point3d>();
        Point3d p=endpoint;
        double cost=0;
        for(int i=end-1;i>=0;i--)
        {
          Curve c=layers[i][0].c;
          double t;
          Require(c.ClosestPoint(p,out t),"无法定位开口下方的接缝。");
          Point3d q=c.PointAt(t);
          cost+=XY(q,p);
          route[i]=q;
          p=q;
        }
        if(cost<bestCost){anchors=route;bestCost=cost;}
      }
    }
  }
  var result=new List<Section>();
  Point3d prev=Point3d.Unset;
  foreach(List<Section> layer in layers)
  {
    var todo=new List<Section>(layer);
    while(todo.Count>0)
    {
      Section best=null;
      double score=Double.PositiveInfinity;
      bool flip=false;
      double seam=0;
      Point3d chosen=Point3d.Unset;
      foreach(Section s in todo)
      {
        bool near=auto && prev.IsValid;
        Point3d start=s.A;
        bool reverse=false;
        double t=0;
        if(s.ring)
        {
          BoundingBox bb=s.c.GetBoundingBox(true);
          Point3d target=near?prev:new Point3d(bb.Min.X-bb.Diagonal.Length,bb.Center.Y,s.A.Z);
          if(anchors.ContainsKey(s.layer))target=anchors[s.layer];
          Require(s.c.ClosestPoint(target,out t),"找不到接缝位置。");
          start=s.c.PointAt(t);
        }
        else if(near && XY(prev,s.B)+1e-7<XY(prev,s.A))
        {
          reverse=true;start=s.B;
        }
        double distance=near?XY(prev,start):0;
        if(best==null || distance<score-1e-7 || (Math.Abs(distance-score)<1e-7 && Before(start,chosen)))
        {
          best=s;flip=reverse;score=distance;seam=t;chosen=start;
        }
      }
      Curve c=best.c.DuplicateCurve();
      if(flip) Require(c.Reverse(),"开路反向失败。");
      if(best.ring && chosen.DistanceTo(c.PointAtStart)>1e-7)
        Require(c.ChangeClosedCurveSeam(seam),"闭路接缝调整失败。");
      var selected=new Section{c=c,layer=best.layer,ring=best.ring,source=best.source,single=layer.Count==1};
      result.Add(selected);
      prev=selected.B;
      todo.Remove(best);
    }
  }
  return result;
}
private static double GapLength(List<Section> sections)
{
  double d=0;
  for(int i=1;i<sections.Count;i++)d+=XY(sections[i-1].B,sections[i].A);
  return d;
}
private static Point3d[] Samples(Section s,double step,double ripple,int ribs)
{
  double target=Math.Ceiling(s.c.GetLength()/step);
  Require(target<500000,"单条路径过长，请检查模型单位。");
  int count=Math.Max((int)target,s.ring?60:2);
  if(ripple>0)count=Math.Max(count,ribs*16);
  Point3d[] pts;
  s.c.DivideByCount(count,true,out pts);
  Require(pts!=null && pts.Length>=count,"曲线采样失败。");
  if(pts.Length==count)Array.Resize(ref pts,count+1);
  pts[0]=s.A;pts[count]=s.B;
  return pts;
}
// Keep the original breakpoints of a planar polyline. Uniform resampling
// alone can cut a corner by substantially more than the relief amplitude.
private static Point3d[] TexturedPolyline(Polyline pl,int frequency,out double[] phase)
{
  var pts=new List<Point3d>{pl[0]};
  var position=new List<double>{0};
  double length=pl.Length,d=0;
  Require(length>0 && pl.Count<500000,"单条路径过长，请检查模型单位。");
  for(int i=1;i<pl.Count;i++)
  {
    double span=pl[i-1].DistanceTo(pl[i]);
    int steps=Math.Max(1,(int)Math.Ceiling(frequency*span/length));
    Require(steps<500000-pts.Count,"单条路径过长，请检查模型单位。");
    for(int j=1;j<=steps;j++)
    {
      double u=(double)j/steps;
      pts.Add(j==steps?pl[i]:pl[i-1]+(pl[i]-pl[i-1])*u);
      position.Add((d+span*u)/length);
    }
    d+=span;
  }
  phase=position.ToArray();
  return pts.ToArray();
}
private static Point3d[] SpiralSamples(Section s,int n)
{
  Point3d[] points;
  s.c.DivideByCount(n,true,out points);
  Require(points!=null && points.Length>=n,"螺旋采样失败。");
  if(points.Length==n)Array.Resize(ref points,n+1);
  points[n]=points[0]=s.A;
  return points;
}
// Piecewise arc-length samples share the seam. Texture phase follows height,
// not the index of the move, so the boundary of two turns stays continuous.
private static Point3d Texture(Point3d p,Vector3d tangent,double u,double layer,double amplitude,int ribs,Relief field,bool ring=true)
{
  if(amplitude==0)return p;
  var outward=new Vector3d(tangent.Y,-tangent.X,0);
  if(!outward.Unitize())return p;
  return p+outward*(amplitude*field.Value(u,layer,ribs,ring));
}
private static List<Part> Routes(List<Section> p,bool spiral,double step,double amp,int ribs,bool blendOut,bool easeSeam=false,Relief field=null)
{
  var parts=new List<Part>();
  int total=0;
  if(spiral)
  {
    double m=p.Max(s=>s.c.GetLength());
    Require(m/step<500000,"单圈采样过多。");
    int plain=Math.Max(72,(int)Math.Ceiling(m/step));
    int dense=amp>0?Math.Max(plain,field.n>0?field.n*3:ribs*16):plain;
    long samples=0;
    Point3d[] a=null;
    for(int i=1;i<p.Count;i++)
    {
      // A spiral record runs from sample plane i-1 to i. Only selected
      // records may adopt a finer sampling grid. A shared point always
      // uses the preceding record's final vertex.
      bool active=amp>0 && i-1>=field.start && i-1<=field.stop;
      int n=active?dense:plain;
      samples+=n;
      Require(samples<1600000,"螺旋采样超过 160 万点，请分段求解。");
      if(a==null || a.Length!=n+1)a=SpiralSamples(p[i-1],n);
      Point3d[] b=SpiralSamples(p[i],n);
      {
        Require(p[i].source==p[i-1].source,"相邻截面来自不同物体，请关闭螺旋模式。");
        var pts=new List<Point3d>();
        Point3d original=Point3d.Unset;
        for(int j=0;j<=n;j++)
        {
          double t=(double)j/n;
          int hi=(j+1)%n,lo=(j+n-1)%n;
          // Delay the rise progressively over the final three revolutions.
          // Interpolate all coordinates with the same bounded weight. Endpoints
          // stay fixed. The level lap still closes with zero gap at the seam.
          double weight=easeSeam && blendOut ? Math.Max(0,(i-p.Count+4)/3.0) : 0;
          double u=t+weight*(t*t*t*t-t);
          Vector3d tangent=(a[hi]-a[lo])*(1.0-u)+(b[hi]-b[lo])*u;
          Point3d q=a[j]+(b[j]-a[j])*u;
          // Ease out the displacement at a transition to the real open rim.
          double fade=blendOut?Math.Min(1.0,(p.Count-i-u)/3.0):1.0;
          double level=i-1+u;
          if(active && field.start>0)fade*=Math.Min(1,Math.Max(0,level-field.start));
          if(active && field.stop<p.Count-2)fade*=Math.Min(1,Math.Max(0,field.stop+1-level));
          Point3d displaced=active?Texture(q,tangent,t,level,amp*fade,ribs,field):q;
          if(j>0 && active)ForwardRelief(original,q,pts[j-1],displaced);
          original=q;
          pts.Add(displaced);
        }
        if(parts.Count>0)pts[0]=parts[parts.Count-1].pts.Last();
        parts.Add(new Part{source=p[i].source,layer=i-1,single=true,kind="SPIRAL",pts=pts});
      }
      a=b;
    }
  }
  else
  {
    foreach(Section s in p)
    {
      Polyline pl;
      bool active=s.ring && amp>0 && s.layer>=field.start && s.layer<=field.stop;
      double[] phase=null;
      Point3d[] points;
      if(s.c.TryGetPolyline(out pl))
        points=active?TexturedPolyline(pl,field.n>0?field.n*4:ribs*16,out phase):pl.ToArray();
      else
        points=Samples(s,step,active?amp:0,active && field.n>0?field.n/4:ribs);
      var pts=new List<Point3d>();
      int n=points.Length-1;
      for(int j=0;j<=n;j++)
      {
        double t=phase==null?(double)j/n:phase[j];
        Point3d q=points[j];
        if(active)
          q=Texture(q,points[(j+1)%n]-points[(j+n-1)%n],t,s.layer,amp,ribs,field);
        if(j>0 && active)ForwardRelief(points[j-1],points[j],pts[j-1],q);
        pts.Add(q);
      }
      if(s.ring)pts[n]=pts[0];
      total+=n;
      Require(total<=1600000,"采样超过 160 万点，请分段求解。");
      parts.Add(new Part{source=s.source,layer=s.layer,single=s.single,kind=s.ring?"CLOSED":"OPEN",pts=pts});
    }
  }
  return parts;
}
