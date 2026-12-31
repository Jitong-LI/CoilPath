// Overlap of two equal footprints on a local section, with parallel paths assumed.
// Only compare the ascending tail with the lower horizontal trace.
// Finite XY distance is used as a transverse offset proxy at the tip.
private static double RampOverlap(Point3d p,List<Point3d> lower,double w,double h,int profile,out double dx,out double dz)
{
  double d2=double.PositiveInfinity;
  for(int i=1;i<lower.Count;i++)
  {
    Point3d a=lower[i-1];
    Vector3d v=lower[i]-a;
    double n=v.X*v.X+v.Y*v.Y;
    if(n<1e-14)continue;
    double t=Math.Max(0,Math.Min(1,((p.X-a.X)*v.X+(p.Y-a.Y)*v.Y)/n));
    double x=p.X-a.X-v.X*t, y=p.Y-a.Y-v.Y*t;
    d2=Math.Min(d2,x*x+y*y);
  }
  dx=Math.Sqrt(d2);
  dz=p.Z-lower.Last().Z;
  double z=Math.Abs(dz);
  if(z>=h || dx>=w)return 0;
  if(profile==2)return (1-dx/w)*(1-z/h);
  if(profile==1 && w>h)
  {
    // Capsule overlap. Integrate intersecting horizontal intervals over half
    // the shared height, then mirror around z/2 by central symmetry.
    const int N=128;
    double r=h/2, flat=(w-h)/2, dy=(h-z)/(2*N), sum=0;
    for(int j=0;j<N;j++)
    {
      double y=z/2+(j+0.5)*dy;
      double a=flat+Math.Sqrt(Math.Max(0,r*r-y*y));
      double b=flat+Math.Sqrt(Math.Max(0,r*r-(y-z)*(y-z)));
      sum+=Math.Max(0,Math.Min(2*a,a+b-dx));
    }
    return Math.Min(1,2*dy*sum/((w-h)*h+Math.PI*r*r));
  }
  double d=Math.Sqrt(d2/(w*w)+dz*dz/(h*h));
  if(d>=1)return 0;
  return 2.0/Math.PI*(Math.Acos(d)-d*Math.Sqrt(1-d*d));
}
