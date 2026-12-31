# 验证与重建 / Verification and rebuild

[中文首页](../README.zh-CN.md) · [English guide](../README.md)

## 已验证范围 / Coverage

| 检查 / Check | 结果与边界 / Result and scope |
| --- | --- |
| Rhino 8.38.26343.13002 · macOS | [中文定义](../tests/results.json) 与 [English definition](../tests/results.en.json) 分别跑同一套 35 个场景和 6 个拒绝输入。Each definition was tested against the same 35 scenarios and 6 invalid inputs. |
| 画布 / Canvas | 15 个原生分组，每个电池恰好在一个组里，每组一个注释或结果面板。Every component belongs to one annotated group. |
| 路径 / Motion | 两种语言产生相同的四份运动示例及斜升段表。Both languages produced byte-identical motion examples and flow tables. |
| 离线校验 / Offline checks | 核对 GH 哈希、示例、文档链接、19 处圆弧及 267 段挤出量。The package test independently recomputes the ramp data. |
| 浏览器 / Browser | Chrome 的离线测试覆盖案例切换、回放、定位折返、导入及错配拒绝。Chrome smoke tests cover switching examples, playback, turn navigation and file validation. |
| 设备转写 / Conversion | H2S 和 A1 各两种 PLA 模板经浏览器和独立 GH 转写测试。Browser and standalone GH conversion were checked for both PLA profiles on both models. |
| 实物 / Physical print | [H2S 斜口花瓶及近照 / H2S vase and close-up](H2S-vase.md) · PLA Basic · 0.4 mm nozzle · 0.20 mm layer · 0.60 mm line |

**验证环境仅限 macOS。** [Rhino 8.38 平台报告](macOS-Rhino8.json)涵盖软件复测与文件摘要。报告中的 `printer_verified` 只反映自动化测试没有驱动打印机。作者另行完成了上述 H2S 实打。Windows Rhino、A1 实机、其他材料、成品尺寸误差及碰撞检测均不在本次验证范围内。

**Software verification covered macOS only.** The [Rhino 8.38 report](macOS-Rhino8.json) records the software checks and file digests. Its `printer_verified` field describes the automated test, which does not operate a printer. The author separately confirmed the H2S print. Windows Rhino, physical A1 prints, other materials, dimensional accuracy and collision checks remain unverified.

## 使用者 / Users

运行工具无需 Python。需要自行核对下载内容时，在解压后的 CoilPath 目录用 Python 3.9 或更新版本执行以下命令。第二条另需 Chrome 或 Chromium。

No Python is needed to use the tool. Optional checks run from the extracted package with Python 3.9 or later. The second also requires Chrome or Chromium.

```sh
python3 tests/check_package.py
python3 tests/viewer_test.py
```

## 开发者 / Developers

重建会覆盖生成文件，包括示例模型和测试结果。请在副本中运行。Rebuilds overwrite generated files and examples. Work in a copy.

1. 用 Rhino 8 的毫米文档启动 Grasshopper。从 Rhino 的 Python 3 脚本环境按文件执行 [tools/build.py](../tools/build.py)，生成双语定义和示例。Open Grasshopper in a millimetre document. Run this file in Rhino 8 Python 3 to build both definitions and sample models.
2. 在同一环境按文件执行 [tests/rhino_test.py](../tests/rhino_test.py)。Run this script in the same environment. It solves both GH files in temporary documents, checks exports and refreshes examples and reports.
3. 在普通终端执行以下命令，刷新离线预览并检查文件。In a normal terminal rebuild the offline viewer and verify it.

```sh
python3 tools/english.py
python3 tools/build_viewer.py
python3 tests/check_package.py
python3 tests/viewer_test.py
```

[核心代码 / Core](../src/CoilPath.cs) · [画布构建 / Canvas](../tools/build.py) · [预览模板 / Viewer](../src/viewer.html)

## 0.3.1 附加检查 / Additional checks

在解压目录运行以下命令。Node 18+ 用于验证导入与 WebGL 顶点。可在命令后追加单壁斜口运动文件路径，配套 CSV 应同名。Run from the extracted folder with Python 3.9+ and Node 18+. Paths to additional sloped-rim exports may follow each command.

```sh
python3 tests/transition.py
node tests/import_test.cjs
node tests/bends.cjs
```

检查覆盖截断、错配和数值损坏、过渡圈间距、弯内及进出弯处的网格方向。These checks cover incomplete inputs, mismatches, corrupted numeric fields, transition spacing and mesh orientation at and around rounded reversals.

## 本地分析 / Local analysis

C# 源码由 src/CoilPath.cs 与 src/core 下按文件名顺序拼接的模块组成，构建时内嵌在单个 GH 电池。改动任何模块后要重建。The builder embeds the solver and all src/core modules into one self-contained script. Rebuild after editing a module. Run the additional checks after rebuilding Preview.html.

```sh
node tests/analysis.cjs
python3 tests/browser_extra.py
```

## 正式版复测 / Release checks

v1.0.0 的运动文件使用版本 1.0.0 和 JOB 校验字段。正式版对原花瓶重新切片和转写后，H2S G-code 和 3MF 均与提供给作者的试打文件逐字节相同。校验涵盖工单内容，不能替代实际成品测量。

The v1.0.0 motion format requires the JOB checksum. Re-exporting the original surface with the release build reproduced both H2S files supplied for the print trial byte for byte. This checks job generation. The photos document the completed print.

### 在另一台电脑上复测 / Cross-platform check

1. 完整解压到可写目录，在 Rhino 8 新建毫米文档并打开 Grasshopper。用 Rhino ScriptEditor 打开并运行 [platform_check.py](../tests/platform_check.py)。它在临时目录测试原包副本，核对两个 GH、四组参考运动、错误输入与导出保护，以及标定和自定义曲线。请勿用关闭断言的 Python 运行。
2. 检查新文件夹 CoilPath-check-平台名-随机码 中的 platform.json、checks.log、双语 results 和实际导出。记录 Rhino 版本、平台与定义摘要。failed 或 incomplete 都表示未通过。报告只代表该台环境。需另行人工打开定义核对电池标签、输入、切换与导出。
3. Windows 测试须在 Windows 上使用相同发布包实跑。实际打印需在适配过的设备上独立验证运动、材料供给、折返、接缝与样件。不得把网页画面或合成示例作为打印证据。

Extract to a writable folder. In Rhino 8, open Grasshopper and a blank millimetre document. Run [platform_check.py](../tests/platform_check.py) in ScriptEditor with Python assertions enabled. It tests temporary copies, including reference motion, error handling, gauges, custom paths and geometry protection. Keep the new CoilPath-check folder with its platform.json, logs and exports. A failed or incomplete run does not pass. Also open the definitions to inspect labels, inputs, switching and export. Windows needs its own run. Actual deposition needs separate records from an adapted machine.

### 离线回归 / Further offline tests

在解压目录运行。浏览器测试使用独立的临时 Chrome 配置。命令行接口使用 Node.js 18 或以上。Rhino 求解无需 Node。Run in the extracted folder. Browser tests use a temporary Chrome profile. Only the analysis CLI and Node tests require Node.js 18 or later.

```sh
python3 tests/check_package.py
python3 tests/viewer_test.py
python3 tests/browser_extra.py
python3 tests/small_screen.py
python3 tests/texture_test.py
python3 tests/material_test.py
python3 tests/start_test.py
node tests/import_test.cjs
node tests/custom.cjs
node tests/inspect.cjs
```

全量历史回归另读取原始存档与私人测试模型，公开示例中不含这些文件。Historical acceptance additionally uses the archived jobs and private model, which are excluded from the general package.

### 路径、材料及转写 / Motion, materials and conversion

```sh
node tests/motion_edges.cjs
node tests/material_edges.cjs
node tests/bambu.cjs
node tests/bambu_package.cjs
python3 tests/bambu_browser.py
```

正式版保留原浏览器测试对圆端矩形和矩形的识别要求。旧测试直接改写 PROFILE，留下错误截面积。该输入现在必须拒绝且保留当前作业。正向测试使用两份真实 GH 导出的头部，与相同花器的原始运动正文组合并逐份核对完整文件 SHA-256。测试同时核对截面类型和有效面积。另测量小数标定端点、越界反算、换层连接、空移、平接提示与运动文件校验。

The previous profile fixture changed only PROFILE and left the wrong area. The release checks rejection of that edit while retaining the current job. The positive cases use two actual GH headers with the identical vase motion body. The test checks both whole-file digests, profile IDs and areas. Additional checks cover decimal calibration limits, out-of-range inputs, joins, travel, level-lap diagnostics and motion integrity.
