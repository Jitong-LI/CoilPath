// A job-local monochrome field. In memory only, no external file I/O.
private sealed class Relief
{
  public int start,stop,n;
  public double twist;
  public byte[] map;
  public bool open;
  public Relief(string input,int first,int last,int count,double degrees,bool enabled)
  {
    start=first==0?0:first-1; stop=last==0?count-1:last-1;
    Require(first>=0 && last>=0 && start<=stop && stop<count && Finite(degrees),"纹理层号或扭转无效。");
    twist=degrees/360.0; open=enabled;
    if(String.IsNullOrEmpty(input))return;
    const string bad="图像码损坏，请从 Texture.html 重新复制整行或填 OFF。";
    Require(input.Length<22000,bad);
    string[] p=input.Split(':');
    uint expected=0,a=1,b=0;
    Require(p.Length==4 && p[0]=="CPIMG1" && Int32.TryParse(p[1],out n) &&
      (n==32 || n==64 || n==128) && UInt32.TryParse(p[2],out expected),bad);
    try {map=Convert.FromBase64String(p[3]);}
    catch(FormatException){throw new InvalidOperationException(bad);}
    Require(map.Length==n*n && Convert.ToBase64String(map)==p[3],bad);
    foreach(byte q in map){a=(a+q)%65521;b=(b+a)%65521;}
    Require(((b<<16)|a)==expected,bad);
  }
  private double Row(int y,int lo,int hi,double u)
  {
    double a=map[y*n+lo]-128,b=map[y*n+hi]-128;
    return (1-u)*a/(a>0?127:128)+u*b/(b>0?127:128);
  }
  public double Value(double u,double layer,int ribs,bool ring)
  {
    double phase=(layer-start)*twist;
    if(n==0)return Math.Sin(2*Math.PI*(u*ribs+phase));
    double x=u+phase;
    if(ring || phase!=0)x=(x-Math.Floor(x))*n;
    else x=Math.Min(1,Math.Max(0,x))*(n-1);
    double y=(1-Math.Max(0,Math.Min(1,(layer-start)/Math.Max(1,stop-start))))*(n-1);
    int lo=(int)x%n,hi=(lo+1)%n,j=(int)y;
    double v=y-j;
    return (1-v)*Row(j,lo,hi,x-Math.Floor(x))+v*Row(Math.Min(n-1,j+1),lo,hi,x-Math.Floor(x));
  }
}
private static void EmbossOpen(List<Part> parts,Relief field,double amplitude,int ribs,double width)
{
  if(!field.open || amplitude<=0)return;
  long total=parts.Sum(q=>(long)q.pts.Count);
  // Work on the already trimmed path. Its end points, arc and ramp stay fixed.
  foreach(Part part in parts)
  {
    if(part.kind!="OPEN" || part.layer<field.start || part.layer>field.stop)continue;
    var src=part.pts;
    double[] s=new double[src.Count];
    for(int k=1;k<src.Count;k++)s[k]=s[k-1]+src[k].DistanceTo(src[k-1]);
    double length=s.Last(),guard=Math.Min(width,length/6);
    if(length<0.001)continue;
    bool reverse=Before(src.Last(),src[0]);
    var result=new List<Point3d>{src[0]};
    for(int k=1;k<src.Count;k++)
    {
      double ds=s[k]-s[k-1];
      int steps=Math.Max(1,(int)Math.Ceiling(ds/length*(field.n>0?field.n*3:ribs*16)));
      total+=steps-1;
      Require(total<=1600000,"采样超过 160 万点，请分段求解。");
      for(int j=1;j<=steps;j++)
      {
        double t=(double)j/steps;
        double d=s[k-1]+ds*t;
        Point3d q=j==steps?src[k]:src[k-1]+(src[k]-src[k-1])*t;
        Point3d unshifted=q;
        double fade=Math.Min(1,(Math.Min(d,length-d)-guard)/guard);
        if(fade>0)
        {
          var tangent=src[Math.Min(k+(j==steps?1:0),src.Count-1)]-src[k-1];
          if(reverse)tangent=-tangent;
          q=Texture(q,tangent,reverse?1-d/length:d/length,part.layer,
                    amplitude*fade*fade*(3-2*fade),ribs,field,false);
        }
        ForwardRelief(unshifted-(src[k]-src[k-1])/steps,unshifted,result.Last(),q);
        result.Add(q);
      }
    }
    part.pts=result;
  }
}
// A displacement that collapses or reverses a sampling interval along the
// original planar direction cannot be used as a local relief on that wall.
private static void ForwardRelief(Point3d a,Point3d b,Point3d u,Point3d v)
{
  double dx=b.X-a.X,dy=b.Y-a.Y;
  if(dx*dx+dy*dy<1e-16)return;
  Require(dx*(v.X-u.X)+dy*(v.Y-u.Y)>1e-10*(dx*dx+dy*dy),
    "纹理使路径折叠或反向，请减小振幅或调整图像。");
}
