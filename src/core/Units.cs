private bool armed;
private string lastSave;
private static bool Finite(double x) {return !Double.IsNaN(x) && !Double.IsInfinity(x);}
private static void Require(bool ok,string message) { if(!ok) throw new InvalidOperationException(message); }
private static string Precise(double a) {return a.ToString("0.########",CultureInfo.InvariantCulture);}
private static string Fmt(double a)
{
  return (Math.Abs(a)<0.00005?0.0:a).ToString("0.####",CultureInfo.InvariantCulture);
}
private static string Coords(Point3d p) {return "("+Fmt(p.X)+", "+Fmt(p.Y)+", "+Fmt(p.Z)+")";}
private static string G(Point3d p,double speed)
{
  Require(p.IsValid,"出现无效路径点。");
  return "G1 X"+Fmt(p.X)+" Y"+Fmt(p.Y)+" Z"+Fmt(p.Z)+" F"+Fmt(speed);
}
private static Point3d Rounded(Point3d a,Point3d b)
{
  return new Point3d(Math.Round(a.X-b.X,4),Math.Round(a.Y-b.Y,4),Math.Round(a.Z-b.Z,4));
}
private static Point3d DocPoint(Point3d p,double scale) {return new Point3d(p.X/scale,p.Y/scale,p.Z/scale);}
private static Curve PolylineOf(List<Point3d> pts,double scale)
{
  return new PolylineCurve(pts.Select(p=>DocPoint(p,scale)));
}
private static double XY(Point3d a,Point3d b)
{
  double x=a.X-b.X, y=a.Y-b.Y;
  return Math.Sqrt(x*x+y*y);
}
