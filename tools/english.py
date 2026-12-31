"""Build the English GH script by replacing complete C# UI literals only."""

_SAVED = "Last export"
_LABELS = {
    "标定直线":"Gauge line", "标定直墙":"Gauge wall", "标定圆筒":"Gauge cylinder",
    "标定试样需要关闭自适应、接缝缓和、纹理振幅和图像。": "For gauges, disable adaptive height, seam easing, amplitude and image.",
    "纹理使路径折叠或反向，请减小振幅或调整图像。": "Texture folds or reverses a segment. Reduce amplitude or change the image.",
    "以下连通体没有截线，已停止导出。请调整层高或分开切片。编号 ": "Unsliced components. Export blocked. Change height or slice separately. IDs ",
    "纹理层号或扭转无效。": "Invalid texture interval or twist.",
    "图像码损坏，请从 Texture.html 重新复制整行或填 OFF。": "Damaged image code. Paste the full line from Texture.html or enter OFF.",
    "请在 Geometry 中按列表输入曲线。": "Supply a list of curves in Geometry.",
    "自定义曲线无法重新切片，请关闭自适应。": "Turn off Adaptive. Curve inputs cannot be re-sliced.",
    "保留原始路径时，请关闭接缝渐变、纹理振幅和图像。": "Raw paths require seam easing off, amplitude zero and no image.",
    "曲线输入缺少实体边界，请设手动半径为零或保留自动设置。": "Curves have no surface rim. Set Manual R to 0 or leave Auto R on.",
    "曲线模式只接受有效曲线，不能混用曲面或网格。": "Provide valid curves only. Remove surfaces and meshes.",
    "层高不足以在相同端点处抬起并重新开始。": "Height too small to lift and return to a shared endpoint.",
    "线宽预览失败，请核对曲线、急转和截面尺寸。": "Bead preview failed. Check contours, turns and section dimensions.",
    "分层曲线": "Layer curves",
    "原始折线": "Raw paths",
    "单壁按高度排序 · 无实体边界，仅直接换层": "Single wall by Z · direct links only",
    " 笔 · 顶点 ": " strokes · Vertices ",
    r"\n保留顺序与方向 · 不拼接、不螺旋化": r"\nInput order and direction · no joins or spiral",
    r"\n按笔号检查 · 层高仅用于截面与空移": r"\nInspect by stroke · H for bead and travel",
    " mm    空移 ": " mm · Travel ",
    r"\n首点 (0, 0, 0)    线宽 ": r"\nStart (0, 0, 0) · Width ",
    r"\n每条折线各一笔，空移须外部停挤。": r"\nOne stroke per curve. Stop flow externally for travel.",
    r"\n请核对下降、交叉与碰撞风险。": r"\nCheck descents, crossings and collisions.",
    "检查笔 ": "Stroke ",
    "分层输入仅接受水平曲线。三维折线请用原始路径。": "Layer curves must be horizontal. Use Raw paths for 3D polylines.",
    "每层只接受一条曲线。相邻高度差必须等于层高，不可跳层。": "Use one curve per layer. Space successive curves by H without gaps.",
    "分层截线存在自交或无法验证，请拆分后重试。": "Intersecting or unverifiable contour. Split it before retrying.",
    "原始路径只接受有效直线和折线。请先自行离散曲线。": "Provide lines or polylines only. Discretize smooth curves first.",
    "导出精度会合并相邻顶点，请调整原始折线。": "Rounding would merge consecutive vertices. Adjust your polyline.",
    "导出精度会改变开闭状态，请调整原始折线。": "Rounding would change path closure. Adjust your polyline.",
    "接缝渐变需要至少五条闭合截线，随后转入开路。": "Seam easing needs five or more closed sections followed by open contours.",
    "自适应需要自动往返、螺旋和至少八条连续闭路。": "Adaptive pitch needs Auto route, Spiral and at least eight closed sections.",
    "自适应接缝偏移超过线宽，请恢复固定层高。": "Adaptive seam shift exceeds the width. Restore fixed pitch.",
    "自适应 ": "Adaptive ",
    "轮廓均匀，保留固定层高": "Uniform shift. Fixed pitch retained.",
    "三圈接缝渐变": "Three-turn seam easing",
    "圆端矩形要求线宽不小于最大局部层高。": "Round ends require width at least as large as peak pitch.",
    r"\n最大层距流量估算 ": r"\nPeak pitch estimate ",
    "无法测量相邻闭路。": "Cannot measure adjacent closed contours.",
    "自适应层改变了轮廓拓扑，请恢复固定层高。": "Adaptive contour topology changed. Restore fixed pitch.",
    "未完成导出。": "Export not completed. ",
    "导出文件复读校验失败。": "File verification failed.",
    "未能清理临时或不完整文件，请检查 ": "Check these temporary or incomplete files: ",
    # Input validation and selection.
    "请先为 Rhino 模型设置长度单位。": "Set the Rhino model units first.",
    "无法确定文档单位。": "Could not read document units.",
    "层高、线宽和速度必须为正。": "Height, width and speeds must be positive.",
    "请检查纹理振幅和条数。": "Check amplitude and waves per loop.",
    "流量上限或补偿比例无效。": "Check the flow limit and compensation gain.",
    "请检查截面与实测值。": "Check the profile and measured volume.",
    "圆端矩形要求线宽不小于层高。": "Round ends require width ≥ layer height.",
    "截面面积超出范围。": "Cross-sectional area is out of range.",
    "流量上限过低，请检查参数。": "Flow limit too low. Check the settings.",
    "右键 Geometry → Set one Geometry，选择一个单壁曲面。":
        r"Right-click Geometry → Set one Geometry.\nPick a single-wall surface.",
    "输入含无效几何。": "The input contains invalid geometry.",
    "毫米单位换算失败。": "Conversion to millimeters failed.",
    "请选择曲面、挤出体、Brep 或网格。": "Pick a surface, extrusion, Brep or mesh.",
    "网格没有可用的连通面。": "No usable connected faces in the mesh.",
    "曲面没有可用的连通面。": "No usable connected faces on the surface.",
    "请右键 Geometry 选择模型，或切换到示例。": "Right-click Geometry or choose an example.",
    "模型包围盒无效。": "Invalid model bounding box.",
    "模型高度小于一层。请降低层高或检查单位。":
        r"Model shorter than one layer.\nReduce layer height or check units.",
    "一次求解超过 20000 层，请调整层高或分段计算。":
        r"Over 20,000 layers.\nIncrease layer height or split the model.",
    "未截到有效路径。请检查曲面的高度和方向。":
        r"No valid slices.\nCheck surface height and orientation.",
    "请检查折返半径。": "Check the turn radius.",
    "检查层超出范围。请设置为 0 或 1 到 ": "Layer out of range. Use 0 or 1 to ",
    "。": ".",

    # Path and layer audit.
    "起点": "Start",
    "连续": "Continue",
    "接续": "Join",
    "沿口": "Rim",
    "圆弧 R": "Arc R",
    "断开": "Break",
    "路径摘录": "Path sample",
    "检查层 ": "Layer ",
    r"\n请复核平接层 ": r"\nCheck level pass ",
    " · 低间距 ": " · Low pitch ",
    r"\n末层显示到达此截面的最后一圈。": r"\nShowing the final turn to this section.",

    # Summary. Keep phrases short enough for the fixed-width GH panel.
    "我的模型": "My model",
    "波浪墙": "Wave wall",
    "闭合花器": "Closed vase",
    "多轮廓": "Separate objects",
    "斜口圆筒": "Inclined rim",
    "螺旋 ": "Spiral × ",
    " 圈": "",
    " + 1 圈平接 + 开路往返": " + 1 flat + zigzag",
    "开闭混合 · 分层连接": "Mixed · layer by layer",
    "逐层就近连接": "Nearest ends per layer",
    "固定方向对照": "Fixed direction",
    "圆弧 ": "Arcs ",
    " 处改直接折返": " direct fallbacks",
    "直接换层 · 建议半径 ": "Direct · suggested R ",
    " 层    开路 ": " layers · Open ",
    "    闭路 ": " · Closed ",
    "    空层 ": " · Empty ",
    " 笔    接续 ": " · Joins ",
    " 次（沿口 ": " (rim ",
    "）  空移 ": ") · Travel ",
    r"\n路径 ": r"\nPath ",
    " mm    顶部余高 ": " mm · Top remainder ",
    r"\n截线间 XY 对照 ": r"\nXY between slices ",
    r"\n首点 (0, 0, 0)    层高 ": r"\nStart (0, 0, 0) · H ",
    "    线宽 ": " · W ",
    "存在空层，需检查模型后再导出。": "Empty layers. Check the model before export.",
    "第 ": "Layer ",
    " 层首次断开，最大间距 ": " first break · Max gap ",
    " mm。": " mm.",
    "一笔连续。请复核悬空和干涉。": "One stroke. Check overhangs and clearances.",

    # Extrusion estimates.
    "椭圆": "Ellipse",
    "圆端矩形": "Round ends",
    "矩形": "Rectangle",
    " · 实测 ": " · Meas. ",
    " · 估算 ": " · Est. ",
    r"\n直线 ": r"\nBase ",
    " · 已考虑体积流量上限": " · Limit applied",
    " · 未设上限": " · No limit",
    r"\n斜升段平均减 ": r"\nRamps · Mean cut ",
    "% · 峰值 ": "% · Peak ",
    r"\n无圆弧后的斜升段": r"\nNo ramps after arcs",
    r"\n目标挤出量仅供参考，未控制设备。": r"\nEstimates only. No machine control.",

    # The export status and its StartsWith guard share a prefix.
    "存在空层，已禁用导出。": "Empty layers. Export blocked.",
    "多笔路径，默认不导出。确认空移后可开启「允许分笔」。":
        r"Multiple strokes. Export blocked.\nCheck travel before allowing multiple strokes.",
    "请先保存 GH 文件再导出。": "Save the GH file before exporting.",
    "最近导出": _SAVED,
    "最近导出 · XYZ": _SAVED + " · XYZ",
    " + 挤出量 CSV": " + flow CSV",
    "可导出 · XYZ": "Ready · XYZ",
    r"\nGH 同级的 CoilPath-output 文件夹": r"\nCoilPath-output beside the GH file",
    r"请检查输入\n": r"Check inputs\n",
    "此次没有写入文件。": "Export failed.",

    # Geometry and memory limits.
    "路径小于导出精度。": "Path shorter than export resolution.",
    "采样点超过 160 万个。请分段计算。": "Over 1.6M points. Split the job.",
    "请选定检查层，或关闭线宽预览以降低网格内存。":
        r"Preview mesh too large.\nInspect one layer or disable Show bead width.",
    "出现无效路径点。": "Invalid path point.",
    "无法建立斜口示例。": "Could not build the inclined rim example.",
    " 层无法拼接截线。": " has sections that cannot be joined.",
    " 层闭路方向不明确。请检查自交。":
        r" has ambiguous loop orientation.\nCheck for self-intersections.",
    "无法定位开口下方的接缝。": "Could not locate the seam below the opening.",
    "找不到接缝位置。": "Could not locate the seam.",
    "开路反向失败。": "Could not reverse the open path.",
    "闭路接缝调整失败。": "Could not shift the loop seam.",
    "单条路径过长，请检查模型单位。": "Path too long. Check model units.",
    "曲线采样失败。": "Could not sample the curve.",
    "单圈采样过多。": "Too many points in one turn.",
    "螺旋采样超过 160 万点，请分段求解。": "Spiral exceeds 1.6M points. Split the job.",
    "螺旋采样失败。": "Could not sample the spiral.",
    "相邻截面来自不同物体，请关闭螺旋模式。":
        r"Adjacent slices come from different objects.\nTurn off spiral mode.",
    "采样超过 160 万点，请分段求解。": "Over 1.6M points. Split the job.",
    "至少需要两个有效轮廓点。": "At least two valid contour points required.",
    " 层无法容纳此圆弧。请减小折返半径，关闭自动半径并设 R 为 0 可直接折返。":
        r" cannot fit this arc. Reduce R.\nFor direct turns, disable Auto R\nand set Manual R to 0.",
}


def translate(code):
    """Return the English script. Reject incomplete translations at build time."""
    # The English noun precedes the count. Scope the change to this report line.
    code = code.replace(r'"\n"+strokesCount+" 笔    接续 "', r'"\nStrokes "+strokesCount+" 笔    接续 "')
    for source, target in _LABELS.items():
        code = code.replace('"' + source + '"', '"' + target + '"')
    missing = [
        f"{i}  {line.strip()}"
        for i, line in enumerate(code.splitlines(), 1)
        if any("\u3400" <= ch <= "\u9fff" or ch in "。，、（）「」" for ch in line)
    ]
    if missing:
        raise ValueError("Untranslated CoilPath text\n" + "\n".join(missing))
    return code


if __name__ == "__main__":
    from pathlib import Path

    src = Path(__file__).resolve().parents[1] / "src" / "CoilPath.cs"
    source = src.read_text(encoding="utf-8")
    for module in sorted((src.parent / "core").glob("*.cs")):
        source+="\n"+module.read_text(encoding="utf-8")
    result = translate(source)
    # Check executable structure and all export-format literals independently.
    assert result.split('"')[::2] == source.split('"')[::2]
    for before, after in zip(source.splitlines(), result.splitlines()):
        if "code.Add(" in before or "flowRows" in before and "lastSave" not in before:
            assert before == after, before
    assert 'lastSave.StartsWith("' + _SAVED + '")' in result
    assert 'lastSave="' + _SAVED + ' · XYZ"' in result
    assert r'"\nStrokes "+strokesCount' in result
    print("CoilPath English script checks passed.")
