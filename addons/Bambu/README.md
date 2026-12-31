# CoilPath · 拓竹转写 / Bambu Lab conversion

[打开转写面板 / Open converter](../../Preview.html#bambuPanel) · [公告 / Announcement](../../docs/Bambu-announcement.md) · [许可 / License](../../LICENSE)

## 用 CoilPath 导出

1. 在 Grasshopper 的 07 组导出。打开 [Preview.html](../../Preview.html)，选择刚导出的运动文件。有斜升段时，同时选择同次导出的 `.flow.csv`。确认文件名、方向、首层和折返。
2. 展开「导出后 · 拓竹转写」，选择机型、材料和缩放百分比。「按预设适配」同时考虑层高与线宽，保留原始比例。若只要原尺寸，请用 100%。原路径及速度不变。
3. 点击「检查并转写」。检查结果中的机型、温度、轮廓尺寸、最高 Z 及走圈数。在 Bambu Studio 打开下载的 **.gcode.3mf** 进入预览。它是已切片工单，没有可重新切片的实体。另一个下载按钮提供相同指令的纯文本 **.gcode**。
4. 对照实机的喷嘴、板材、耗材槽和固件，检查警告以及起停、清洗、定位和末端动作。首次试打请在场观察。若工况不符、警告无法解释或路径有干涉，停止使用该工单。

**请区分同名扩展名。** GH 原始 `.gcode` 只有局部 XYZ 运动。面板另存的机型文件包含温控、归零、相对 E 和结束动作。转写器离线运行，不连接设备。不要把下载的机型文件再次作为运动输入。

| 选项 | H2S | A1 |
|---|---|---|
| 喷嘴与平台 | 0.4 mm 标准流量，纹理 PEI | 0.4 mm 标准流量，纹理 PEI |
| 材料 | Bambu PLA Basic 或 PLA Lite | Bambu PLA Basic 或 PLA Lite |
| 打印喷嘴 / 热床 | 220 / 55 °C | 220 / 65 °C |
| 模型最高 Z | 327.5 mm | 254 mm |
| 体积流量上限，Basic / Lite | 25 / 20 mm³/s | 21 / 16 mm³/s |

温度来自 V2 模板，清洗和准备阶段有独立温度指令。H2S Basic 及两种 A1 模板含热床温度警告 `1000C001`。请核对对应耗材与板材建议值。首版按单喷嘴、单耗材、1.75 mm 丝径和 0.98 流量比转写。材料映射请在本机复核。软件仅在 macOS 验证。[H2S + PLA Basic 斜口花瓶](../../docs/H2S-vase.md)已实打成功。Windows 和 A1 实机尚未验证。

## 方法与限制

- 支持有作业编号、分层且单笔的路径。拒绝分笔、原始折线、缺少配对斜升表或使用其他材料实测截面的工单。显示用增益滑块不改变导出结果。修改补偿应在 GH 中重新导出。
- 此附加功能采用 0.08–0.28 mm 层高和 0.35–0.60 mm 线宽范围。所有局部层高都要合格。按路径包围盒居中，边缘预留半线宽加 5 mm。还需自行检查平台附件和喷头干涉。通用切片仍按实际曲面范围工作。
- 例如原始 H=4 mm、W=12 mm，缩至 5% 得到 H=0.20 mm、W=0.60 mm。0.60 mm 是旧作业的自定义线宽。缩放同时作用于 XYZ、层高、线宽和圆弧半径。细节可能低于实际成形能力。
- 螺旋起步会从前两圈估算底轮廓并补一圈平面贴床线，首个 Z 为层高。附加圈会增加一次走圈，底部仍是开口。螺旋末端平接圈与前圈可共用同一标称高度。Studio 的层滑块可能将连续抬升的每个不同 Z 单独计数。
- FDM 截面面积为 A = H(W − H) + πH²/4。每段相对丝长为 E = 路长 × A × 补偿比例 × 0.98 / [π(1.75/2)²]。斜升段沿用配对 CSV 的体积比。螺旋起步、渐变区与平接按同相位可用层距衰减，最大保留原量。短弧和斜升段分开合并并累计体积。首圈关闭部件冷却，后续使用模板机型的部件风扇上限。
- 计算值不包含真实挤出动态、热积累或完整的碰撞仿真。小底圈、短层、极小转弯和长悬挑应先用小样实测。面板路径用时只计模型运动。机器准备和清洗会另耗时间及材料。

## 原插件

[独立 Bambu V2 Grasshopper 定义](Bambu-V2.gh) 保留原有点树转写流程，适用于单独使用的 Rhino 8 Mac 用户。默认演示圆筒。右击 Brep 重新指定模型，检查分支和连接上限，选择 Printer 与 Material，再按 Export。Printer 0 为 H2S，1 为 A1。Material 0 为 PLA Basic，1 为 PLA Lite。Folder 留空使用当前用户的文档目录。保留旧算法的固定截面与供料逻辑。处理 CoilPath 的连续螺旋及斜口补偿请用上面的面板。

本地移植由 Jitong-LI 完成。旧版中原用户目录、原文件引用和模板示例信息已移除，工艺名称与 0.20 mm 模板对齐。机型和品牌名用于说明适配对象。[模板来源及第三方声明](../../NOTICE.md)

## English quick start

Export a layered single stroke from group 07 and open [Preview](../../Preview.html). Select English and import the motion file together with the matching ramp CSV, when present. Open **After export · Convert for Bambu Lab**. Choose H2S or A1, Bambu PLA Basic or Lite, and a percentage. **Fit to preset** checks layer height and width together. **Check and convert** generates both downloads locally. Recheck the scale and actual hardware. The source GH motion contains no machine control.

Open the sliced **.gcode.3mf** in Bambu Studio for preview. Its plain **.gcode** download carries identical instructions. No reslicing is needed. The add-on assumes a standard 0.4 mm nozzle, 1.75 mm filament, Textured PEI and flow ratio 0.98. Printing temperatures are 220 °C with a 55 °C bed for H2S or 65 °C for A1. H2S Basic and both A1 templates retain bed temperature warning 1000C001. Confirm the material limits, filament mapping, bed, startup and finish before any print. Stop if a warning remains unresolved. Software was tested on macOS only. See the [completed H2S print](../../docs/H2S-vase.md). Windows and physical A1 prints remain unverified.

Layer heights must be within 0.08–0.28 mm and widths 0.35–0.60 mm. A uniform scale changes geometry and bead dimensions together. Spirals get a flat adhesion ring with an open bottom. Extra passes can share the same nominal Z. The adapter uses a rounded rectangular section and the ramp table’s reduction ratio. It reduces extrusion through tight spiral transitions. Preview slider changes do not affect the file. Check adhesion, very short layers and potential collisions physically.

The separate [V2 definition](Bambu-V2.gh) retains the original point-tree workflow and a cylinder example. It uses the current Documents folder by default. Use the Preview panel for CoilPath flow data. See the [adapter notes](../../docs/Integration.en.md) for other printers.
