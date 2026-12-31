// CoilPath 1.0.0 · Jitong-LI · https://github.com/Jitong-LI/CoilPath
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
  double geomArea=ShapeArea(Profile,W,H);
  // AreaMM2 is a measured, steady-state extruded volume per path length.
  // It rescales volume only. The chosen profile still describes the footprint.
  double area=AreaMM2>0?AreaMM2:geomArea;
  Require(Finite(area) && area>0, "截面面积超出范围。");
  double climbLength=0, savedML=0, peakCut=0;
  var flowRows=new List<string>{"layer,segment,x_end_mm,y_end_mm,z_end_mm,ds_mm,s_mid_mm,xy_mid_mm,z_gap_mid_mm,overlap_pct,gain,cut_pct,feed_mm_min,base_ml_min,target_ml_min,target_mm3_per_mm,target_mm3,profile_id,effective_mm2,measured_mm2"};
  List<GeometryBase> solids = new List<GeometryBase>();
  ImageField=(ImageField??"").Trim();
  if(ImageField=="OFF")ImageField="";
  bool custom=Mode==5 || Mode==6, raw=Mode==6;
  if(custom)
  {
    Require(Models!=null && Models.Count>0,"请在 Geometry 中按列表输入曲线。");
    Require(Models.Count<=20000,"一次求解超过 20000 层，请调整层高或分段计算。");
    Require(!Adaptive,"自定义曲线无法重新切片，请关闭自适应。");
    Require(!raw || (!EaseSeam && Ripple==0 && String.IsNullOrWhiteSpace(ImageField)),
      "保留原始路径时，请关闭接缝渐变、纹理振幅和图像。");
    Require(AutoRadius || TurnR==0,"曲线输入缺少实体边界，请设手动半径为零或保留自动设置。");
    foreach(GeometryBase g in Models)
    {
      Require(g is Curve && g.IsValid,"曲线模式只接受有效曲线，不能混用曲面或网格。");
      var curve=((Curve)g).DuplicateCurve();
      Require(curve.Transform(Transform.Scale(Point3d.Origin,scale)), "毫米单位换算失败。");
      solids.Add(curve);
    }
  }
  else if (Mode == 0)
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
    if(Mode>=7 && Mode<=9)
    {
      Require(!Adaptive && !EaseSeam && Ripple==0 && ImageField.Length==0,
        "标定试样需要关闭自适应、接缝缓和、纹理振幅和图像。");
      solids.Add(Calibration(Mode,H));
    }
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
  double n0 = custom?solids.Count:Math.Floor((height + 1e-7) / H);
  Require(n0 >= 1, "模型高度小于一层。请降低层高或检查单位。");
  Require(n0 <= 20000, "一次求解超过 20000 层，请调整层高或分段计算。");
  int count = (int)n0;
  double step = Math.Max(0.25, Math.Min(6.0, W*0.5));
  // Only cache the last geometric input for this script instance.
  int[] sourceOrder=null;
  var cache=custom?CustomSections(solids,H,raw,out sourceOrder):GetSections(solids,H,tol,count,box.Min.Z);
  var layers=cache.layers;
  int opens=cache.open,rings=cache.closed,skipped=cache.skipped;
  Require(opens+rings > 0, "未截到有效路径。请检查曲面的高度和方向。");
  var baseline=cache.baseline;
  var plan=Auto?cache.auto:baseline;
  int prefix=0;
  if(!raw && Spiral && skipped==0 && layers.All(q=>q.Count==1))
    while(prefix<count && plan[prefix].ring)prefix++;
  if(prefix<2 || (prefix<count && (!Auto || plan.Skip(prefix).Any(q=>q.ring))))prefix=0;
  for(int i=1;i<prefix;i++)
    if(plan[i].source!=plan[i-1].source || XY(plan[i-1].B,plan[i].A)>W+tol)prefix=0;
  bool spiral=prefix>0;
  bool levelTurn=spiral && prefix<plan.Count;
  Require(!EaseSeam || (levelTurn && prefix>=5),"接缝渐变需要至少五条闭合截线，随后转入开路。");
  Require(!Adaptive || (Auto && prefix>=8),"自适应需要自动往返、螺旋和至少八条连续闭路。");
  double[] layerZ=null;
  double minPitch=H,maxPitch=H;
  string strategy="";
  if(Adaptive)
  {
    LayerSchedule schedule=AdaptivePlan(cache,prefix);
    plan=schedule.plan;
    layerZ=schedule.z;
    for(int j=1;j<prefix;j++)
    {
      Require(XY(plan[j-1].B,plan[j].A)<=W+tol,"自适应接缝偏移超过线宽，请恢复固定层高。");
      double pitch=layerZ[j]-layerZ[j-1];
      minPitch=Math.Min(minPitch,pitch);
      maxPitch=Math.Max(maxPitch,pitch);
    }
    strategy=schedule.changed?"自适应 "+Fmt(minPitch)+"–"+Fmt(maxPitch)+" mm":"轮廓均匀，保留固定层高";
  }
  if(EaseSeam)
  {
    if(layerZ==null)layerZ=Enumerable.Range(0,count).Select(j=>j*H).ToArray();
    strategy+=(Adaptive?" · ":"")+"三圈接缝渐变";
  }
  Require(Profile!=1 || maxPitch<=W+1e-9,"圆端矩形要求线宽不小于最大局部层高。");
  // One conservative F protects the entire schedule. A measured area is
  // scaled by the ratio of local to nominal theoretical footprint areas.
  double maxArea=maxPitch>H+1e-9 ? area*ShapeArea(Profile,W,maxPitch)/geomArea : area;
  Require(Finite(maxArea) && maxArea>0, "截面面积超出范围。");
  double feedLimit=QMax>0?Math.Min(Feed,Math.Floor(10000000*QMax/maxArea)/10000.0):Feed;
  Require(feedLimit>=0.0001,"流量上限过低，请检查参数。");
  double nominal=area*feedLimit/1000;
  double baseXY = GapLength(baseline);
  double chosenXY = GapLength(plan);
  var relief=new Relief(ImageField,TextureFrom,TextureTo,count,Twist,OpenTexture);
  var parts=raw?RawPaths(plan):new List<Part>();
  if(spiral)parts.AddRange(Routes(plan.Take(prefix).ToList(),true,step,Ripple,Ribs,prefix<count,EaseSeam,relief));
  // At a slotted rim the next contour is planar. Follow the last full
  // section once at constant Z, otherwise the local pitch jumps to 2H
  // on one side of the seam when switching from helix to open paths.
  if(levelTurn)parts.AddRange(Routes(new List<Section>{plan[prefix-1]},false,step,0,Ribs,false));
  if(!raw && prefix<plan.Count)parts.AddRange(Routes(plan.Skip(prefix).ToList(),false,step,Ripple,Ribs,false,false,relief));
  Point3d origin = parts[0].pts[0];
  // A starting radius for geometry only. A manual value must fit every eligible corner.
  double suggestedR=Math.Round(0.275*H,4);
  if(AutoRadius)TurnR=custom?0:suggestedR;
  Require(Finite(TurnR) && TurnR>=0,"请检查折返半径。");
  int fallback=0;
  int roundTurns=(TurnR>0 && Auto)?PrepareArcs(parts,solids,origin,H,TurnR,tol,AutoRadius,ref fallback):0;
  EmbossOpen(parts,relief,Ripple,Ribs,W);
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
  code.Add("; CoilPath 1.0.0 | XYZ MOTION ONLY | no extrusion or homing");
  code.Add("; Set the work origin to the physical first point before use.");
  code.Add("; H="+Precise(H)+" W="+Precise(W)+" slices="+count+" | mm");
  if(custom)code.Add(raw?"; CUSTOM RAW":"; CUSTOM LAYERS");
  if(raw)code.Add("; CLEARANCE MAX_Z");
  if(layerZ!=null)
  {
    code.Add("; STRATEGY ADAPTIVE="+(Adaptive?"1":"0")+" EASE="+(EaseSeam?"1":"0"));
    code.Add("; LAYER_Z "+String.Join(" ",layerZ.Select(v=>Precise(v)).ToArray()));
  }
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
  double highestPrinted=0;
  int strokesCount = 1, joins = 0, vertexCount = 0;
  double laid = 0, idle = 0, largest = 0;
  var sample = new List<string>();
  List<Point3d> incomingSpiral=null;
  string seamNotice="";
  int firstBreak=0, rimLinks=0;
  // Resolve each inter-layer rise once. A null entry means no automatic
  // connection, an empty list means a direct join. A look-ahead lets both
  // independent bead meshes use the same frame at a shared vertex.
  var rises=new List<Point3d>[parts.Count];
  for(int j=1;j<parts.Count;j++)
  {
    Part prior=parts[j-1], current=parts[j];
    if(!prior.single || !current.single || prior.source!=current.source ||
       current.layer!=prior.layer+(prior.kind=="SPIRAL"?2:1))continue;
    Point3d a=Rounded(prior.pts.Last(),origin),b=Rounded(current.pts[0],origin);
    if(Math.Abs(b.Z-a.Z-H)>=0.0002 || a.DistanceTo(b)<=0.00001)continue;
    double dx=XY(a,b);
    var link=current.turn;
    if(!custom && link==null && Auto && current.kind=="OPEN" && prior.kind=="OPEN" && dx>tol)
      link=RimLink(solids[current.source-1] as Brep,prior.pts.Last(),current.pts[0],origin,tol);
    if(link!=null || dx<=W*0.5+1e-6)rises[j]=link??new List<Point3d>();
  }
  for (int i=0; i<parts.Count; i++)
  {
    Part part = parts[i];
    double localH=Adaptive && part.kind=="SPIRAL" ? layerZ[part.layer+1]-layerZ[part.layer] : H;
    var branch = new Grasshopper.Kernel.Data.GH_Path(part.layer);
    bool show = inspect == 0 || inspect == part.layer+1 || (spiral && !levelTurn && inspect==prefix && i==prefix-2);
    List<Point3d> pts = part.pts.Select(p=>Rounded(p,origin)).ToList();
    Point3d first = pts[0], last = pts[pts.Count-1];
    code.Add("; LAYER "+(part.layer+1)+"  "+part.kind+"  PATH "+(i+1));
    string transition = i==0 ? "起点" : "连续";
    double gap = XY(prev,first);
    if (i>0 && (first.DistanceTo(prev)>0.00001 || part.source!=parts[i-1].source || part.layer==parts[i-1].layer))
    {
      if(rises[i]!=null)
      {
        List<Point3d> rim=rises[i].Count==0?null:rises[i];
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
        bool sideways=raw && XY(first,prev)>0.00001;
        double up=Math.Max(first.Z,(sideways?highestPrinted:prev.Z)+H);
        var jump = new List<Point3d>{prev};
        // A down-and-back polyline with only two segments is invalid in
        // Rhino. This can happen between two touching walls as well as
        // between two raw strokes. Preserve both end points and insert a
        // collinear midpoint in the lift before returning to the start.
        if(first.DistanceTo(prev)<0.00001)
        {
          Point3d mid=new Point3d(prev.X,prev.Y,Math.Round((prev.Z+up)*0.5,4));
          Require(prev.Z<mid.Z && mid.Z<up,"层高不足以在相同端点处抬起并重新开始。");
          idle+=mid.Z-prev.Z;
          code.Add(G(mid,Move));
          jump.Add(mid);
        }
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
    if(custom)audit+="  INPUT="+(sourceOrder[part.layer]+1);
    else if(i==0)audit+="  CUT_RUN="+cutRun;
    if(Adaptive)audit+="  PITCH_MM="+Precise(localH);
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
    if(!raw && (part.kind=="SPIRAL" || part.kind=="CLOSED"))
      Require(clean.Any(v=>XY(v,first)>0.0001),"路径小于导出精度。");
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
        // Share the frame at direct vertical joins, rim rises and fitted turns.
        Point3d before=Point3d.Unset, after=Point3d.Unset;
        if(rises[i]!=null && i>0)
        {
          var priorPoints=parts[i-1].pts;
          before=Rounded(priorPoints[priorPoints.Count-2],origin);
        }
        if(i+1<parts.Count && rises[i+1]!=null && part.kind=="OPEN")
          after=rises[i+1].Count==0?Rounded(parts[i+1].pts[0],origin):rises[i+1][0];
        int rimEnd=rises[i]!=null?rises[i].Count+1:-1;
        Mesh ribbon=StrokeMesh(clean,localH,W,scale,part.arcSteps,Profile,rimEnd,before,after,
          i+1<parts.Count && parts[i+1].arcSteps>0,raw);
        if(custom)Require(ribbon.IsValid && ribbon.IsClosed,"线宽预览失败，请核对曲线、急转和截面尺寸。");
        meshes.Add(ribbon,branch);
        visible.Add(ribbon);
      }
      else visible.Add(outputCurve);
    }
    if(raw)highestPrinted=Math.Max(highestPrinted,clean.Max(p=>p.Z));
    prev=last;
  }
  if (chain.Count>=2) strokes.Add(PolylineOf(chain,scale));
  code.Add("; END | strokes="+strokesCount);
  bool canWrite = (strokesCount==1 || AllowGaps) && skipped==0;
  // Disabled jobs expose statistics and toolpaths, but no executable lines.
  if (!canWrite) code.Clear();
  else StampJob(code,flowRows);
  double leftover=custom?0:Math.Max(0,height-count*H);
  string mode=spiral?("螺旋 "+(prefix-1)+" 圈"+(prefix<count?" + 1 圈平接 + 开路往返":"")):(Auto?(opens>0 && rings>0?"开闭混合 · 分层连接":"逐层就近连接"):"固定方向对照");
  string sourceName=new string[]{"我的模型","波浪墙","闭合花器","多轮廓","斜口圆筒","分层曲线","原始折线","标定直线","标定直墙","标定圆筒"}[Mode];
  Report=sourceName+"  /  "+mode+"\n"+(strategy==""?"":strategy+"\n")+
    (custom?"单壁按高度排序 · 无实体边界，仅直接换层":Auto && TurnR>0?"圆弧 "+roundTurns+"  ·  R "+Fmt(TurnR)+" mm"+(fallback>0?"  /  "+fallback+" 处改直接折返":""):
      "直接换层 · 建议半径 "+Fmt(suggestedR)+" mm")+"\n"+count+" 层    开路 "+opens+"    闭路 "+rings+"    空层 "+skipped+
    "\n"+strokesCount+" 笔    接续 "+joins+" 次（沿口 "+rimLinks+"）  空移 "+Fmt(idle)+" mm"+
    "\n路径 "+Fmt(laid)+" mm    顶部余高 "+Fmt(leftover)+" mm"+
    "\n截线间 XY 对照 "+Fmt(baseXY)+" → "+Fmt(chosenXY)+" mm"+
    "\n首点 (0, 0, 0)    层高 "+Fmt(H)+"    线宽 "+Fmt(W)+" mm"+
    "\n"+(skipped!=0?"存在空层，需检查模型后再导出。":strokesCount>1?"第 "+firstBreak+" 层首次断开，最大间距 "+Fmt(largest)+" mm。":"一笔连续。请复核悬空和干涉。")+seamNotice;
  if(raw)Report=sourceName+"  /  "+count+" 笔 · 顶点 "+vertexCount+
    "\n保留顺序与方向 · 不拼接、不螺旋化"+
    "\n按笔号检查 · 层高仅用于截面与空移"+
    "\n路径 "+Fmt(laid)+" mm    空移 "+Fmt(idle)+" mm"+
    "\n首点 (0, 0, 0)    线宽 "+Fmt(W)+" mm"+
    (strokesCount>1?"\n每条折线各一笔，空移须外部停挤。":"")+
    "\n请核对下降、交叉与碰撞风险。";
  Details=(inspect==0?"路径摘录":((raw?"检查笔 ":"检查层 ")+inspect))+"   /   XYZ · mm\n"+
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
    (Adaptive?"\n最大层距流量估算 "+Fmt(maxArea*feedLimit/1000)+" mL/min":"")+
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
// Build appends the internal modules from src/core in filename order.
