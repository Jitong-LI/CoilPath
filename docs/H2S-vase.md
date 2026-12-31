# 斜口花瓶 · A sloped rim in one stroke

[中文首页](../README.zh-CN.md) · [English guide](../README.md) · [转写工具 / Adapter](../addons/Bambu/README.md)

**实机打印完成 · Bambu Lab H2S · PLA Basic**

CoilPath 作者于 2026 年 12 月 31 日确认打印成功，提供了机内完工照和瓶口近照。

The author confirmed the completed print on 31 December 2026 and supplied both photographs.

[![白色斜口花瓶留在 H2S 纹理 PEI 板上 / Finished vase on the textured H2S build plate](prints/h2s-vase.png)](prints/h2s-vase.png)

## 从闭环到开口

瓶身的截线能首尾相接。喷嘴绕瓶身螺旋上升，最后沿瓶颈平走一圈。切片平面开始穿过斜口后，每层只剩一段开弧。喷嘴到达边缘时，沿曲面边界画一段圆弧，斜升到上一层，再反向走回去。

原曲面共切出 **274 层**。前 222 层闭合，对应 221 圈螺旋和 1 圈平接。后 52 层开路，由 51 处圆弧折返连接。转写器在最下方补了一圈贴床线，底面仍开放。模型路径从头到尾连续挤出，没有跨口空移。

## From closed loops to open arcs

A spiral carries the nozzle up the body. One level lap completes the neck. As the slicing plane meets the sloped opening, each contour becomes an arc with two ends. At the edge, the nozzle turns, climbs along the rim and returns across the next contour in the opposite direction.

The surface yielded **274 slices**. The 222 closed sections became 221 spiral laps and one level lap. The remaining 52 open contours are joined by 51 rounded turns. The adapter adds one flat contact ring at the start. The bottom stays open. The model path has no travel moves across the opening.

<a href="prints/h2s-rim.jpg"><img src="prints/h2s-rim.jpg" width="510" alt="斜口近景，右侧可见逐层折返的小回弯 / Layer lines turning back along the right edge of the rim"></a>

沿右侧瓶壁向上看，可以看到每条层纹在斜边处折回。照片可点击查看原图。

Follow the lines up the right wall to see where each pass turns back. Select the photograph for the full view.

## 工单参数 / Job settings

| 参数 / Setting | 本次工单 / Value |
| --- | --- |
| 机型与耗材 / Machine and material | Bambu Lab H2S · PLA Basic · 1.75 mm |
| 喷嘴与打印板 / Nozzle and plate | 0.4 mm Standard · Textured PEI |
| 等比缩放 / Uniform scale | 5% (1∶20) |
| 层高 / Layer height | 4.00 → 0.20 mm |
| 线宽 / Line width | 12.00 → 0.60 mm |
| 打印速度 / Commanded speed | 15 mm/s |
| 喷嘴与热床 / Print temperature and bed | 220 °C / 55 °C |
| 路径中心线 XY 跨度 / XY centerline span | 39.01 × 38.95 mm |
| 首层与最高 Z / First and highest Z | 0.20 → 54.80 mm |
| 工单中模型的挤出移动 / Model extrusion moves | 98,088 |
| Studio 估算 / Studio estimate | 27 min 31 s · 2.76 g |

这些数值来自工单和软件预览。没有测量成品公差、实际耗时或耗材质量。转写时使用圆端矩形截面，保留配对 CSV 的斜升补偿，按可用层距调整螺旋起步和平接处的挤出量。v1.0.0 在同一曲面上重新导出的 H2S G-code 与 3MF 均和此前提供的试打工单逐字节相同。

These figures come from the job and software preview. Dimensional accuracy, elapsed time and filament mass were not measured. The adapter uses a rounded rectangular bead, applies the paired ramp corrections and adjusts extrusion at the spiral start and level transition. Repeating this job in v1.0.0 produced byte-identical H2S G-code and 3MF files to those supplied for the trial.

## 在示例中查看折返 / Explore a turn

完整解压后打开 [Preview.html](../Preview.html)，在内置斜口圆筒上选择「放大折返」。用左右箭头查看相邻回弯。内置练习模型与照片中的花瓶不同。原花瓶及机型工单不随包分发。软件仅在 macOS 的 Rhino 8 环境验证，Windows 尚未验证。实机结论限于这次 H2S 打印。

Extract the package and open [Preview.html](../Preview.html). Select English, zoom into a turn on the built-in inclined cylinder and move between turns with the arrow keys. The example is a separate practice model. The original vase and machine job are excluded from the download. Software validation covered Rhino 8 on macOS only. Windows remains unverified. The physical result applies to this H2S print.
