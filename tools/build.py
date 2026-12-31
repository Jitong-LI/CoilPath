#! python 3
"""Run inside Rhino 8. Build a self-contained GH definition from native objects and our C#."""
import copy, os, sys, tempfile, uuid, traceback
from pathlib import Path
from xml.etree import ElementTree as ET
import Rhino, Grasshopper as gh, System
from GH_IO.Serialization import GH_Archive

ROOT = Path(__file__).resolve().parent.parent
GUIDS = """
a9a8ebd2-fff5-4c44-a8f5-739736d129ba
57da07bd-ecab-415d-9d86-af36d7073abc
9c53bac0-ba66-40bd-8154-ce9829b9db1a
537b0419-bbc2-4ff4-bf08-afe526367b2c
00027467-0d24-4fa7-b178-8dc0ac5f42ec
ac2bc2cb-70fb-4dd5-9c78-7e1ea97fe278
2e78987b-9dfb-42a2-8b76-3923ac8bd91a
a8b97322-2d53-47cd-905e-b932c3ccd74e
59e0b89a-e487-49f8-bab8-b5bab16be14c
""".split()
TYPES = dict(string='9e93878a-f9c5-4f0a-8a70-584bf09f24bb',geometry='c37956f4-d39c-49c7-af71-1e87f8031b26',
             real='19ff81a2-dc4f-4035-8de9-26224c561321',
             integer='48d01794-d3d8-4aef-990e-127168822244',
             boolean='d60527f5-b5af-4ef6-8970-5f96fe412559')
def new_id(): return str(uuid.uuid4())
def child(o, key): return o.find('chunks/chunk[@name="'+key+'"]')
def item(o, key): return o.find('items/item[@name="'+key+'"]')
def setval(o, key, value, kind='string', index=None):
    a=item(o,key) if index is None else None
    if a is None:
        a=ET.SubElement(o.find('items'),'item',name=key,type_name='gh_'+kind,
                        type_code={'string':'10','guid':'9','int32':'3','bool':'1'}[kind])
    a.text=str(value)
    if index is not None:a.set('index',str(index))
    return a
def gid(o):return item(o,'InstanceGuid').text
def connect(o,source):
    setval(o,'SourceCount',1,'int32')
    setval(o,'Source',gid(source),'guid',0)
def colour(o,key,rgb):item(o,key).find('ARGB').text='255;'+';'.join(map(str,rgb))
def place(o,x,y,w,h):
    a=child(o,'Attributes')
    for tag,values in [('Bounds',(x,y,w,h)),('Pivot',(x+w/2,y+h/2))]:
        sub=item(a,tag)
        if sub is not None:
            for el,v in zip(sub,values):el.text=str(v)
def stock(path):
    samp=ROOT/'tools'/'samples.py'
    env={'__name__':'samples','__file__':str(samp)}
    exec(compile(samp.read_text(encoding='utf-8'),str(samp),'exec'),env)
    env['samples'](ROOT)
    d=gh.Kernel.GH_Document()
    try:
        for i,g in enumerate(GUIDS):
            a=gh.Instances.ComponentServer.EmitObject(System.Guid(g))
            a.CreateAttributes()
            d.AddObject(a,False)
            a.Attributes.Pivot=System.Drawing.PointF(200,100*(i+1))
            a.Attributes.PerformLayout()
        ar=GH_Archive()
        assert ar.AppendObject(d,'Definition') and ar.WriteToFile(str(path),True,False)
    finally:d.Dispose()
    return ET.parse(path)

def generate(english=False):
    def T(zh,en):return en if english else zh
    filename=T("CoilPath.gh","CoilPath.en.gh")
    with tempfile.TemporaryDirectory() as temp:
        path=Path(temp)/'new.ghx'
        tree=stock(path)
        header=tree.find('.//chunk[@name="DefinitionProperties"]')
        setval(header,'Name',filename)
        setval(header,'Description','CoilPath 1.0.0 | Single-wall toolpaths | Jitong-LI | https://github.com/Jitong-LI/CoilPath | Noncommercial, see LICENSE')
        view=child(header,'Projection')
        for k in item(view,'Target'):k.text='40'
        item(view,'Zoom').text='0.82'
        d=tree.find('.//chunk[@name="DefinitionObjects"]')
        rows=d.find('chunks')
        models=list(rows)
        rows[:]=[]
        # Native GH groups retain the legends when a section is moved.
        sand=(232,198,167)
        mint=(166,206,190)
        sky=(173,202,222)
        stone=(204,204,195)
        groups=[]
        def group(title,rgb):
            groups.append((title,rgb,[]))
        def obj(i,name,x,y,w,h):
            row=copy.deepcopy(models[i])
            rows.append(row)
            for g in row.findall('.//item[@name="InstanceGuid"]'):g.text=new_id()
            o=child(row,'Container')
            setval(o,'NickName',name)
            place(o,x,y,w,h)
            groups[-1][2].append(gid(o))
            return o
        def panel(title,body,x,y,w,h,rgb,source=None):
            a=obj(8,title,x,y,w,h)
            setval(a,'UserText',body)
            p=child(a,'PanelProperties')
            colour(p,'Colour',rgb)
            fonts=ET.SubElement(p,'chunks')
            font=ET.SubElement(fonts,'chunk',name='Font')
            ii=ET.SubElement(font,'items')
            ET.SubElement(ii,'item',name='Family',type_name='gh_string',type_code='10').text='Arial'
            ET.SubElement(ii,'item',name='Size',type_name='gh_single',type_code='5').text='11' if source is not None else '10.5'
            for side in ['Bottom','Left','Right','Top']:
                val=item(child(a,'Attributes'),'Margin'+side)
                if val is not None:val.text='5'
            for key in ['DrawIndices','DrawPaths']:setval(p,key,'false')
            if source is not None:
                connect(a,source)
                setval(a,'WireDisplay',2,'int32')
            return a
        def note(text,x,y,w=316,h=59):
            rgb=groups[-1][1]
            labels=[
                T('从这里开始','Start here'), T('毫米文档  /  世界 Z','Millimetres  /  World Z'),
                T('自动或手动','Automatic or manual'), T('保留原形或添加波纹','Original or rippled'),
                T('几何估算 · 未标定','Geometry only · Uncalibrated'), T('显示范围','Display range'),
                T('保存前检查','Before saving'), T('Rhino 视口','Rhino viewport'),
                T('C#   /   原生组件','C#   /   Native script'), T('使用说明与授权','Workflow and license'),
                T('输出端口','Output names')]
            panel(labels[len(groups)-1],text,x,y,w,h,tuple(round(0.48*t+0.52*252) for t in rgb))
        def slider(name,x,y,v,lo,hi,digits=2):
            a=obj(1,name,x,y,316,22)
            for k,z in [('Digits',digits),('Max',hi),('Min',lo),('Value',v)]:
                setval(child(a,'Slider'),k,z)
            return a
        def toggle(name,x,y,initial):
            a=obj(6,name,x,y,0,0)
            setval(a,'ToggleValue',str(initial).lower())
            return a
        def menu(name,x,y,options,selected):
            a=obj(4,name,x,y,248,24)
            c=a.find('chunks')
            model=child(a,'ListItem')
            for old in list(c.findall('chunk[@name="ListItem"]')):c.remove(old)
            setval(a,'ListCount',len(options),'int32')
            for n,label in enumerate(options):
                choice=copy.deepcopy(model)
                choice.set('index',str(n))
                setval(choice,'Name',label)
                setval(choice,'Expression',n)
                setval(choice,'Selected',str(n==selected).lower())
                c.insert(n,choice)
            return a
        def show(name,port,rgb,x,y):
            s=obj(2,'Color',x,y,0,0)
            colour(s,'SwatchColor',rgb)
            a=obj(3,name,x+135,y-13,46,44)
            g,m=a.findall('chunks/chunk[@name="param_input"]')
            connect(g,port)
            setval(g,'WireDisplay',2,'int32')
            connect(m,s)
        group(T('01   选择模型','01   Choose a model'),sand)
        note(T('右键灰色图标设置模型或曲线，再选择输入。\n标定示例 H4 W12 F900，07 取中间 100 mm。\n在 Materials.html 记录数据。',
               'Set Geometry, then select input. Gauge 07\nuses the middle 100 mm. Try H4 W12 F900.\nLog measurements in Materials.html.'),0,0,316,71)
        source=menu(T('输入','Input'),46,84,T(['我的模型 · Rhino','波浪墙','闭合花器','多轮廓 · 断笔检查','斜口圆筒 · 入门','按层曲线 · 单壁','原始折线 · 按顺序','07 标定 · 200 mm 直线','08 标定 · 十层墙','09 标定 · 十层圆筒'],
               ['My model · Rhino','Wave wall','Closed vase','Separate objects','Inclined rim · start','Contours · by height','Raw polylines · in order','07 Gauge · 200 mm line','08 Gauge · 10 layer wall','09 Gauge · 10 layer cylinder']),4)
        model=obj(5,'Geometry',122,120,70,24)
        setval(model,'Hidden','true','bool')
        setval(model,'Optional','true','bool')
        setval(model,'Description',T('引用单壁曲面、Brep、挤出体或网格。选「我的模型」后生效。','Set a surface, Brep, extrusion or mesh. Select My model to use it.'))
        group(T('02   尺寸与速度','02   Dimensions and speed'),sand)
        note(T('世界 Z 为向上方向。按模型范围切片。\n层高和线宽用 mm，速度用 mm/min。','Slice along world Z within the model.\nDimensions in mm, speeds in mm/min.'),0,202,316,66)
        h=slider(T('层高 H','Layer height H'),0,283,2,0.1,20)
        w=slider(T('线宽 W','Line width W'),0,317,4,0.1,50)
        feed=slider(T('路径速度','Path speed'),0,351,900,1,6000,0)
        move=slider(T('空移速度','Travel speed'),0,385,1500,1,9000,0)
        group(T('03   连续路径与折返','03   Paths and turns'),mint)
        note(T('开路往返，闭路螺旋。自动半径为 0.275 H。\n自适应重切闭路，缓和调整开口前三圈。\n直接折返请关闭自动半径并设 R 为零。',
               'Auto R = 0.275 H. For direct turns, turn it off\nand set R to zero. Adaptive H recuts loops.\nEase the last 3 turns before an opening.'),0,466,316,80)
        adaptive=toggle(T('自动往返与接缝','Auto route'),26,562,True)
        spiral=toggle(T('闭路螺旋','Spiral'),190,562,True)
        auto_r=toggle(T('自动半径','Auto R'),26,598,True)
        turn=slider(T('手动 R · mm','Manual R · mm'),0,637,0,0,10)
        adaptiveH=toggle(T('自适应层高','Adaptive H'),26,680,False)
        easeSeam=toggle(T('接缝缓和','Ease seam'),190,680,False)
        group(T('04   纹理  ·  可选','04   Texture  ·  optional'),stone)
        note(T('振幅为 0 保留原形。起止层 0 代表不限。\n图像码从 Texture.html 复制，OFF 使用波纹。','Zero amplitude preserves shape. 0 = all layers.\nPaste code from Texture.html or OFF for waves.'),0,758,316,65)
        ripple=slider(T('振幅 · mm','Amplitude · mm'),0,841,0,0,5)
        ribs=slider(T('每圈波数','Waves per loop'),0,875,16,3,64,0)
        twist=slider(T('每层扭转 °','Twist ° per layer'),0,909,10,-180,180)
        first=slider(T('起始层','From layer'),0,943,0,0,20000,0)
        last=slider(T('终止层','To layer'),0,977,0,0,20000,0)
        openTexture=toggle(T('开路纹理','Open texture'),26,1022,False)
        field=panel(T('图像码','Image code'),'OFF',0,1055,316,58,(238,234,216))
        group(T('05   挤出量试算','05   Estimate extrusion'),mint)
        note(T('选择截面，或填写每毫米实测挤出量。\n实测值和流量上限填 0 时不启用。\n补偿 k 仅用于圆弧后的斜升段，0 为关闭。',
               'Choose a section or enter measured volume.\nSet measurements and cap to 0 to ignore.\nGain k affects ramps only. 0 disables it.'),370,0,316,82)
        profile=menu(T('截面','Profile'),421,99,T(['椭圆','圆端矩形 · W ≥ H','矩形'],['Ellipse','Round ends · W ≥ H','Rectangle']),0)
        measured=slider(T('实测 · mm³/mm','Measured · mm³/mm'),370,138,0,0,500,4)
        qmax=slider(T('流量上限 · mL/min','Cap · mL/min'),370,173,0,0,500)
        gain=slider(T('重叠补偿 k · 试算','Gain k · estimate'),370,208,0.5,0,1)
        group(T('06   视口与逐层检查','06   Inspect in Rhino'),sky)
        note(T('检查层 0 显示全部，不影响导出。\nZoom Extents 在原点附近查看预览。\n橙色为路径，蓝色为空移，绿色为起点。','Layer 0 shows all. Exports include every layer.\nZoom Extents to see the path near the origin.\nOrange path, blue travel, green starts.'),370,289,316,82)
        bead=toggle(T('预览线宽','Show bead width'),398,386,True)
        layer=slider(T('检查层 · 双击填层号，0 全部','Layer · double-click / 0 all'),370,428,0,0,20000,0)
        group(T('07   导出路径','07   Export toolpaths'),sand)
        note(T('先保存 GH，检查右侧笔数与空层。\n导出局部 XYZ 运动及斜升段挤出量表。\n文件不控制挤出，不能直接上机。','Save this GH file. Check strokes and gaps.\nExport local XYZ and a CSV for ramps.\nNo extrusion control. Do not run on a printer.'),370,516,316,82)
        allow=toggle(T('允许分笔导出','Allow multiple strokes'),396,616,False)
        button=obj(7,T('导出 XYZ 运动文件','Export XYZ motion'),396,655,0,0)
        group(T('图例   预览颜色','Key   Preview colours'),sky)
        note(T('自上而下为路径、空移、起点。','Top to bottom, path, travel, starts.'),370,737,316,54)
        inputs=[('Mode','integer',source),('Models','geometry',model),('H','real',h),('W','real',w),
                ('Feed','real',feed),('Move','real',move),('Auto','boolean',adaptive),
                ('Spiral','boolean',spiral),('AutoRadius','boolean',auto_r),('TurnR','real',turn),
                ('Ripple','real',ripple),('Ribs','integer',ribs),('Profile','integer',profile),
                ('AreaMM2','real',measured),('QMax','real',qmax),('Gain','real',gain),
                ('Bead','boolean',bead),('Layer','integer',layer),('AllowGaps','boolean',allow),('Export','boolean',button),
                ('Adaptive','boolean',adaptiveH),('EaseSeam','boolean',easeSeam),
                ('Twist','real',twist),('TextureFrom','integer',first),('TextureTo','integer',last),
                ('OpenTexture','boolean',openTexture),('ImageField','string',field)]
        names=['Report','Details','File','Display','Motion','Starts','Paths','Travel','Beads','Origin','Code','Audit','Sections','Stroke','FlowInfo','FlowPlan']
        group(T('08   轨迹计算','08   Compute paths'),mint)
        note(T('由截线生成路径，结果见右侧。','Sections in, toolpaths out.'),740,207,238,56)
        a=obj(0,'CoilPath',784,282,162,20*max(len(names),len(inputs))+4)
        setval(a,'Description','Surface sections · endpoint and seam planning · local XYZ')
        setval(a,'OutParameter','false')
        setval(a,'Hidden','true','bool')
        code=(ROOT/'src'/'CoilPath.cs').read_text(encoding='utf-8')
        for module in sorted((ROOT/'src'/'core').glob('*.cs')):
            code+='\n'+module.read_text(encoding='utf-8')
        if english:
            lang=ROOT/'tools'/'english.py'
            ns={'__name__':'english','__file__':str(lang)}
            exec(compile(lang.read_text(encoding='utf-8'),str(lang),'exec'),ns)
            code=ns['translate'](code)
        run,helpers=code.split('// --- helpers ---')
        setval(a,'ScriptSource',run)
        setval(a,'AdditionalSource',helpers)
        setval(a,'UsingSource','using System.Text;\nusing System.IO;\nusing System.Globalization;\nusing System.Linq;')
        p=child(a,'ParameterData')
        ti=child(p,'InputParam')
        to=p.find('chunks/chunk[@name="OutputParam"][@index="1"]')
        p.find('chunks')[:]=[]
        p.find('items')[:]=[]
        output={}
        for tag,items,tpl,ident in [('Input',inputs,ti,'84fa917c-1ed8-4db3-8be1-7bdc4a6495a2'),
                                   ('Output',[(n,None,None) for n in names],to,'8ec86459-bf01-4409-baee-174d0d2b13d0')]:
            setval(p,tag+'Count',len(items),'int32')
            for i,(name,hint,src) in enumerate(items):
                setval(p,tag+'Id',ident,'guid',i)
                c=copy.deepcopy(tpl)
                c.set('index',str(i))
                setval(c,'InstanceGuid',new_id())
                for k in ['Name','NickName','Description']:setval(c,k,name)
                place(c,786 if src is not None else 882,284+20*i,62,20)
                if src is not None:
                    connect(c,src)
                    setval(c,'WireDisplay',2,'int32')
                    setval(c,'TypeHintID',TYPES[hint],'guid')
                    if name=='Models':
                        setval(c,'Optional','true','bool')
                        setval(c,'ScriptParamAccess',1,'int32')
                        setval(c,'Access',1,'int32')
                        setval(c,'Mapping',1,'int32')
                else:output[name]=c
                p.find('chunks').append(c)
        # Each colour swatch and its native Custom Preview belong to one legend.
        groups[-2],groups[-1]=groups[-1],groups[-2]
        show('Path',output['Display'],(193,109,75),420,818)
        show('Move',output['Motion'],(35,128,191),420,871)
        show('Start',output['Starts'],(37,145,100),420,924)
        group(T('COILPATH   /   1.0.0','COILPATH   /   1.0.0'),sand)
        note(T('单壁挤出路径  ·  Jitong-LI\n01 选模型   02–06 调整   07 导出\n\n仅限非商业使用，商用需书面许可。\nhttps://github.com/Jitong-LI/CoilPath\njitong@dotmail.com',
               'Single-wall paths  ·  Jitong-LI\n01 Select   02–06 Adjust   07 Export\n\nNoncommercial. See LICENSE.\nhttps://github.com/Jitong-LI/CoilPath\njitong@dotmail.com'),740,0,238,144)
        group(T('接口   下游数据','Ports   Downstream data'),stone)
        note(T('Sections   原始截线\nStroke   整笔轨迹\nPaths   分段轨迹\nTravel   空移\nBeads   条带网格\nOrigin   原模型首点\nCode   运动文件\nFlowPlan   斜升段 CSV\nAudit   换层记录',
               'Sections   Source slices\nStroke   Continuous strokes\nPaths   Path segments\nTravel   Non-print moves\nBeads   Bead meshes\nOrigin   Model start point\nCode   Motion file\nFlowPlan   Ramp CSV\nAudit   Transition log'),740,880,238,202)
        def report(title,port,y,h,rgb):
            group(title,rgb)
            panel({'Report':T('连续性与换层','Continuity and turns'),'FlowInfo':T('每毫米挤出量与体积流量','Volume per mm and flow'),
                   'Details':T('层号 · 走法 · 端点','Layer, move and endpoints'),'File':T('文件位置','File location')}[port],'',1032,y,376,h,tuple(round(0.35*t+0.65*252) for t in rgb),output[port])
        report(T('09   路径摘要  ·  先核对笔数与空层','09   Summary  ·  Check strokes and gaps'),'Report',0,258,mint)
        report(T('10   斜升段挤出量  ·  仅供试算','10   Ramp flow  ·  Estimate only'),'FlowInfo',305,151,mint)
        report(T('11   路径摘录  ·  局部坐标 mm','11   Path excerpt  ·  Local mm'),'Details',518,194,sky)
        report(T('12   导出状态  ·  仅运动文件和数据表','12   Export status  ·  Motion and data only'),'File',774,170,sand)
        for i,(title,rgb,ids) in enumerate(groups):
            row=ET.fromstring('<chunk name="Object"><items/><chunks><chunk name="Container"><items><item name="Colour" type_name="gh_drawing_color" type_code="36"><ARGB/></item></items><chunks><chunk name="Attributes"/></chunks></chunk></chunks></chunk>')
            setval(row,'GUID','c552a431-af5b-46a9-a8a4-0fcbc27ef596','guid')
            setval(row,'Name','Group')
            o=child(row,'Container')
            setval(o,'InstanceGuid',new_id(),'guid')
            setval(o,'Name','Group')
            setval(o,'NickName',title)
            setval(o,'Description',title)
            setval(o,'Border',1,'int32')
            item(o,'Colour').find('ARGB').text='107;'+';'.join(map(str,rgb))
            for j,key in enumerate(ids):setval(o,'ID',key,'guid',j)
            setval(o,'ID_Count',len(ids),'int32')
            rows.insert(i,row)
        for i,row in enumerate(rows):row.set('index',str(i))
        setval(d,'ObjectCount',len(rows))
        for n in tree.iter():
            if n.tag in ['items','chunks']:n.set('count',str(len(n)))
        tree.write(path,encoding='utf-8',xml_declaration=True)
        ar=GH_Archive()
        assert ar.ReadFromFile(str(path))
        assert ar.WriteToFile(str(ROOT/filename),True,False)

if __name__=='__main__':
    generate()
    generate(True)
