# Geometry and export reference

[User guide](../README.md) · [中文](Geometry.zh-CN.md) · [Integration](Integration.en.md)

## Slicing and continuity

Input is scaled to millimetres. Slice centres are Zmin + (k + 0.5) H starting at k = 0. The summary reports unused height above the final full layer. A slice may contain multiple contours. Each is classified as open or closed. Disconnected objects are handled separately.

Auto route chooses nearby endpoints and reverses open paths when appropriate. For a closed-to-open transition, it looks ahead to the opening to plan the seam. Eligible sequences of N closed contours form N − 1 spiral laps. One level loop before the first open section avoids a sudden local doubling of pitch on the opposite side. The transition can still show local buildup. Texture fades over the last spiral laps before the opening.

Single adjacent contours on the same component may join within half the line width. Two open contours can also connect along a monotone rising naked Brep edge. If a suitable join cannot be found, the job splits into strokes. Multi-contour ordering is local. Neither global optimality nor a continuous path is guaranteed.

## Turns

Auto R starts at 0.275H. If a candidate cannot be fitted, the tool falls back to its usual connection rules and counts unsuccessful fits. To set R manually, switch off Auto R. Use zero for direct turns. For a positive radius on an eligible rim, R must be at least 0.01 mm and strictly smaller than half the layer height. An impossible manual fit stops the job.

The specified circle lies in the side view defined by the incoming tangent and world Z. CoilPath trims the lower path and follows the wall back to the rising rim, keeping the next start. Shallow slopes can cause substantial inward offsets. The arc is sampled as G1 moves. Inspect both the offset and overlap inside the bend.

## Cross-section and compensation

| Profile ID | Shape | Geometric area A in mm² |
| --- | --- | --- |
| 0 | Ellipse | πWH / 4 |
| 1 | Rectangle with semicircular ends, W ≥ H | H(W − H) + πH² / 4 |
| 2 | Rectangle | WH |

A measured volume per length replaces A in volume calculations. The selected shape still controls footprint overlap and nominal bead geometry. With approximate volume conservation, Q₀ = A v in mm³/s for actual speed v in mm/s. At constant commanded feed F in mm/min, Q₀ = A F / 1000 in mL/min. A positive cap limits printing feed to min(F, 1000 QMax / A). Travel feed is independent.

A local parallel-section approximation compares each post-arc ramp midpoint with the lower printed trace. Using the nearest horizontal distance Δxy and height difference Δz, the ellipse model sets d = min(1, √((Δxy/W)² + (Δz/H)²)). The overlapping fraction φ = 2 [acos(d) − d√(1−d²)] / π. Rectangles use the product of overlap ratios along each axis. The rounded profile integrates overlapping horizontal intervals numerically.

For each segment of length Δs, the target volume is A(1 − kφ)Δs and estimated flow is Q₀(1 − kφ). Gain k ranges from 0 to 1. The 0.5 default is an example. Compensation covers the ramp after each arc, excluding the arc itself. It does not model material deformation, acceleration, supply delay or pressure response. See [concrete deposition research](https://kth.diva-portal.org/smash/get/diva2%3A2060983/FULLTEXT03.pdf#page=47) for the flow relationship and [Slic3r flow math](https://manual.slic3r.org/advanced/flow-math) for the rounded profile. The overlap adjustment is a CoilPath estimate.

## Output ports

| Port | Data |
| --- | --- |
| Sections / Paths | Slice curves and actual path parts grouped by layer |
| Stroke / Travel | Continuous polylines and non-print moves |
| Beads / Starts | Visible bead meshes and start markers |
| Origin | First point in Rhino document units |
| Report / Details / Audit | Summary, excerpt and full transition log |
| Code / File | Motion lines and export status |
| FlowInfo / FlowPlan | Volume summary and ramp CSV rows |

See the [integration guide](Integration.en.md) for CSV correspondence and units. The solver limits a job to 20,000 layers and about 1.6 million samples. For full-width views above 350,000 points, select a single layer or use the centreline. The browser uses line display above 140,000 points. Playback follows command order. It does not predict elapsed print time.

## Integrity and preview in 0.3.1

The viewer checks the footer, stroke count, layer sequence, final height, turn spans, numeric CSV fields, overlap and volume relations. JOB contains a 32-digit text identifier derived from the job, the point count including positioning and the ramp segment count. The final CSV column job_id must match. Treat this value as text. Identical jobs may share the identifier. Legacy files show a notice. Motion alone can be inspected without its flow table. Both files are staged and read back before the CSV is placed and the motion file committed last. Failed writes trigger cleanup. Check for an orphan CSV after a power loss.

SEAM_CHECK identifies the level pass by LAYER. LOW_MM measures the part of LOOP_MM within half a layer vertically and one line width laterally of the previous spiral at matched fractions of planar arc length. Use this as an inspection cue only. The preview limits the inner sweep according to curvature at tight turns to prevent inverted strips. Motion, nominal outer dimensions and volume calculations are unchanged. Physical deposition still requires validation.

## Path analysis and segment CSV

Open Preview.html and enter path analysis. Select a metric, jump to an extreme or inspect an individual layer and move. The analysis clock uses commanded feeds, without equipment delays or acceleration. The 50-section spiral vase has 49 numbered laps. Target volumes use the verified flow table if present. Missing ramp volumes are marked nominal. Temporary k changes on the turn chart do not modify the job.

The midpoint of each deposition segment is compared to the nearest XY projection onto deposited segments of the preceding path layer. Ties use the latest deposition. Height and time are interpolated there. Overhang is measured from vertical. Overlap assumes locally parallel equal profiles. First-layer and travel gaps are blank. A distant match is not proof of support. Colors describe the current job, not validated material limits. CSV movement 0 is the positioning point. Time is in seconds, volume in mm³ and travel volume is zero.

The GH script caches the last sections and seam plans by geometry, tolerance and height. CUT_RUN in the first Audit row counts reslicing. Double-click the group 06 slider to enter a layer number up to 20000. Exports always include the full job.

## Height, seam and comparison

Both switches in group 03 default to off. Export the baseline, either switch and their combination. In the viewer, load a job with its matching table when present, choose Add to compare, then repeat in the same tab. Comparisons stay in memory. Check strokes, travel, low pitch and local extrema before comparing time and volume. Time assumes commanded speeds without acceleration or delays.

- Adaptive H requires Auto route and Spiral with at least eight consecutive eligible closed sections. Estimate maximum lateral displacement d using 24 samples each way. Equidistribute the cumulative weight 1 + 0.25d/(H + d), then intersect the original wall again. Preserve layer count, the first and final four spiral intervals, and the open region. Pitch stays within approximately 0.8 to 1.25 H. Sampling may miss details. A topology change stops calculation.
- Ease seam needs at least five eligible rings followed by open sections. The final three turns progressively delay the rise from linear to quartic. Inspect these turns as well as the level lap. Pitch can still approach zero at the seam.
- Export the full path volume CSV from the analysis view. The local area uses the actual rise per helical revolution. A measured area scales with the local to nominal area ratio. The peak area sets one job-wide feed limit. Ramp compensation applies after arcs. Travel has zero volume. Spacing and overhang are geometric estimates. Validate deposition on real samples.

## Custom geometry

Use Set Multiple Geometries on Geometry in group 01 or wire a curve list. Contours represent a single wall. Supply one horizontal simple curve per layer, separated by H. Contours are sorted by Z. Loops get consistent orientation, and open curves can alternate. There is no Brep edge to follow. Auto R uses zero, or set manual R to zero. Turn Adaptive H off. Long gaps still produce separate strokes.

Raw polylines keep input order after flattening, start, direction and 3D vertices. Supply lines or curves with a lossless polyline representation. Each input becomes a separate stroke, even at coincident endpoints. Disable texture and adaptive changes. Local coordinates use four decimals in mm. Consecutive vertices lost to rounding block output. Records correspond to strokes. Descending and crossing paths are possible. Inspect clearances manually.

## Images and waves

1. Group 04 uses zero amplitude for the original shape. OFF in the image panel selects a sine wave. Waves set horizontal frequency. Twist is phase per layer, initially 10°. Enter one-based limits or 0 for an unrestricted end. Start with small displacements and allow for transition layers on spirals.
2. Open [Texture.html](../Texture.html) with a local PNG or JPEG. Choose a 32, 64 or 128 pixel square grid. Double-click Image code and replace OFF with the copied line. Set twist to 0° to align rows. The bottom row starts at the first selected level. Horizontal position follows normalized path length. Bilinear interpolation uses grey 128 for zero, white for positive and black for negative amplitude.
3. Enable Open texture to include open contours. Their reference direction follows lexicographic endpoint order so alternating paths use a consistent right normal. Relief fades at both ends. Turn arcs and ramps stay fixed. The spiral fades before the open rim. Local fold and missed component checks cannot detect all intersections, overhangs or collisions. Inspect the preview.

On spirals, texture limits refer to printed turns. Unselected turns retain the original sampling. Boundary fading may reduce the peak on a single turn. Unselected planar polylines retain their corners. The preview adjusts section orientation and the inner display envelope at vertical reversals and sharp raw bends to prevent local strip crossings. This does not change the exported motion or rule out path self-intersections.
