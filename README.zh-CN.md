# CoilPath

[图解入门](Start.html)　·　[English](README.md)　·　0.3.1　·　Rhino 8 / Grasshopper　·　[非商业使用许可](LICENSE)

将单壁曲面切成一条或多条喷嘴路径。CoilPath 自动区分开闭截线，闭路可螺旋上升，开路可沿斜口折返。先检查转弯和空移，再导出局部 XYZ 与挤出量估算。

**[下载 v0.3.1](https://github.com/Jitong-LI/CoilPath/releases/download/v0.3.1/CoilPath-v0.3.1.zip)**　解压后先打开 Start.html。已验证 macOS Rhino 8.38，欢迎 Windows 用户反馈。

**只看案例**　解压后双击 [Preview.html](Preview.html)，浏览器离线打开。点「放大折返」，再用左右箭头逐处查看。无需 Rhino、联网或安装组件。

**切自己的模型**　用 Rhino 8 的 Grasshopper 打开 [CoilPath.gh](CoilPath.gh)。使用内置 C# 和原生电池，无需 Clipper2GH。首次编译请稍候。英文版为 [CoilPath.en.gh](CoilPath.en.gh)。

**导出边界**　文件只有运动指令和数据表，没有控制挤出或配置设备。请勿直接发送到打印机。[设备适配与文件交接](docs/Integration.zh-CN.md)

**0.3.1 更新**　预览器会拒绝截断和错配的文件，显示平接圈低间距提示。圆弧内侧的显示已按曲率修正，运动路径保持不变。[算法与限制](docs/Geometry.zh-CN.md)

![默认斜口圆筒的三维预览与局部流量估算](docs/Preview.zh-CN.png)

## 反馈与交流

- [错误反馈](https://github.com/Jitong-LI/CoilPath/issues/new?template=01-bug.yml) · [切片异常](https://github.com/Jitong-LI/CoilPath/issues/new?template=02-slicing.yml) · [功能建议](https://github.com/Jitong-LI/CoilPath/issues/new?template=03-feature.yml)。请提供版本、系统与可复现的最简案例。
- [提问](https://github.com/Jitong-LI/CoilPath/discussions/categories/q-a) · [分享打印作品](https://github.com/Jitong-LI/CoilPath/discussions/categories/show-and-tell) · [讨论想法](https://github.com/Jitong-LI/CoilPath/discussions/categories/ideas) · [使用交流](https://github.com/Jitong-LI/CoilPath/discussions/categories/general) · [版本公告](https://github.com/Jitong-LI/CoilPath/discussions/categories/announcements)。
- 中英文均可。帖子和附件公开可见，请勿上传客户资料和保密模型。私下反馈与商用授权请联系 [jitong@dotmail.com](mailto:jitong@dotmail.com)。

## 第一次打开

1. 在 Rhino 8 中新建毫米文档，启动 Grasshopper，打开中文定义。直接看默认斜口圆筒。若视口中没有结果，使用 Zoom Extents 查看原点附近。
2. 看 09 组。层高 2 mm、线宽 4 mm 时应有 **50 层，30 条闭路，20 条开路，19 处圆弧，一笔，零空移**。首层路径起点是局部零点。预览颜色中，橙色为路径，蓝色为空移，绿色为起点。
3. 在 03 组关闭「自动半径」，手动 R 保持 0。观察圆弧数和轮廓变化。重新打开后，示例半径为 0.55 mm。自动半径取层高的 27.5%，是可调整的几何初值。
4. 在 05 组试调重叠补偿 k。第 10 组会显示斜升段的挤出量变化。默认 0.5 用于演示，设为 0 关闭。预览网格保持名义截面，不模拟流变和受压变形。
5. 把定义另存到可写文件夹。在 07 组点击「导出 XYZ 运动文件」。按 12 组显示的位置打开同级的 CoilPath-output 文件夹。选中同一次导出的 .gcode 和 .flow.csv，一起导入 Preview.html。没有斜升段时只需 .gcode。

## 换成自己的曲面

在 Rhino 中准备沿世界 Z 向上的**单壁**。可选曲面、Brep、挤出体或网格。若要沿真实斜口折返，优先使用带连续裸边的 Brep。工具不封底、不填充，也不按某一打印机的尺寸裁切。

1. 在 01 组右键下方灰色 Geometry 图标，选 **Set one Geometry**，在 Rhino 视口选中曲面。回到画布，将「输入」切至 **我的模型 · Rhino**。检查 09 组首行显示「我的模型」。
2. 在 02 组设层高、线宽和速度。保留 03 组自动往返及螺旋，04 组振幅保持 0 以保留原形。05 组选截面。未知的实测值、流量上限保留 0。
3. 检查 09 组的空层、笔数、空移与顶部余高。06 组可只看一层，0 显示全部。**单层检查不会缩小导出范围。**
4. 空层会阻止导出。分笔默认也会阻止导出。先检查模型与连接，只有确实需要多笔时才开启「允许分笔导出」。一笔连续仍需复核跨空、干涉及折返内收。

![Grasshopper 画布的 15 个原生注释组](docs/Canvas.zh-CN.png)

## 案例与预期结果

下表采用层高 2 mm、线宽 4 mm。预览页每个案例都来自对应的 GH 导出。内置波浪墙与花器由程序生成，另附的两个练习模型采用不同尺寸。

| 想验证什么 | 在哪里操作 | 预期结果 |
| --- | --- | --- |
| 斜口圆弧和挤出量 | 默认案例，或导入 [Inclined.3dm](examples/Inclined.3dm) | 一笔，19 处圆弧，[267 行斜升段记录](examples/InclinedMotion.flow.csv) |
| 闭路螺旋与波纹 | 输入选「闭合花器」，振幅 0.8 mm，每圈 16 波 | 50 条截线，49 圈螺旋 |
| 开路自动反向 | 输入选「波浪墙」，切换自动往返 | 开启为一笔，关闭为 29 次空移 |
| 闭路过渡到开路 | 以「我的模型」导入 [SlotVessel.3dm](examples/SlotVessel.3dm)，振幅 0 | 20 条闭路接 28 条开路，零空移 |
| 断笔保护 | 输入选「多轮廓」，关闭「允许分笔导出」 | 可预览，导出被阻止 |
| 练习外部引用 | 分别导入 [Vase.3dm](examples/Vase.3dm)、[SplitWall.3dm](examples/SplitWall.3dm) | 两者各 48 层，分别为闭路和开路 |

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 仍显示示例 | 检查 01 的下拉菜单和 Geometry 引用。重新打开外部引用定义时也要打开对应的 Rhino 模型。 |
| 预览偏离原曲面 | 路径以首点为零点。要叠回模型，使用 Origin 作为平移向量。 |
| 没有圆弧或 CSV | 网格没有 Brep 裸边。检查同一连通曲面上有无相邻单开弧和单调上升的回折边，确认自动往返与半径已启用。 |
| 操作卡顿 | 在 06 组关闭线宽预览或改为单层。细密纹理和极小层高会增加采样。 |
| 预览页无法打开模型 | 先在 GH 切片。浏览器读取 CoilPath 或旧版 SiltPath 的运动文件，不能直接切 3dm。 |

[几何原理与字段](docs/Geometry.zh-CN.md) · [适配指引](docs/Integration.zh-CN.md) · [构建与验证](docs/Verification.md) · [同类项目](docs/Related-projects.zh-CN.md)

## 来源与商业授权

[CoilPath](https://github.com/Jitong-LI/CoilPath) 由 Jitong-LI 创建。源码可见，非商业用途可按[许可](LICENSE)使用和修改。分发改版须保留原作者、原项目地址与许可，注明基于 CoilPath、修改者、日期及主要改动。[署名示例](NOTICE.md) · [引用文件](CITATION.cff)

商用前请向 [jitong@dotmail.com](mailto:jitong@dotmail.com?subject=CoilPath%20Commercial%20License) 申请书面许可。请在邮件中简述用途、使用规模和是否分发改版。
