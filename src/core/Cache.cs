// Cache contains no Grasshopper sockets, output objects or mutable toolpaths.
// Compare duplicate geometries (including their input order) to detect in-place
// model edits even if the same reference or bounding box is presented again.
private class SliceCache
{
  public List<GeometryBase> input;
  public double pitch,tolerance,minZ;
  public List<List<Section>> layers=new List<List<Section>>();
  public List<Section> baseline,auto;
  public LayerSchedule adaptive;
  public int open,closed,skipped;
  public bool Matches(List<GeometryBase> other,double h,double tol,int count,double z)
  {
    if(pitch!=h || tolerance!=tol || minZ!=z || layers.Count!=count || input.Count!=other.Count)return false;
    for(int i=0;i<other.Count;i++)
      if(other[i].GetType()!=input[i].GetType() ||
        other[i].DataCRC(0)!=input[i].DataCRC(0) ||
        !GeometryBase.GeometryEquals(other[i],input[i]))return false;
    return true;
  }
}
private SliceCache previousCut;
private int cutRun;
private SliceCache GetSections(List<GeometryBase> solids,double h,double tol,int count,double minZ)
{
  if(previousCut!=null && previousCut.Matches(solids,h,tol,count,minZ))return previousCut;
  var nc=new SliceCache{pitch=h,tolerance=tol,minZ=minZ,input=solids};
  for(int i=0;i<count;i++)
  {
    var set=Cut(solids,minZ+(i+0.5)*h,i,tol);
    if(set.Count==0)nc.skipped++;
    foreach(Section section in set){if(section.ring)nc.closed++;else nc.open++;}
    nc.layers.Add(set);
  }
  var represented=new HashSet<int>(nc.layers.SelectMany(row=>row).Select(s=>s.source));
  var absent=Enumerable.Range(1,solids.Count).Where(id=>!represented.Contains(id)).ToArray();
  Require(absent.Length==0,"以下连通体没有截线，已停止导出。请调整层高或分开切片。编号 "+String.Join(", ",absent));
  nc.baseline=Plan(nc.layers,false);
  nc.auto=Plan(nc.layers,true);
  previousCut=nc;
  ++cutRun;
  return nc;
}
