# From toolpaths to machine integration

[Back to the user guide](../README.md) · [中文](Integration.zh-CN.md)

For slicing and visual inspection, generate a path in [CoilPath.en.gh](../CoilPath.en.gh) and replay it in [Preview.html](../Preview.html). Use this guide when handing a path to a machine integrator.

**Do not send the export directly to a printer.** CoilPath supplies nozzle centerlines, commanded speeds and local extrusion estimates. Machine coordinates, material delivery, start and stop sequences, thermal control and collision checks remain the integrator's responsibility.

For H2S and A1, see the optional [converter and standalone plug-in](../addons/Bambu/README.md). The guide below covers generic motion exports.

## 1　Prepare the handoff

Check the Grasshopper report. A continuous job should have one stroke, zero empty layers and zero travel between strokes. Save the definition, export and open the adjacent `CoilPath-output` folder.

| Deliverable | Purpose |
| --- | --- |
| [Sample motion file](../examples/InclinedMotion.gcode.txt) | Complete path. Exports use `.gcode`. The example adds `.txt` for reading. Preserve line order and comments. |
| [Sample extrusion table](../examples/InclinedMotion.flow.csv) | Covers only the rising segments that follow rounded turns. Match files by their shared export name. |
| Model and settings | Keep the model, definition, units, `Origin`, layer height, width, profile, speeds, measured value, flow limit and compensation gain. Include the source Rhino file for referenced geometry. |

In Grasshopper, `Stroke` holds each continuous path and `Travel` holds the moves between strokes. `Code` and `FlowPlan` retain the file order and fields. `Sections` contains the original slices. Inspecting one layer only filters the display. Export still includes the entire job.

## 2　Check coordinates and move types

- `G21` and `G90` specify millimeters and absolute coordinates. Each `G1` gives a local XYZ endpoint and feed rate `F` in mm/min. Divide by 60 for commanded mm/s. Rounded turns also use short `G1` moves.
- The first `G1` locates the path start at local `(0,0,0)` using travel speed. Assign no extrusion to that move. Local Z starts at the first layer center. X and Y may become negative. The file leaves machine zero, approach motion and first-layer clearance undefined.
- The `ORIGIN_MM` header records the original Rhino start point in mm. To overlay the path on the model, add `ORIGIN_MM` to local XYZ first, then convert to Rhino document units. For GH curves, simply add `Origin` in document units. Establish the work frame, axis directions and tool offset separately. Check the entire path envelope and tool clearance.
- Moves between `TRAVEL` and `RESUME` have zero target extrusion. These comments do not switch material delivery off or on. `JOIN`, `RIM` and `TURN` belong to the continuous path. Feed rate alone cannot identify travel.

## 3　Match each rising segment to a move

Open the inclined cylinder motion example above and find the first `TURN`.

1. Read the most recent `LAYER` as the destination layer. Record `TURN R=… STEPS=N` and the following `RIM M`.
2. The next M `G1` moves form the transition. The first N trace the arc. The remaining M − N trace the rise. Only use this CSV mapping for transitions marked with `TURN`.
3. Find that `layer` in the CSV. The `segment` index starts at 1. Segment j maps to move N + j within this transition. Check that `x_end_mm`, `y_end_mm` and `z_end_mm` match the endpoint and that `ds_mm` matches the 3D distance from the previous point, allowing for rounding.
4. Match rows before merging points, simplifying the path or transforming coordinates. If row counts or endpoints differ, stop conversion and export both files together again.

Each `target_mm3` value already includes compensation. Sum these values for the rising segments. For other deposition moves, multiply the local effective area by the 3D segment length. Apply the per-turn calculation below for adaptive pitch. **Summing the CSV alone omits most of the job.**

## 4　Check volume and speed

Since version 0.3 the motion header records extrusion settings even when there is no CSV. `H` and `W` use mm. An omitted `PROFILE` means 0 (ellipse). Profile 1 is a rectangle with semicircular ends and 2 is a rectangle. The `FLOW` line lists effective area `EFFECTIVE_MM2`, measured override `MEASURED_MM2`, compensation `GAIN`, flow limit `MAX_ML_MIN` and capped deposition feed rate `FEED_MM_MIN`.

| CSV fields | Meaning and units |
| --- | --- |
| `profile_id`, `effective_mm2`, `measured_mm2` | Profile, effective area A and measured override. The numerical value of A is the extruded mm³ per mm. A measured value of 0 selects the geometric estimate. |
| `s_mid_mm`, `xy_mid_mm`, `z_gap_mid_mm` | Distance along the rise to the segment midpoint, nearest horizontal distance to the underlying path and vertical gap, all in mm. |
| `overlap_pct`, `gain`, `cut_pct` | Estimated overlap percentage, compensation gain and reduction percentage. Multiply the first two to get the third. |
| `feed_mm_min`, `base_ml_min`, `target_ml_min` | Feed rate F, normal flow and compensated flow. Both flow estimates use the commanded speed and are in mL/min. |
| `target_mm3_per_mm`, `target_mm3` | Extrusion volume per millimeter and total target volume for this segment. |

**Check the units by hand.** For a 4 mm wide, 2 mm high ellipse at 900 mm/min, A = π × 4 × 2 ÷ 4 ≈ 6.2832 mm². Normal flow is A × F ÷ 1000 ≈ 5.655 mL/min. For a hypothetical 2 mm segment with 20% overlap and a gain of 0.5, the reduction is 10%. Target volume is about 11.310 mm³ and target flow is about 5.089 mL/min.

### Area and feed limits at adaptive pitch

The effective area A in `FLOW` corresponds to nominal height H. For each adaptive spiral turn, use the difference h between consecutive section centers in `LAYER_Z`. If S(W, h) is the geometric area of the selected profile, the effective area for that turn is A × S(W, h) ÷ S(W, H). Keep this ratio with a measured override as well. Level laps and open passes still use H. Seam easing changes the rise within a turn. The area estimate uses the overall rise of the turn. Raw polylines use the nominal profile without inferring pitch.

A positive QMax sets one job-wide feed limit using the largest effective area Aₘₐₓ. Compute 1000 × QMax ÷ Aₘₐₓ in mm/min, round down to four decimal places and take the lesser of that limit and the requested feed. At fixed pitch Aₘₐₓ = A. Use the actual F in the motion file and the compensated volumes in the matching table. The [inspection API](API.en.md) provides `effective_mm2`, `volume_mm3`, `target_ml_min` and the volume source for each move. The straight-wall calculator assumes one cross-section and cannot represent a complete adaptive job.

## 5　Identify what the machine needs

| Equipment | Items for the integrator |
| --- | --- |
| Filament extruder | Extrusion units, absolute or relative extrusion mode, volume-to-filament conversion, thermal control and retraction logic |
| Screw, piston or pump | Volume-to-actuator mapping, stable flow range and start/stop response |
| Pneumatic delivery | Pressure-to-flow calibration and response delay for the specific material, nozzle and tubing |
| Robot | Work and tool frames, tool orientation, reach, collision checks and synchronization with material delivery |

For `AreaMM2`, divide measured volume V in mm³ by straight path length L in mm under steady conditions for the intended process. This changes the volume conversion only. The selected profile still determines estimated overlap. A positive `QMax` in mL/min limits deposition feed as described in section 4. Zero disables this cap. Travel speed is independent.

Compare target volumes for the same path with `Gain = 0` and a candidate gain. Follow the equipment's validation process to check actual speed, delivery response and deposited shape. Do not apply the reduction percentage directly to pressure or motor speed. Preview uses nominal profiles and cannot verify material deformation.

## 6　Resolve handoff issues

| Symptom | First check |
| --- | --- |
| No motion file | Check that the definition is saved and its folder writable. Look for empty layers or blocked multi-stroke export. |
| Missing CSV or zero reduction | Check for rounded turns followed by a rise. Direct transitions produce no table. Then inspect `Gain` and estimated overlap. |
| Wrong position or size | Check document units, coordinate transforms and whether `Origin` was applied twice. |
| Only motion appears on the controller side | Exports contain no extrusion axis, pump or pressure commands. Hand the path and calibration records to the integrator. |

Review start and end points, axes, path bounds, travel and deposition moves in the equipment's offline environment. Software tests check path and file consistency. The equipment operator must validate the physical process separately.

### Travel between 3D strokes

Raw polyline exports carry `CUSTOM RAW` and `CLEARANCE MAX_Z`. A lateral transfer uses the greater of the next starting Z and the prior peak printed Z plus H. Same-position restarts lift in place. Travel never raises the stored print peak. This avoids low horizontal crossings. Check ascent, descent, nozzle envelope and fixtures separately. Regenerate old multi-stroke 3D jobs that lack the clearance marker. Motion files do not switch supply on or off.

## Calibration and material estimates

Choose gauge 07–09 in the input menu of group 01. To reproduce the examples use H = 4 mm, W = 12 mm and F = 900 mm/min, turn off adaptive height, easing and amplitude, and set Image code to OFF. The gauges use the normal slicing and output workflow in millimetres. The example settings have no device validation.

| Input | Path | Purpose |
| --- | --- | --- |
| 07 Gauge line | One 200 mm pass | Use the steady central 100 mm from x = 50 to 150 mm |
| 08 Gauge wall | Ten 200 mm passes | Compare alternating turns and endpoints |
| 09 Gauge cylinder | Diameter 100 mm, ten sections | Nine spiral turns or ten planar rings |

Open [Materials.html](../Materials.html) for a synthetic example or your own trials. Data stays local. Log at least three distinct positive settings for the same batch and supply unit. Enter duration t in seconds with volume V in mL, or net mass m in g and density ρ in g/mL, giving V = m/ρ. Flow Q = 60V/t in mL/min. The linear model Q = au + b fits the supply setting u. Inspect residuals and repeatability. Interpolate only within the overlap of the fitted and observed ranges. The last setting does not establish a safe machine limit. Repeat measurements for a new batch, nozzle or supply configuration.

An independent steady wall sample under the same conditions gives 1000V/L in mm³/mm. Enter this in Measured in group 05, or leave zero for geometric estimates. Only enter a separately established QMax. Time and volume assume constant feed. Synthetic data checks arithmetic only. Validate physical supply response, turn buildup and layer stability separately.
