# CoilPath

[Quick start](Start.html) · [中文](README.zh-CN.md) · 1.0.0 · Rhino 8 / Grasshopper · [Noncommercial license](LICENSE)

CoilPath turns a single-wall surface into an extrusion path. Spiral up closed contours, follow the edge when a slice opens and check line spacing and estimated volume before export.

**[Download CoilPath v1.0.0](https://github.com/Jitong-LI/CoilPath/releases/download/v1.0.0/CoilPath-v1.0.0.zip)** · Extract the package and open `Start.html`. **Software tested only on macOS with Rhino 8.38. Windows remains unverified.**

## Printed on H2S · A sloped rim in one stroke

<a href="docs/prints/h2s-vase.png"><img src="docs/prints/h2s-vase.png" width="69%" alt="White sloped-rim vase on the H2S build plate"></a> <a href="docs/prints/h2s-rim.jpg"><img src="docs/prints/h2s-rim.jpg" width="28.8%" alt="Layer lines turning back at the rim"></a>

This PLA Basic vase was printed on a Bambu Lab H2S. After 222 closed sections, the sloping rim opens the contour. **51 rounded turns** connect the last 52 arcs into one continuous stroke. Follow the lines in the close-up to see where each pass reverses.

**5% scale · 0.4 mm nozzle · 0.20 mm layers · 0.60 mm line width**

[Photos and job settings](docs/H2S-vase.md) · [Bambu Lab adapter](addons/Bambu/README.md) · [Share a print](https://github.com/Jitong-LI/CoilPath/discussions/categories/show-and-tell)

## Getting started

[Read-only API](docs/API.en.md) · [Verification](docs/Verification.md) · [Material estimates](Materials.html)

**Calibration**　Choose gauge 07 to 09 in the input menu. [Record data and fit a response curve](Materials.html). [Calibration guide](docs/Integration.en.md)

**Curve input and texture**　In group 01 choose contours or raw polylines. Use [Texture.html](Texture.html) to map local images in group 04. [Limitations](docs/Geometry.en.md)

**Explore without Rhino.** Extract the package, open [Preview.html](Preview.html) in a browser and select English. Zoom into a turn and step through the rim. The viewer works offline.

**Slice a model.** Open [CoilPath.en.gh](CoilPath.en.gh) in Grasshopper for Rhino 8. It includes a C# script and native components. No Clipper2GH or separate installer is required. Give the script time to compile on first use. [Chinese definition](CoilPath.gh)

**Optional Bambu Lab conversion**　Grasshopper exports XYZ motion and flow estimates. Do not send the raw export to a printer. In [Preview](Preview.html#bambuPanel), choose H2S or A1, material and scale, then check and download a machine job. [Guide and legacy plug-in](addons/Bambu/README.md) · [Contribute adapters](docs/Bambu-announcement.md) · [General integration](docs/Integration.en.md)

**Inspect and compare**　Try Adaptive H and Ease seam in group 03. Compare pitch, overlap, overhang, layer time and full-path extrusion in the [offline viewer](Preview.html). [Methods and limits](docs/Geometry.en.md)

![Inspecting a turn and the associated flow estimate](docs/Preview.en.png)

## Feedback

- [Report a bug](https://github.com/Jitong-LI/CoilPath/issues/new?template=01-bug.yml), [report a slicing issue](https://github.com/Jitong-LI/CoilPath/issues/new?template=02-slicing.yml) or [request a feature](https://github.com/Jitong-LI/CoilPath/issues/new?template=03-feature.yml). Include your version, operating system and a reproducible example.
- [Ask a question](https://github.com/Jitong-LI/CoilPath/discussions/categories/q-a), [share a print](https://github.com/Jitong-LI/CoilPath/discussions/categories/show-and-tell) or [discuss an idea](https://github.com/Jitong-LI/CoilPath/discussions/categories/ideas). [General](https://github.com/Jitong-LI/CoilPath/discussions/categories/general) and [Announcements](https://github.com/Jitong-LI/CoilPath/discussions/categories/announcements) are open too.
- Posts and attachments are public. For private feedback or commercial permission, email [jitong@dotmail.com](mailto:jitong@dotmail.com). Please do not post client files or confidential models. English and Chinese are welcome.

## First run

1. Create a millimetre document in Rhino 8, launch Grasshopper and open the English definition. The inclined cylinder is built in. Use Zoom Extents to find the path near the origin.
2. Check group 09. With 2 mm layer height and 4 mm width, expect **50 layers, 30 closed and 20 open sections, 19 arc turns, one stroke and zero travels**. Orange shows the path, blue indicates travel and green marks starts.
3. In group 03, turn Auto R off and leave manual R at zero to see direct reversals. Turn Auto R back on to restore the 0.55 mm radius. The automatic value of 27.5% of layer height is a geometric starting point.
4. Adjust gain in group 05 and watch the estimates in group 10. The initial 0.5 demonstrates the calculation. Set it to zero to disable compensation. The geometry shows the nominal cross-section without simulating deformation.
5. Save a copy of the GH definition in a writable folder. Select **Export XYZ motion** in group 07. Group 12 shows the output location. In Preview.html import the matching .gcode and .flow.csv from CoilPath-output together. Jobs without ramps only need the motion file.

## Use your own geometry

Prepare one wall, oriented along world Z. You can select a surface, Brep, extrusion or mesh. Use a Brep with a continuous naked edge for turns that follow the rim. CoilPath does not add a base or infill or clip to a particular build volume.

1. Right-click the grey Geometry icon in group 01, choose **Set one Geometry**, and select the surface in Rhino. Then choose **My model · Rhino** in the Input dropdown. Check that the first line in group 09 reads My model.
2. Set layer height, line width and speeds in group 02. Leave Auto route and Spiral on. Use zero amplitude in group 04 to preserve the shape. Select the profile in group 05. Keep unknown measured volume and flow limits at zero.
3. Check strokes, travels, empty layers and remaining height in group 09. Group 06 can isolate a layer. Zero shows all layers. **Every export includes the complete job.**
4. Empty layers block export. Multiple strokes also block it by default. Inspect discontinuities before enabling multiple strokes. Even a continuous stroke needs a review for unsupported spans, collisions and inward offsets at turns.

*Older layout for orientation. The GH file includes additional controls.*

![The Grasshopper canvas with 15 annotated native groups](docs/Canvas.en.png)

## Try the examples

Use 2 mm height and 4 mm width. The four previews come from actual GH exports. Two additional practice files differ in size from the procedurally generated vase and wall.

| Feature | How to reproduce | Expected result |
| --- | --- | --- |
| Round turns and flow | Default case or [Inclined.3dm](examples/Inclined.3dm) | One stroke, 19 turns, [267 ramp segments](examples/InclinedMotion.flow.csv) |
| Continuous spiral | Closed vase, amplitude 0.8 mm, 16 waves per loop | 50 sections, 49 spiral laps |
| Automatic reversal | Wave wall, toggle Auto route | One stroke when on, 29 travels when off |
| Closed to open | Import [SlotVessel.3dm](examples/SlotVessel.3dm), amplitude 0 | 20 closed and 28 open sections, no travel |
| Export guard | Separate objects, multiple strokes disabled | Preview available, export blocked |
| External references | Import [Vase.3dm](examples/Vase.3dm) and [SplitWall.3dm](examples/SplitWall.3dm) individually | 48 closed and 48 open sections respectively |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Example still visible | Check both the Input dropdown and the Geometry reference. Reopen the corresponding Rhino model when using external references. |
| Offset from the model | Paths start at local zero. Translate by Origin to overlay the model. |
| No arcs or CSV | Meshes lack Brep rim tracking. Look for consecutive single open contours on one component with a rising, reversing edge. Check Auto route and radius. |
| Slow viewport | Turn off bead width or display one layer. Very small heights and dense textures increase sample count. |
| Browser rejects a 3dm | Slice it in GH first. The browser imports CoilPath or legacy SiltPath motion files. |

[Geometry and fields](docs/Geometry.en.md) · [Machine integration](docs/Integration.en.md) · [Build and verify](docs/Verification.md)

## Attribution and commercial permissions

[CoilPath](https://github.com/Jitong-LI/CoilPath) by Jitong-LI is source-available for noncommercial use under the [license](LICENSE). When distributing modifications, include the original credit, URL and license. State that the work is based on CoilPath and identify the modifier, date and key changes. [Attribution examples](NOTICE.md) · [Citation](CITATION.cff)

Request written permission before commercial use at [jitong@dotmail.com](mailto:jitong@dotmail.com?subject=CoilPath%20Commercial%20License). Include the intended use, scale and plans to distribute a modified version.
