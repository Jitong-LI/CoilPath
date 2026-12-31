# CoilPath · 导出后可选拓竹转写

**v1.0.0 正式版 · 仅在 macOS 验证**

[斜口花瓶实打记录](H2S-vase.md) · Bambu Lab H2S，PLA Basic，51 处圆弧折返。

用 Grasshopper 导出路径后，在 [离线预览页](../Preview.html#bambuPanel) 选择 H2S 或 A1、耗材与等比缩放比例，即可生成机型专用 G-code 和已切片的 3MF。通用切片和 XYZ 交接仍可独立使用。包内同时保留[原版点树转写插件的便携版](../addons/Bambu/Bambu-V2.gh)。

**欢迎扩展更多拓竹机型，也欢迎为其他品牌和类型的打印机开发转写插件。** 可以先在 [Discussions](https://github.com/Jitong-LI/CoilPath/discussions) 介绍设备、控制方言和预期流程。提交适配时请写明模板来源和使用许可、喷嘴与材料、坐标和供料单位，并附可复现样例、越界拦截测试及实际验证范围。请移除设备标识、访问凭证和私人模型。

目前支持单笔分层路径和两种 PLA。转写文件需要核对设备参数。Windows Rhino 与 A1 实机仍待验证。[使用方法与适用范围](../addons/Bambu/README.md)

## Optional Bambu Lab export

**v1.0.0 · Software tested on macOS only**

[See the finished vase and its 51 rounded reversals](H2S-vase.md) · Bambu Lab H2S, PLA Basic.

After exporting from Grasshopper, open [Preview](../Preview.html#bambuPanel) to convert a layered single stroke for H2S or A1. Select a PLA preset and scale to generate a machine G-code file or a sliced 3MF. Generic XYZ export stays available independently.

**Contributions for more Bambu Lab models and plug-ins for other printers are welcome.** Start a [discussion](https://github.com/Jitong-LI/CoilPath/discussions) with the target machine, controller and workflow. Include template provenance and permissions, units, operating limits, reproducible tests and the extent of hardware verification. Remove identifiers, credentials and private models. Windows Rhino and physical A1 prints remain unverified. [Adapter guide](../addons/Bambu/README.md)
