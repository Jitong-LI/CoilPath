// Align the two laps by fractional XY arc length from the seam, not by
// vertex index. The spiral and the level contour can be sampled differently.
private static double[] PlanLengths(List<Point3d> points)
{
  var s=new double[points.Count];
  for(int i=1;i<points.Count;i++)s[i]=s[i-1]+XY(points[i-1],points[i]);
  return s;
}
private static Point3d LapPoint(List<Point3d> pts,double[] s,int i,double u)
{
  double t=(u*s[s.Length-1]-s[i-1])/(s[i]-s[i-1]);
  return pts[i-1]+(pts[i]-pts[i-1])*Math.Max(0,Math.Min(1,t));
}
// On each common arc-length interval the relative displacement is affine.
// Intersect the low-pitch band and the width cylinder, then measure on the
// level loop. This flags possible crowding, not physical overlap or volume.
private static double LowPitchLength(List<Point3d> spiral,List<Point3d> level,double h,double w,out double loop)
{
  double[] a=PlanLengths(spiral), b=PlanLengths(level);
  double lower=a[a.Length-1];
  loop=b[b.Length-1];
  Require(lower>0 && loop>0,"路径小于导出精度。");
  double low=0,u=0;
  int i=1,j=1;
  while(i<a.Length && j<b.Length)
  {
    double ua=a[i]/lower,ub=b[j]/loop,end=Math.Min(ua,ub);
    if(end>u)
    {
      Vector3d d=LapPoint(level,b,j,u)-LapPoint(spiral,a,i,u);
      Vector3d v=(LapPoint(level,b,j,end)-LapPoint(spiral,a,i,end))-d;
      double left=0,right=1;
      if(Math.Abs(v.Z)>1e-14)
      {
        double t=-d.Z/v.Z,half=h/(2*Math.Abs(v.Z));
        left=Math.Max(left,t-half);
        right=Math.Min(right,t+half);
      }
      else if(Math.Abs(d.Z)>=h/2)right=0;
      double axis=v.X*v.X+v.Y*v.Y;
      if(axis>1e-20)
      {
        double t=-(d.X*v.X+d.Y*v.Y)/axis;
        double x=d.X+t*v.X,y=d.Y+t*v.Y;
        double half=Math.Sqrt(Math.Max(0,(w*w-x*x-y*y)/axis));
        left=Math.Max(left,t-half);
        right=Math.Min(right,t+half);
      }
      else if(d.X*d.X+d.Y*d.Y>=w*w)right=0;
      low+=Math.Max(0,right-left)*(end-u)*loop;
    }
    if(ua<=ub)i++;
    if(ub<=ua)j++;
    u=end;
  }
  return low;
}
