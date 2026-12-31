# 只读检查接口 · 1.0.0

[English](API.en.md) · [机读字段定义](inspect-v1.schema.json) · [固定输出样本](../tests/inspect-v1.snapshot.json)

用此命令把经过校验的轨迹交给分析程序或自行开发的适配器。它从本地普通文件读取 CoilPath 运动导出及可选的斜升流量表，将结果写到标准输出。工具不连接设备，不发送回零、挤出或运动指令，也不包含打印机配置。

## 快速使用

安装 Node.js 18 或更高版本后，在解压后的项目根目录执行下列任一命令。无需安装 npm 包或联网。

```sh
node tools/inspect.cjs examples/InclinedMotion.gcode.txt --flow examples/InclinedMotion.flow.csv > inspection.json
node tools/inspect.cjs --ndjson examples/VaseMotion.gcode.txt > vase.ndjson
```

请使用新的输出文件名。终端重定向会在 Node 启动前清空目标文件。保留原运动文件和 CSV。命令只读取明确指定的输入，不会自动猜测同目录中的配对文件。

斜口例子共 5,902 条运动记录，含首点定位和 267 条需要补偿的斜升段。配表时预计挤出约 63.289 mL。只读运动文件时约为 63.312 mL，受影响的段标为 `ramp_nominal`。如果适配器只接受补偿完整的结果，请在 `totals.missing_ramp_table` 为真时停止处理。

命令和预览器使用同一套解析、校验与分析代码。请保留同一可信发布包中的 [viewer.html](../src/viewer.html)、[analysis.js](../src/analysis.js) 和 [命令行工具](../tools/inspect.cjs) 的原目录关系。运动文件和 CSV 仅作为数据读取。每个文件应为 UTF-8，最大 80,000,000 字节。首个运动点是局部坐标原点。输入须符合 CoilPath 的 XYZ 运动协议。

## 读取结果

默认返回一份 UTF-8 JSON 对象，结尾有换行。[字段定义](inspect-v1.schema.json) 列出必需字段、类型、单位和枚举值。软件发布版本和接口版本分别管理。

| 字段 | 含义 |
| --- | --- |
| `schema_version` | 输出接口版本。 |
| `source` | 运动文件头中的导出程序和版本，以及输入文件名。省略本地目录。 |
| `units` | 长度为 mm，面积为 mm²，体积为 mm³，时间为秒，进给为 mm/min，流率为 mL/min，单位长度体积为 mm³/mm，角度为度，重叠为百分比。 |
| `job` | 文本作业编号或 null、配对状态、输入方式、分组、计数、策略、可选的分层高度表、原模型首点及截面参数。保留编号的全部 32 位和前导零。 |
| `bounds` | 所有运动端点的局部 XYZ 最小值和最大值，单位 mm。含空移，不含线宽包络或设备安全距离。 |
| `totals` | 挤出和空移距离、按指令估算的时间、目标体积、未补偿体积及缺表标记。体积除以 1,000 得到 mL。 |
| `seam_checks` | 导出器报告的平接圈总长，以及高差不足半层且横向偏移小于线宽的区段长度。空数组表示未提供该记录。 |
| `risks` | 下表中的复核提示，无法据此判定可打印性。 |
| `groups` | 实际路径层或按输入顺序排列的笔。记录首末运动编号，含两端、局部层高和各项合计。 |
| `movements` | 按原顺序逐条对应 G1。`end_xyz_mm` 是局部终点，前一条的终点即本段起点。 |

### 作业编号和配对

`job.pairing` 为 `not_required` 表示无斜升段，`missing` 表示应配表但只读了运动文件，`matched_id` 表示编号及数值对应关系通过校验，`legacy_geometry` 表示无编号的旧版作业已做数值和几何校验。显式提供的 CSV 若不匹配，整次读取失败。编号只用于配对，无法验证作者身份或防止故意篡改。

`job.origin_xyz_mm` 是原模型首点，单位 mm。局部坐标加上该向量可还原原模型坐标。旧文件缺少首点时返回 null。请另行设置设备工件坐标。JSON 会将带符号的零都写成 0。

### 分组和运动

`index` 从 0 开始，首条为定位。`group`、`stroke` 和分组 `number` 从 1 开始。空移计入目标分组和目标笔。空移、定位体积均为零。首点之前的定位时间未知，按零秒计入。

当 `group_type=layer` 时，按路径标记分组。50 条截线的纯螺旋只有 49 圈，混合作业还可包含水平平接圈和开口层。`custom=LAYERS` 表示自定义的水平分层截线。`custom=RAW` 按输入笔序分组，保留任意 Z 变化。此时切片数、局部层高和层间指标均为 null。`raw_clearance=max_z` 表示横移考虑了已走过的路径峰值，`legacy` 为旧式抬升协议。两种方式均不能验证设备碰撞。

`job.section.profile_id` 的 0、1、2 分别对应椭圆、圆端矩形和矩形。截面高度是名义尺寸。有分层计划时，`section_z_mm` 给出相对首层的各截线中心高度。螺旋按每圈实际升高量计算，实测面积按局部与名义截面面积之比缩放，其他段保持名义高度。未提供实测面积或未启用流量上限时，对应字段为 null。

`volume_mm3` 为该段目标体积，`nominal_mm3` 为未补偿估算值。`target_mm3_per_mm` 和 `target_ml_min` 为单位长度目标体积和每分钟目标流量。CSV 中的零目标保留为零，不应再次补偿。`volume_source` 可为 `none` 无挤出、`profile` 几何截面、`measured` 实测截面、`ramp_csv` 配套表、`ramp_nominal` 缺表名义值，或 `legacy_table` 旧表提供面积且运动头缺少标定参数。

`end_s` 按指令进给累计用时，未计加减速、停顿或设备响应。层间指标依据运动段中点在前一路径层上最近的 XY 投影，包含高差、横向偏移、相对竖直的悬挑角、估算截面重叠和两次到达的时间差。方向变化来自相邻运动方向。null 表示不可用，零是有效数值。

## 复核提示

| 标记 | 含义 |
| --- | --- |
| `xyz_only` | 设备控制和工件坐标需另行设置。 |
| `geometric_estimates` | 形态和时间估算需实物验证。 |
| `no_job_id` | 旧文件缺少配对编号。 |
| `missing_ramp_table` | 对应斜升段采用名义体积。 |
| `travel_requires_material_control` | 空移前后的停料和恢复需另行实现。 |
| `no_layer_reference` | 原始各笔没有层间对应关系。 |
| `legacy_raw_clearance` | 旧式空移可能穿过先前路径，请重新生成并复查。 |
| `tight_level_lap` | 请复核平接圈的低间距区段。 |
| `scaled_section_estimate` | 自适应层高使用缩放后的截面积估算。 |

## 流式读取、失败和兼容

加上 `--ndjson` 后，每行是独立的 JSON 对象。`header` 行含分组和运动数组以外的所有顶层字段，之后依次为全部 `group` 行、全部 `movement` 行和一条带 `group_count`、`movement_count` 的 `end` 行。各行以 `type` 标识类型。去掉 `type` 并组合记录即可还原默认对象。读取方应检查退出码为 0、末行完整、记录数一致和编号连续。工具在输出前完成校验与分析，逐行写出可减少序列化占用，内存中仍保留分析结果。

输入无效时标准输出为空，标准错误流返回含 `error` 和 `message` 的 JSON。退出码 2 为命令参数错误，3 为文件、协议、配对或数字错误，1 为安装、运行或输出故障。请丢弃不完整的输出。

字段快照固定 1.0.0 生产端输出。消费端应拒绝未知主版本，允许兼容次版本增加字段，遇到未知枚举值时提示复核。变更语义、必需字段名或单位需升主版本，补丁版本保持字段约定。命令拒绝未知导出器版本。旧版 0.3 beta 的运动头记为 0.3。执行 `node tests/inspect.cjs` 检查内置案例、固定样本、失败情形和流式等价性。维护者保有全部历史归档时可执行 `node tests/inspect.cjs --history ARCHIVES`。

设备适配边界见[接入指引](Integration.zh-CN.md)。

### 运动文件校验

v1.0.0 正式版及 RC 2 要求运动文件的 JOB 行末带有 `CRC32=XXXXXXXX`。对第 2 行至 END 行按原顺序计算 CRC-32/ISO-HDLC，去掉 JOB 行末的空格与校验字段本身，每行以单个 LF 结尾，正文使用 ASCII。CRLF 文件按 LF 规范化。校验失败时导入中止。此字段只用于检测意外编辑，不能证明来源，也不代替 CSV 配对与独立的轨迹检查。较早的文件没有这项保护。适配器读取 JOB 时应按键取值，不要假定字段个数。
