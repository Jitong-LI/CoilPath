// Bead sweep. Interpolate a horizontal side vector across vertical
// turns so the cross-section remains defined on the short layer connectors.
private static Mesh StrokeMesh(List<Point3d> pts,double h,double w,double scale,int arcSteps,
  int profile,int rimEnd,Point3d before,Point3d after,bool endsAtArc,bool raw)
{
  var m=new Mesh();
  int k=before.IsValid || after.IsValid?32:12;
  if(profile==2)k=16;
  if(profile==1 && w>h)k+=2;
  var offset=new Point2d[k];
  for(int j=0;j<k;j++)
  {
    double t=2*Math.PI*j/k;
    if(profile==2)
    {
      double a=Math.Cos(t), b=Math.Sin(t), f=0.5/Math.Max(Math.Abs(a),Math.Abs(b));
      offset[j]=new Point2d(w*a*f,h*b*f);
    }
    else if(profile==1 && w>h)
    {
      double sign=j<k/2?1:-1;
      t=Math.PI*((double)(j%(k/2))/(k/2-1)-0.5);
      offset[j]=new Point2d(sign*(w-h+h*Math.Cos(t))/2,sign*h*Math.Sin(t)/2);
    }
    else offset[j]=new Point2d(w*Math.Cos(t)/2,h*Math.Sin(t)/2);
  }
  bool loop=pts[0].DistanceTo(pts[pts.Count-1])<0.00001;
  int n=pts.Count-(loop?1:0);
  Require(n>=2,"至少需要两个有效轮廓点。");
  Vector3d side=Vector3d.YAxis, previousUp=Vector3d.ZAxis;
  Vector3d enter=Vector3d.YAxis, exit=Vector3d.YAxis;
  if(arcSteps>0)
  {
    enter=Vector3d.CrossProduct(Vector3d.ZAxis,pts[1]-pts[0]);
    exit=Vector3d.CrossProduct(Vector3d.ZAxis,pts[arcSteps]-pts[arcSteps-1]);
    enter.Unitize();exit.Unitize();
    if(enter*exit<0)exit=-exit;
  }
  for(int i=0;i<n;i++)
  {
    Point3d a=pts[i>0?i-1:(loop?n-1:0)], b=pts[i+1<n?i+1:(loop?0:n-1)];
    if(i==0 && before.IsValid)a=before;
    bool entry=i==n-1 && after.IsValid;
    if(entry)b=after;
    Vector3d axis=b-a;
    if(!axis.Unitize())
    {
      axis=b-pts[i];
      if(!axis.Unitize())axis=Vector3d.XAxis;
    }
    // On the angle bisector plane, offset d consumes d*(out-in)/2 of
    // each adjacent chord. Even with unequal sampling, retaining 20% of
    // each chord prevents longitudinal reversal of the mesh inside an arc.
    // This is a display envelope only. Toolpath and flow stay unchanged.
    Vector3d bend=Vector3d.Zero;
    double limit=0;
    // Include both ends of the short trimmed incoming chord and both
    // ends of the first horizontal step after leaving the sloping rim.
    bool bendFrame=raw || (rimEnd>=0 && i<=rimEnd+1) || (after.IsValid && i>=n-2);
    if(bendFrame)
    {
      Vector3d incoming=pts[i]-a, outgoing=b-pts[i];
      limit=0.8*Math.Min(incoming.Length,outgoing.Length);
      if(incoming.Unitize() && outgoing.Unitize())
      {
        Vector3d bisector=incoming+outgoing;
        if(bisector.Length>1e-8 && bisector.Unitize())
        {
          axis=bisector;
          bend=outgoing-incoming;
        }
      }
    }
    Vector3d candidate=Vector3d.CrossProduct(Vector3d.ZAxis,axis);
    // Blend horizontal width axes through the nearly vertical apex.
    // The horizontal normal alone flips by 180 degrees at this point.
    if(arcSteps>0)
    {
      if(i<=arcSteps)
      {
        double u=(double)i/arcSteps;
        candidate=enter*(1-u)+exit*u;
      }
    }
    if(entry && endsAtArc)
      candidate=Vector3d.CrossProduct(Vector3d.ZAxis,after-pts[i]);
    if(bendFrame)candidate-=axis*(axis*candidate);
    // Carry the closest complete frame. A side-only sign choice could
    // reverse the height axis at an acute planar corner of a raw stroke.
    if(!candidate.Unitize())candidate=side;
    Vector3d up=Vector3d.CrossProduct(axis,candidate);
    up.Unitize();
    if(i>0)
    {
      double sameSide=candidate*side, sameUp=up*previousUp;
      double score=sameSide+sameUp;
      bool flip=arcSteps>0 && i<=rimEnd+1 ? sameSide<0 :
        score < -1e-8 || (Math.Abs(score)<=1e-8 && sameUp<0);
      if(flip){candidate=-candidate;up=-up;}
    }
    side=candidate;
    previousUp=up;
    double shrink=0;
    if(limit>0)
    {
      // Analytic support of the full section along the bend normal.
      double x=Math.Abs(side*bend), y=Math.Abs(up*bend);
      double reach=0.5*(profile==1 && w>h?(w-h)*x+h*Math.Sqrt(x*x+y*y):
        profile==2?w*x+h*y:Math.Sqrt(w*w*x*x+h*h*y*y));
      if(reach>limit)shrink=(1-limit/reach)/(bend*bend);
    }
    for(int j=0;j<k;j++)
    {
      Vector3d delta=side*offset[j].X+up*offset[j].Y;
      if(shrink>0)delta-=bend*(shrink*Math.Max(0,delta*bend));
      Point3d p=pts[i]+delta;
      m.Vertices.Add(DocPoint(p,scale));
    }
  }
  for(int i=0;i<(loop?n:n-1);i++)
  {
    int a=i*k,b=((i+1)%n)*k;
    for(int j=0;j<k;j++)
    {
      int q=(j+1)%k;
      m.Faces.AddFace(a+j,a+q,b+q,b+j);
    }
  }
  if(!loop)
  {
    int first=m.Vertices.Add(DocPoint(pts[0],scale));
    int last=m.Vertices.Add(DocPoint(pts[n-1],scale));
    int end=(n-1)*k;
    for(int j=0;j<k;j++)
    {
      int q=(j+1)%k;
      m.Faces.AddFace(first,q,j);
      m.Faces.AddFace(last,end+j,end+q);
    }
  }
  m.Normals.ComputeNormals();
  m.Compact();
  return m;
}
