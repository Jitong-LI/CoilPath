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
