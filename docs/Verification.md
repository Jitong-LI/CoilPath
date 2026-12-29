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

仅验证软件路径和文件。未验证 Windows、其他 Rhino 版本、实体打印、喷嘴碰撞或材料标定。Windows, other Rhino builds, machine integration, collisions and physical results remain unverified.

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
