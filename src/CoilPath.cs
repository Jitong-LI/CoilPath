// CoilPath 0.3.1 · Jitong-LI · https://github.com/Jitong-LI/CoilPath
// Noncommercial use under LICENSE. Retain attribution and mark modifications.
// Grasshopper C# script body. tools/build.py creates the typed sockets.
bool request = Export && armed;
bool released = !Export && !armed;
armed = !Export;
try
{
  double scale = 1.0;
  RhinoDoc doc = RhinoDoc.ActiveDoc;
  if (doc != null)
  {
    Require(doc.ModelUnitSystem != UnitSystem.None && doc.ModelUnitSystem != UnitSystem.Unset,
      "请先为 Rhino 模型设置长度单位。");
    scale = RhinoMath.UnitScale(doc.ModelUnitSystem, UnitSystem.Millimeters);
  }
  Require(scale > 0 && Finite(scale), "无法确定文档单位。");
  Require(H > 0 && W > 0 && Feed > 0 && Move > 0 && Finite(H+W+Feed+Move), "层高、线宽和速度必须为正。");
  Require(Ripple >= 0 && Finite(Ripple) && Ribs > 0, "请检查纹理振幅和条数。");
  Require(Finite(QMax) && QMax>=0 && Finite(Gain) && Gain>=0 && Gain<=1,"流量上限或补偿比例无效。");
  Require(Profile>=0 && Profile<=2 && Finite(AreaMM2) && AreaMM2>=0, "请检查截面与实测值。");
  Require(Profile!=1 || W>=H, "圆端矩形要求线宽不小于层高。");
  string shape=new string[]{"椭圆","圆端矩形","矩形"}[Profile];
  double geomArea=Profile==0?Math.PI*W*H/4:Profile==1?H*(W-H)+Math.PI*H*H/4:W*H;
  // AreaMM2 is a measured, steady-state extruded volume per path length.
  // It rescales volume only. The chosen profile still describes the footprint.
  double area=AreaMM2>0?AreaMM2:geomArea;
  Require(Finite(area) && area>0, "截面面积超出范围。");
  double feedLimit=QMax>0?Math.Min(Feed,Math.Floor(10000000*QMax/area)/10000.0):Feed;
  Require(feedLimit>=0.0001,"流量上限过低，请检查参数。");
  double nominal=area*feedLimit/1000;
  double climbLength=0, savedML=0, peakCut=0;
  var flowRows=new List<string>{"layer,segment,x_end_mm,y_end_mm,z_end_mm,ds_mm,s_mid_mm,xy_mid_mm,z_gap_mid_mm,overlap_pct,gain,cut_pct,feed_mm_min,base_ml_min,target_ml_min,target_mm3_per_mm,target_mm3,profile_id,effective_mm2,measured_mm2"};
  List<GeometryBase> solids = new List<GeometryBase>();
  if (Mode == 0)
  {
    Require(Models!=null && Models.Count>0,"右键 Geometry → Set one Geometry，选择一个单壁曲面。");
    foreach (GeometryBase g in Models)
    {
      Require(g != null && g.IsValid, "输入含无效几何。");
      GeometryBase b = g.Duplicate();
      Require(b.Transform(Transform.Scale(Point3d.Origin, scale)), "毫米单位换算失败。");
      if (b is Extrusion) b = ((Extrusion)b).ToBrep();
      if (b is Surface) b = ((Surface)b).ToBrep();
      Require(b is Brep || b is Mesh, "请选择曲面、挤出体、Brep 或网格。");
      // Separate disconnected components even when one imported object
      // contains them all. Equal endpoint coordinates alone are not a join.
      if(b is Mesh)
      {
        Mesh[] pieces=((Mesh)b).SplitDisjointPieces();
        Require(pieces!=null && pieces.Length>0,"网格没有可用的连通面。");
        solids.AddRange(pieces);
      }
      else
      {
        Brep[] pieces=((Brep)b).GetConnectedComponents();
        // Rhino returns no split result for an already connected Brep.
        if(pieces==null || pieces.Length==0)solids.Add(b);
        else solids.AddRange(pieces);
      }
    }
  }
  else
  {
    if (Mode == 4) solids.Add(Inclined());
    if (Mode == 1 || Mode == 3) solids.Add(Wall(Mode == 3 ? 130 : 0));
    if (Mode == 2 || Mode == 3) solids.Add(Vase());
  }
  Require(solids.Count > 0, "请右键 Geometry 选择模型，或切换到示例。");
  BoundingBox box = BoundingBox.Empty;
  foreach (GeometryBase g in solids) box.Union(g.GetBoundingBox(true));
  Require(box.IsValid, "模型包围盒无效。");
  double height = box.Max.Z - box.Min.Z;
  double tol = Math.Min(0.005, Math.Min(H,W)*0.005);
  double n0 = Math.Floor((height + 1e-7) / H);
  Require(n0 >= 1, "模型高度小于一层。请降低层高或检查单位。");
  Require(n0 <= 20000, "一次求解超过 20000 层，请调整层高或分段计算。");
  int count = (int)n0;
  double step = Math.Max(0.25, Math.Min(6.0, W*0.5));
  var layers = new List<List<Section>>();
  int opens = 0, rings = 0, skipped = 0;
  for (int i=0; i<count; ++i)
  {
    double z = box.Min.Z + (i+0.5)*H;
    List<Section> set = Cut(solids,z,i,tol);
    if (set.Count == 0) skipped++;
    foreach (Section s in set) { if (s.ring) ++rings; else ++opens; }
    layers.Add(set);
  }
  Require(opens+rings > 0, "未截到有效路径。请检查曲面的高度和方向。");
  var baseline = Plan(layers, false);
  var plan = Plan(layers, Auto);
  int prefix=0;
  if(Spiral && skipped==0 && layers.All(q=>q.Count==1))
    while(prefix<count && plan[prefix].ring)prefix++;
  if(prefix<2 || (prefix<count && (!Auto || plan.Skip(prefix).Any(q=>q.ring))))prefix=0;
  for(int i=1;i<prefix;i++)
    if(plan[i].source!=plan[i-1].source || XY(plan[i-1].B,plan[i].A)>W+tol)prefix=0;
  bool spiral=prefix>0;
  double baseXY = GapLength(baseline);
  double chosenXY = GapLength(plan);
  var parts=new List<Part>();
  if(spiral)parts.AddRange(Routes(plan.Take(prefix).ToList(),true,step,Ripple,Ribs,prefix<count));
  // At a slotted rim the next contour is planar. Follow the last full
  // section once at constant Z, otherwise the local pitch jumps to 2H
  // on one side of the seam when switching from helix to open paths.
  bool levelTurn=spiral && prefix<plan.Count;
  if(levelTurn)parts.AddRange(Routes(new List<Section>{plan[prefix-1]},false,step,0,Ribs,false));
  if(prefix<plan.Count)parts.AddRange(Routes(plan.Skip(prefix).ToList(),false,step,Ripple,Ribs,false));
  Point3d origin = parts[0].pts[0];
  // A starting radius for geometry only. A manual value must fit every eligible corner.
  double suggestedR=Math.Round(0.275*H,4);
  if(AutoRadius)TurnR=suggestedR;
  Require(Finite(TurnR) && TurnR>=0,"请检查折返半径。");
  int fallback=0;
  int roundTurns=(TurnR>0 && Auto)?PrepareArcs(parts,solids,origin,H,TurnR,tol,AutoRadius,ref fallback):0;
  Origin = new Point3d(origin.X/scale,origin.Y/scale,origin.Z/scale);
  var slices = new Grasshopper.DataTree<Curve>();
  var paths = new Grasshopper.DataTree<Curve>();
  var moves = new Grasshopper.DataTree<Curve>();
  var meshes = new Grasshopper.DataTree<Mesh>();
  var visible = new List<GeometryBase>();
  var links = new List<Curve>();
  var marks = new List<Point3d>();
  var rows = new List<string>();
  var code = new List<string>();
  var strokes = new List<Curve>();
  var chain = new List<Point3d>();
  Require(Layer>=0 && Layer<=count,"检查层超出范围。请设置为 0 或 1 到 "+count+"。");
  int inspect=Layer;
  foreach (Section s in plan)
  {
    Curve local = s.c.DuplicateCurve();
    local.Translate(Point3d.Origin - origin);
    local.Transform(Transform.Scale(Point3d.Origin,1.0/scale));
    slices.Add(local,new Grasshopper.Kernel.Data.GH_Path(s.layer));
  }
  code.Add("; CoilPath 0.3.1 | XYZ MOTION ONLY | no extrusion or homing");
  code.Add("; Set the work origin to the physical first point before use.");
  code.Add("; H="+Precise(H)+" W="+Precise(W)+" slices="+count+" | mm");
  code.Add("; FLOW EFFECTIVE_MM2="+Precise(area)+" MEASURED_MM2="+Precise(AreaMM2)+
    " GAIN="+Precise(Gain)+" MAX_ML_MIN="+Precise(QMax)+" FEED_MM_MIN="+Fmt(feedLimit));
  code.Add("; ORIGIN_MM X="+Precise(origin.X)+" Y="+Precise(origin.Y)+" Z="+Precise(origin.Z));
  code.Add("; Generated with CoilPath by Jitong-LI | https://github.com/Jitong-LI/CoilPath");
  if(Profile!=0)code.Add("; PROFILE "+Profile);
  code.Add("G21");
  code.Add("G90");
  code.Add("; START");
  code.Add(G(Point3d.Origin,Move));
  Point3d prev = Point3d.Origin;
  int strokesCount = 1, joins = 0, vertexCount = 0;
  double laid = 0, idle = 0, largest = 0;
  var sample = new List<string>();
  List<Point3d> incomingSpiral=null;
  string seamNotice="";
  int firstBreak=0, rimLinks=0;
  for (int i=0; i<parts.Count; i++)
  {
    Part part = parts[i];
    var branch = new Grasshopper.Kernel.Data.GH_Path(part.layer);
    bool show = inspect == 0 || inspect == part.layer+1 || (spiral && !levelTurn && inspect==prefix && i==prefix-2);
    List<Point3d> pts = part.pts.Select(p=>Rounded(p,origin)).ToList();
    Point3d first = pts[0], last = pts[pts.Count-1];
    code.Add("; LAYER "+(part.layer+1)+"  "+part.kind+"  PATH "+(i+1));
    string transition = i==0 ? "起点" : "连续";
    double gap = XY(prev,first);
    if (i>0 && (first.DistanceTo(prev)>0.00001 || part.source!=parts[i-1].source || part.layer==parts[i-1].layer))
    {
      Part prior = parts[i-1];
      bool adjacent=part.layer==prior.layer+(prior.kind=="SPIRAL"?2:1) &&
        part.single && prior.single && part.source==prior.source &&
        Math.Abs(first.Z-prev.Z-H)<0.0002;
      List<Point3d> rim=part.turn;
      if(rim==null && adjacent && Auto && part.kind=="OPEN" && prior.kind=="OPEN" && gap>tol)
        rim=RimLink(solids[part.source-1] as Brep,prior.pts[prior.pts.Count-1],part.pts[0],origin,tol);
      if(adjacent && (rim!=null || gap<=W*0.5+1e-6))
      {
        transition=rim==null?"接续":"沿口";
        if(rim!=null)
        {
          if(part.turn!=null)
          {
            transition="圆弧 R"+Fmt(TurnR);
            code.Add("; TURN R="+Fmt(TurnR)+" STEPS="+part.arcSteps);
          }
          code.Add("; RIM "+(rim.Count+1));
          pts.InsertRange(0,rim);
          rimLinks++;
        }
        else code.Add("; JOIN");
        pts.Insert(0,prev);
        ++joins;
      }
      else
      {
        transition="断开";
        strokes.Add(PolylineOf(chain,scale));
        chain.Clear();
        if (firstBreak==0) firstBreak=part.layer+1;
        ++strokesCount;
        largest=Math.Max(largest,gap);
        code.Add("; TRAVEL | disengage material externally");
        double up=Math.Max(first.Z,prev.Z+H);
        var jump = new List<Point3d>{prev};
        foreach (Point3d q in new Point3d[]{new Point3d(prev.X,prev.Y,up),new Point3d(first.X,first.Y,up),first})
        {
          double dist=jump[jump.Count-1].DistanceTo(q);
          if (dist<0.00001) continue;
          idle+=dist;
          code.Add(G(q,Move));
          jump.Add(q);
        }
        Curve line=PolylineOf(jump,scale);
        moves.Add(line,branch);
        if (show) links.Add(line);
        code.Add("; RESUME");
      }
    }
    string audit=(part.layer+1)+"  "+part.kind+"  "+transition+"  ΔXY "+Fmt(gap)+" mm   "+
      Coords(first)+" → "+Coords(last);
    rows.Add(audit);
    if (show && sample.Count<3) sample.Add(audit);
    if (inspect==0 && i>0 && part.single && parts[i-1].single && part.kind!=parts[i-1].kind && part.kind!="CLOSED")
    {
      sample.Clear();
      sample.Add(rows[rows.Count-2]);
      sample.Add(audit);
    }
    // Flow is advisory. No extrusion axis or pneumatic controls are emitted.
    if(part.arcSteps>0)
    {
      var lower=parts[i-1].pts.Select(v=>Rounded(v,origin)).ToList();
      double walked=0;
      for(int j=part.arcSteps+1;j<=part.turn.Count+1;j++)
      {
        Point3d a=pts[j-1], b=pts[j];
        double ds=a.DistanceTo(b), dx, dz;
        if(ds<0.00001)continue;
        double overlap=RampOverlap(a+(b-a)*0.5,lower,W,H,Profile,out dx,out dz);
        double reduction=Gain*overlap, perMM=area*(1-reduction);
        flowRows.Add(String.Join(",",new double[]{part.layer+1,j-part.arcSteps,b.X,b.Y,b.Z,
           ds,walked+ds/2,dx,dz,100*overlap,Gain,100*reduction,feedLimit,nominal,nominal*(1-reduction),
           perMM,ds*perMM,Profile,area,AreaMM2}.Select(v=>v.ToString("0.########",CultureInfo.InvariantCulture)).ToArray()));
        walked+=ds;
        climbLength+=ds;
        savedML+=ds*area*reduction/1000;
        peakCut=Math.Max(peakCut,reduction);
      }
    }
    var clean = new List<Point3d>();
    for (int j=0;j<pts.Count;j++)
    {
      Point3d p = pts[j];
      if (clean.Count>0 && p.DistanceTo(clean[clean.Count-1])<0.00001) continue;
      if (clean.Count>0)
      {
        laid+=p.DistanceTo(clean[clean.Count-1]);
        code.Add(G(p,feedLimit));
      }
      clean.Add(p);
      if (chain.Count==0 || p.DistanceTo(chain[chain.Count-1])>0.00001) chain.Add(p);
    }
    Require(clean.Count>=2,"路径小于导出精度。");
    // Compare the rounded, deduplicated moves that actually go to the file.
    // Do not silently trim the continuous path or change any flow targets.
    if(levelTurn && i==prefix-2) incomingSpiral=clean;
    if(levelTurn && i==prefix-1)
    {
      double loop;
      double low=LowPitchLength(incomingSpiral,clean,H,W,out loop);
      string metric="SEAM_CHECK LAYER="+(part.layer+1)+" LOW_MM="+Precise(low)+" LOOP_MM="+Precise(loop);
      rows[rows.Count-1]+="  "+metric;
      code.Add("; "+metric);
      if(low>0)seamNotice="\n请复核平接层 "+(part.layer+1)+" · 低间距 "+Fmt(low)+" mm";
    }
    vertexCount+=clean.Count;
    Require(vertexCount<=1600000,"采样点超过 160 万个。请分段计算。");
    Curve outputCurve = PolylineOf(clean,scale);
    paths.Add(outputCurve,branch);
    if (show)
    {
      marks.Add(DocPoint(first,scale));
      if (Bead)
      {
        Require(vertexCount<=350000 || inspect>0,"请选定检查层，或关闭线宽预览以降低网格内存。");
        // Share the frame on each side of the layer boundary at a fitted turn.
        Point3d before=Point3d.Unset, after=Point3d.Unset;
        if(part.arcSteps>0 && i>0)
        {
          var priorPoints=parts[i-1].pts;
          before=Rounded(priorPoints[priorPoints.Count-2],origin);
        }
        if(i+1<parts.Count && parts[i+1].arcSteps>0)after=parts[i+1].turn[0];
        int rimEnd=part.arcSteps>0?part.turn.Count+1:-1;
        Mesh ribbon=StrokeMesh(clean,H,W,scale,part.arcSteps,Profile,rimEnd,before,after);
        meshes.Add(ribbon,branch);
        visible.Add(ribbon);
      }
      else visible.Add(outputCurve);
    }
    prev=last;
  }
  if (chain.Count>=2) strokes.Add(PolylineOf(chain,scale));
  code.Add("; END | strokes="+strokesCount);
  bool canWrite = (strokesCount==1 || AllowGaps) && skipped==0;
  // Disabled jobs expose statistics and toolpaths, but no executable lines.
  if (!canWrite) code.Clear();
  else StampJob(code,flowRows);
  double leftover=Math.Max(0,height-count*H);
  string mode=spiral?("螺旋 "+(prefix-1)+" 圈"+(prefix<count?" + 1 圈平接 + 开路往返":"")):(Auto?(opens>0 && rings>0?"开闭混合 · 分层连接":"逐层就近连接"):"固定方向对照");
  string sourceName=new string[]{"我的模型","波浪墙","闭合花器","多轮廓","斜口圆筒"}[Mode];
  Report=sourceName+"  /  "+mode+"\n"+
    (Auto && TurnR>0?"圆弧 "+roundTurns+"  ·  R "+Fmt(TurnR)+" mm"+(fallback>0?"  /  "+fallback+" 处改直接折返":""):
      "直接换层 · 建议半径 "+Fmt(suggestedR)+" mm")+"\n"+count+" 层    开路 "+opens+"    闭路 "+rings+"    空层 "+skipped+
    "\n"+strokesCount+" 笔    接续 "+joins+" 次（沿口 "+rimLinks+"）  空移 "+Fmt(idle)+" mm"+
    "\n路径 "+Fmt(laid)+" mm    顶部余高 "+Fmt(leftover)+" mm"+
    "\n截线间 XY 对照 "+Fmt(baseXY)+" → "+Fmt(chosenXY)+" mm"+
    "\n首点 (0, 0, 0)    层高 "+Fmt(H)+"    线宽 "+Fmt(W)+" mm"+
    "\n"+(skipped!=0?"存在空层，需检查模型后再导出。":strokesCount>1?"第 "+firstBreak+" 层首次断开，最大间距 "+Fmt(largest)+" mm。":"一笔连续。请复核悬空和干涉。")+seamNotice;
  Details=(inspect==0?"路径摘录":("检查层 "+inspect))+"   /   XYZ · mm\n"+
    String.Join("\n",sample.ToArray())+(spiral && !levelTurn && inspect==prefix?"\n末层显示到达此截面的最后一圈。":"");
  Display=visible;
  Motion=links;
  Starts=marks;
  Paths=paths;
  Travel=moves;
  Beads=meshes;
  Sections=slices;
  Stroke=strokes;
  FlowPlan=canWrite?flowRows:new List<string>();
  FlowInfo=shape+(AreaMM2>0?" · 实测 ":" · 估算 ")+Fmt(area)+" mm³/mm  |  F "+Fmt(feedLimit)+" mm/min"+
    "\n直线 "+Fmt(nominal)+" mL/min"+(QMax>0?" · 已考虑体积流量上限":" · 未设上限")+
    (climbLength>0?"\n斜升段平均减 "+Fmt(100000*savedML/(climbLength*area))+"% · 峰值 "+Fmt(peakCut*100)+"%":"\n无圆弧后的斜升段")+
    "\n目标挤出量仅供参考，未控制设备。";
  Code=code;
  Audit=rows;
  if (!canWrite) lastSave=skipped!=0?"存在空层，已禁用导出。":"多笔路径，默认不导出。确认空移后可开启「允许分笔」。";
  else if (request)
  {
    string file=Component.OnPingDocument().FilePath;
    Require(!String.IsNullOrEmpty(file),"请先保存 GH 文件再导出。");
    string dir=System.IO.Path.Combine(System.IO.Path.GetDirectoryName(file),"CoilPath-output");
    System.IO.Directory.CreateDirectory(dir);
    string dest=SavePair(dir,code,flowRows);
    lastSave="最近导出 · XYZ"+(flowRows.Count>1?" + 挤出量 CSV":"")+"\n"+dest;
  }
  else if (!released || lastSave==null || !lastSave.StartsWith("最近导出")) lastSave="可导出 · XYZ"+(flowRows.Count>1?" + 挤出量 CSV":"")+"\nGH 同级的 CoilPath-output 文件夹";
  File=lastSave;
}
catch (Exception ex)
{
  // Explicitly clear every data socket on an invalid solve. A null item
  // can otherwise look like a one-line job to a connected component.
  FlowPlan = new List<string>();
  FlowInfo = "";
  Details = "";
  Code = new List<string>();
  Audit = new List<string>();
  Sections = Paths = Stroke = Travel = Motion = new List<Curve>();
  Beads = new List<Mesh>();
  Starts = Origin = new List<Point3d>();
  Display = new List<GeometryBase>();
  lastSave = null;
  Report="请检查输入\n"+ex.Message;
  File="未完成导出。"+ex.Message;
  Component.AddRuntimeMessage(Grasshopper.Kernel.GH_RuntimeMessageLevel.Error,ex.Message);
}
// --- helpers ---

// An identical job has the same decimal identifier in both languages and
// on repeated solves. The identifier pairs files, it is not a signature.
private static void StampJob(List<string> motion,List<string> rows)
{
  int commands=0;
  var key=new StringBuilder();
  using(var hash=System.Security.Cryptography.SHA256.Create())
  {
    foreach(string line in motion.Concat(rows))
    {
      if(line.StartsWith("G1 ",StringComparison.Ordinal)) commands++;
      byte[] b=Encoding.UTF8.GetBytes(line+"\n");
      hash.TransformBlock(b,0,b.Length,null,0);
    }
    hash.TransformFinalBlock(new byte[0],0,0);
    byte[] raw=hash.Hash;
    for(int i=0;i<16;i+=4)
    {
      uint n=((uint)raw[i]<<24)|((uint)raw[i+1]<<16)|((uint)raw[i+2]<<8)|raw[i+3];
      key.Append((n%100000000).ToString("D8",CultureInfo.InvariantCulture));
    }
  }
  string id=key.ToString();
  motion.Insert(motion.IndexOf("G21"),"; JOB "+id+" POINTS="+commands+" RAMPS="+(rows.Count-1));
  rows[0]+=",job_id";
  for(int i=1;i<rows.Count;i++)rows[i]+=","+id;
}
private static void StageLines(string path,List<string> lines)
{
  using(var file=new System.IO.FileStream(path,System.IO.FileMode.CreateNew,System.IO.FileAccess.Write))
  using(var output=new System.IO.StreamWriter(file,new UTF8Encoding(false)))
  {
    foreach(string line in lines)output.WriteLine(line);
    output.Flush();
    file.Flush(true);
  }
  Require(System.IO.File.ReadLines(path,Encoding.UTF8).SequenceEqual(lines),"导出文件复读校验失败。");
}
// Both temporary files live on the target volume. Commit motion last, so
// a consumer opening a published G-code always finds its required sidecar.
private static string SavePair(string dir,List<string> motion,List<string> rows)
{
  string unique=Guid.NewGuid().ToString("N");
  string stem="CoilPath-"+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff",CultureInfo.InvariantCulture)+"-"+unique.Substring(0,8);
  string dest=System.IO.Path.Combine(dir,stem+".gcode");
  string csv=System.IO.Path.ChangeExtension(dest,"flow.csv");
  string stage=System.IO.Path.Combine(dir,"."+unique+".tmp");
  bool movedCsv=false, committed=false;
  try
  {
    StageLines(stage,motion);
    if(rows.Count>1)
    {
      StageLines(stage+".csv",rows);
      System.IO.File.Move(stage+".csv",csv);
      movedCsv=true;
    }
    System.IO.File.Move(stage,dest);
    committed=true;
    return dest;
  }
  finally
  {
    var cleanup=new List<string>{stage,stage+".csv"};
    if(movedCsv && !committed)cleanup.Add(csv);
    var remaining=new List<string>();
    foreach(string path in cleanup)
    {
      try{if(System.IO.File.Exists(path))System.IO.File.Delete(path);}
      catch(Exception){remaining.Add(path);}
    }
    if(remaining.Count>0)throw new System.IO.IOException("未能清理临时或不完整文件，请检查 "+String.Join(", ",remaining));
  }
}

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
private static Brep Inclined()
{
  Brep cylinder=new Cylinder(new Circle(40.0),120.0).ToBrep(false,false);
  Brep[] cut=cylinder.Trim(new Plane(new Point3d(0,0,80),new Vector3d(-0.5,0,1)),0.001);
  Require(cut!=null && cut.Length==1 && cut[0].IsValid,"无法建立斜口示例。");
  return cut[0];
}
private static Brep Wall(double dx)
{
  var pts=new List<Point3d>();
  for (int i=0;i<=16;i++)pts.Add(new Point3d(dx+6*i,14*Math.Sin(Math.PI*i/8.0),0));
  Curve profile=Curve.CreateInterpolatedCurve(pts,3);
  return Surface.CreateExtrusion(profile,new Vector3d(0,0,60)).ToBrep();
}
private static Brep Vase()
{
  var rings=new List<Curve>();
  for(int j=0;j<=10;j++)
  {
    double t=j/10.0;
    double r=31+13*Math.Sin(Math.PI*1.42*t)-4*Math.Sin(3*Math.PI*t)+5*t;
    rings.Add(new ArcCurve(new Circle(new Plane(new Point3d(0,0,100*t),Vector3d.ZAxis),r)));
  }
  return Brep.CreateFromLoft(rings,Point3d.Unset,Point3d.Unset,LoftType.Normal,false)[0];
}
private class Section
{
  public Curve c;
  public bool ring;
  public int layer;
  public bool single;
  public int source;
  public Point3d A { get {return c.PointAtStart;} }
  public Point3d B { get {return c.PointAtEnd;} }
}
private class Part
{
  public List<Point3d> pts;
  public int layer;
  public bool single;
  public string kind;
  public List<Point3d> turn;
  public int arcSteps;
  public int source;
}
private static List<Section> Cut(List<GeometryBase> shapes,double z,int i,double tol)
{
  var set=new List<Section>();
  Plane plane=new Plane(new Point3d(0,0,z),Vector3d.ZAxis);
  int index=0;
  foreach (GeometryBase shape in shapes)
  {
    ++index;
    BoundingBox b=shape.GetBoundingBox(false);
    if(z<b.Min.Z-tol || z>b.Max.Z+tol)continue;
    Curve[] curves=null;
    if(shape is Mesh)
    {
      Polyline[] lines=Rhino.Geometry.Intersect.Intersection.MeshPlane((Mesh)shape,plane);
      if(lines!=null) curves=lines.Select(q=>(Curve)new PolylineCurve(q)).ToArray();
    }
    else
    {
      Point3d[] points;
      Rhino.Geometry.Intersect.Intersection.BrepPlane((Brep)shape,plane,tol,out curves,out points);
    }
    if(curves==null || curves.Length==0) continue;
    Curve[] joined=Curve.JoinCurves(curves,tol,false);
    Require(joined!=null && joined.Length>0,"第 "+(i+1)+" 层无法拼接截线。");
    foreach(Curve c in joined)
    {
      if(c==null || !c.IsValid || c.GetLength()<tol*2)continue;
      if(!c.IsClosed && c.PointAtStart.DistanceTo(c.PointAtEnd)<tol) c.MakeClosed(tol);
      if(c.IsClosed)
      {
        CurveOrientation dir=c.ClosedCurveOrientation(Plane.WorldXY);
        Require(dir!=CurveOrientation.Undefined,"第 "+(i+1)+" 层闭路方向不明确。请检查自交。");
        if(dir==CurveOrientation.Clockwise)c.Reverse();
      }
      else if (Before(c.PointAtEnd,c.PointAtStart)) c.Reverse();
      set.Add(new Section{c=c,layer=i,ring=c.IsClosed,source=index});
    }
  }
  return set;
}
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
// Piecewise arc-length samples share the seam. Texture phase follows height,
// not the index of the move, so the boundary of two turns stays continuous.
private static Point3d Texture(Point3d p,Vector3d tangent,double u,double layer,double amplitude,int ribs)
{
  if(amplitude==0)return p;
  var outward=new Vector3d(tangent.Y,-tangent.X,0);
  if(!outward.Unitize())return p;
  return p+outward*(amplitude*Math.Sin(2*Math.PI*(u*ribs+layer/36.0)));
}
private static List<Part> Routes(List<Section> p,bool spiral,double step,double amp,int ribs,bool blendOut)
{
  var parts=new List<Part>();
  int total=0;
  if(spiral)
  {
    double m=p.Max(s=>s.c.GetLength());
    Require(m/step<500000,"单圈采样过多。");
    int n=Math.Max(72,(int)Math.Ceiling(m/step));
    if(amp>0)n=Math.Max(n,ribs*16);
    Require((long)n*(p.Count-1)<1600000,"螺旋采样超过 160 万点，请分段求解。");
    Point3d[] a=null;
    for(int i=0;i<p.Count;i++)
    {
      Point3d[] b;
      p[i].c.DivideByCount(n,true,out b);
      Require(b!=null && b.Length>=n,"螺旋采样失败。");
      if(b.Length==n)Array.Resize(ref b,n+1);
      b[n]=b[0]=p[i].A;
      if(a!=null)
      {
        Require(p[i].source==p[i-1].source,"相邻截面来自不同物体，请关闭螺旋模式。");
        var pts=new List<Point3d>();
        for(int j=0;j<=n;j++)
        {
          double t=(double)j/n;
          int hi=(j+1)%n,lo=(j+n-1)%n;
          Vector3d tangent=(a[hi]-a[lo])*(1.0-t)+(b[hi]-b[lo])*t;
          Point3d q=a[j]+(b[j]-a[j])*t;
          // Ease out the displacement at a transition to the real open rim.
          double fade=blendOut?Math.Min(1.0,(p.Count-i-t)/3.0):1.0;
          pts.Add(Texture(q,tangent,t,i-1+t,amp*fade,ribs));
        }
        if(parts.Count>0)pts[0]=parts[parts.Count-1].pts[n];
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
      Point3d[] points=(!s.ring || amp==0) && s.c.TryGetPolyline(out pl) ?
        pl.ToArray() : Samples(s,step,s.ring?amp:0,ribs);
      var pts=new List<Point3d>();
      int n=points.Length-1;
      for(int j=0;j<=n;j++)
      {
        double t=(double)j/n;
        Point3d q=points[j];
        if(s.ring && amp>0)
          q=Texture(q,points[(j+1)%n]-points[(j+n-1)%n],t,s.layer,amp,ribs);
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
// Bead sweep. Interpolate a horizontal side vector across vertical
// turns so the cross-section remains defined on the short layer connectors.
private static Mesh StrokeMesh(List<Point3d> pts,double h,double w,double scale,int arcSteps,
  int profile,int rimEnd,Point3d before,Point3d after)
{
  var m=new Mesh();
  int k=arcSteps>0 || after.IsValid?32:12;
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
  Vector3d side=Vector3d.YAxis;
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
    if(!axis.Unitize())axis=Vector3d.XAxis;
    // On the angle bisector plane, offset d consumes d*(out-in)/2 of
    // each adjacent chord. Even with unequal sampling, retaining 20% of
    // each chord prevents longitudinal reversal of the mesh inside an arc.
    // This is a display envelope only. Toolpath and flow stay unchanged.
    Vector3d bend=Vector3d.Zero;
    double limit=0;
    // Include both ends of the short trimmed incoming chord and both
    // ends of the first horizontal step after leaving the sloping rim.
    bool bendFrame=(rimEnd>=0 && i<=rimEnd+1) || (after.IsValid && i>=n-2);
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
      else if(i>0 && candidate*side<0)candidate=-candidate;
    }
    if(entry)
    {
      candidate=Vector3d.CrossProduct(Vector3d.ZAxis,after-pts[i]);
      if(candidate*side<0)candidate=-candidate;
    }
    if(bendFrame)candidate-=axis*(axis*candidate);
    if(candidate.Unitize())side=candidate;
    Vector3d up=Vector3d.CrossProduct(axis,side);
    up.Unitize();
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
