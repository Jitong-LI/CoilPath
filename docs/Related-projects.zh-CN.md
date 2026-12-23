# CoilPath 的定位

陶泥切片、开弧折返、螺旋和纹理都有先例。现有公开资料足以说明各项功能已有实现，尚不足以断言哪一家完整覆盖下述工作流。以下是基于各自公开说明与源码的比较，未在各产品中逐一运行同一个模型。

| 工具 | 已有能力与可比点 |
| --- | --- |
| [DDU Clay Printing Slicer](https://github.com/digitaldesignunit/clayprinting-slicer) | Grasshopper 陶泥切片与自定义曲线。其 [#23](https://github.com/digitaldesignunit/clayprinting-slicer/issues/23) 关注外部路径的同步控制。 |
| [TOOLPATHS](https://github.com/KonradJuenger/TOOLPATHS) | Grasshopper 曲面路径、螺旋与纹理生成，适合对照同一曲面上的纹理效果。 |
| [COMPAS Slicer](https://compas.dev/compas_slicer/0.4.0/_modules/compas_slicer/post_processing/zig_zag_open_paths.html) | 已实现开弧的交替方向处理，也有[接缝与平面切片示例](https://compas.dev/compas_slicer/0.6.2/examples/01_planar_slicing_simple.html)。 |
| [Potterware](https://www.potterware.com/) | 面向陶瓷的造型、纹理与打印路径预览。 |
| [SaladSlicer](https://github.com/3DCP-TUe/SaladSlicer) | Grasshopper 切片与机器路径输出。 |
| [ClayShaper](https://github.com/RandoTechNerd/ClayShaper) | 网格输入与陶泥单壁螺旋路径。 |

## 优先拿什么做对照

1. 使用同一件下部闭合、上部开口的单壁器物。先固定接缝，记录第一次断开的位置。再从未来开口反推下部接缝，对比空移数及跨口情况。
2. 使用斜切圆筒。检验折返连接的采样点是否同时位于圆柱面和倾斜平面，记录开口处的路径方向和层间连接方式。
3. 比较无纹理与附加波纹两个导出。把 G-code 的每个 XYZ 坐标与 Grasshopper 的连续折线比对，再由导出文件重建预览，避免只凭渲染判断连续性。

CoilPath 目前的重点是同一曲面从闭环过渡到开弧时的接缝规划、沿真实边界折返和可核对的导出。是否有实用优势还要通过实物对比，特别是过渡圈堆料、斜口换向、收腰悬挑和供料稳定性。项目名称取自陶艺中的泥条盘筑法（coiling）。
