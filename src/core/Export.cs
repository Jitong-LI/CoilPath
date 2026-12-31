// CRC-32/ISO-HDLC over the ASCII motion body, including JOB without
// its CRC suffix, each line terminated by LF. Detect accidental edits.
// The product/version banner is not part of the numeric body.
private static uint MotionCRC(List<string> motion)
{
  uint[] table=new uint[256];
  for(uint i=0;i<256;i++)
  {
    uint v=i;
    for(int bit=0;bit<8;bit++)v=(v>>1)^((v&1)==1?0xEDB88320u:0u);
    table[i]=v;
  }
  uint acc=0xFFFFFFFFu;
  for(int n=1;n<motion.Count;n++)
  {
    foreach(char c in motion[n])
    {
      Require(c<128,"出现无效路径点。");
      acc=(acc>>8)^table[(acc^c)&255];
    }
    acc=(acc>>8)^table[(acc^10)&255];
  }
  return ~acc;
}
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
  int stamp=motion.IndexOf("G21")-1;
  uint crc=MotionCRC(motion);
  motion[stamp]+=" CRC32="+crc.ToString("X8",CultureInfo.InvariantCulture);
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
