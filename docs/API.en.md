# Read-only inspection API · 1.0.0

[中文](API.zh-CN.md) · [JSON Schema](inspect-v1.schema.json) · [Reference output](../tests/inspect-v1.snapshot.json)

Use this local command to pass a validated toolpath to your own analysis or adapter. It accepts CoilPath motion exports and their optional ramp tables. It reads regular files, writes to standard output and never connects to a machine. It supplies no homing, extrusion commands or printer profile.

## Quick start

From the extracted project folder, with Node.js 18 or later installed, run either command. No npm packages or network access are needed.

```sh
node tools/inspect.cjs examples/InclinedMotion.gcode.txt --flow examples/InclinedMotion.flow.csv > inspection.json
node tools/inspect.cjs --ndjson examples/VaseMotion.gcode.txt > vase.ndjson
```

Use a new output filename. A shell redirection truncates its destination before starting Node. Keep the original motion file and CSV. The CLI never searches neighbouring files for a match.

The inclined example has 5,902 motion records including initial positioning and 267 compensated ramp records. With its table the total is about 63.289 mL. With motion alone it is about 63.312 mL. In the latter case the affected records carry `ramp_nominal`. To require compensated estimates, reject jobs where `totals.missing_ramp_table` is true.

The command uses the same parser and analysis code as the viewer. Keep [viewer.html](../src/viewer.html) and [analysis.js](../src/analysis.js) from the same trusted package beside [the CLI](../tools/inspect.cjs) in their original subdirectories. Motion and CSV contents are data only. Each input must be UTF-8, at most 80,000,000 bytes. The first move is the local origin. This reader accepts the CoilPath XYZ motion protocol only.

## Reading the result

The default is one UTF-8 JSON object followed by a newline. The [schema](inspect-v1.schema.json) lists required fields, value types, units and enums. The application release and output schema have separate versions.

| Field | Meaning |
| --- | --- |
| `schema_version` | Version of this output contract. |
| `source` | Exporter product and version from the motion header, plus input basenames. The full local directory is omitted. |
| `units` | Length in mm, area in mm², volume in mm³, time in seconds, feed in mm/min, flow in mL/min, volume per length in mm³/mm, angles in degrees, overlap in percent. |
| `job` | Decimal text ID or null, pairing status, input mode, grouping, counts, strategy flags, optional section Z schedule, source origin and section dimensions. Preserve all 32 ID digits. |
| `bounds` | Min and max local XYZ in mm over all commanded endpoints including travel. Bead width and machine clearance are excluded. |
| `totals` | Print and travel distances, commanded duration, target and nominal volumes, missing-table flag. Divide volume by 1,000 to obtain mL. |
| `seam_checks` | Exporter-reported length below half pitch and within one line width, with the full level-loop length. An empty list means no audit was supplied. |
| `risks` | Job-level review flags listed below. These are advisory and cannot certify printability. |
| `groups` | Actual path layers or ordered raw strokes. Each record has an inclusive first and last movement index, local height and totals. |
| `movements` | One record per G1 in original order. `end_xyz_mm` gives the local endpoint. The previous endpoint starts the segment. |

### Identity and pairing

`job.pairing` is `not_required` for jobs without ramps, `missing` for motion alone with ramps, `matched_id` after checking the ID and numeric correspondence, or `legacy_geometry` for an older pair without an ID. A supplied but invalid table fails the whole command. IDs support pairing. They do not authenticate authorship or protect against deliberate edits.

`job.origin_xyz_mm` is the first point in the original model, in mm when available. Add this vector to a local endpoint for source coordinates. A missing historical origin is null. Keep it separate from a machine work offset. JSON serializes signed zero as 0.

### Groups and movements

`index` starts at 0 for the positioning entry. `group`, `stroke` and group `number` start at 1. Travel belongs to the destination group and stroke. Positioning and travel have zero volume. The initial positioning time is unknown and contributes zero seconds.

For `group_type=layer`, grouping follows path markers. A helix through 50 section planes has 49 groups. A level loop and open rim can follow spiral groups. `custom=LAYERS` denotes a supplied stack of horizontal curves. With `custom=RAW`, groups are input strokes. Their order and non-monotonic Z values are preserved. The slice count, local layer height and interlayer metrics are null. `raw_clearance=max_z` identifies peak-aware horizontal travel. `legacy` indicates the earlier lift protocol. Neither checks machine collisions.

`job.section.profile_id` selects ellipse (0), rounded rectangle (1) or rectangle (2). Section height is the nominal bead dimension. When a schedule is present, `section_z_mm` lists slice centres relative to the first. A spiral uses the rise of that turn. The measured effective area, when provided, is scaled by the local to nominal profile area ratio. Other passes retain the nominal height. An absent measurement or disabled cap is null.

`volume_mm3` is the target for this segment. `nominal_mm3` is the uncorrected estimate. `target_mm3_per_mm` and `target_ml_min` give per-length and per-minute targets. A CSV target of zero remains zero. Do not apply compensation again. `volume_source` distinguishes `none`, `profile`, `measured`, `ramp_csv`, `ramp_nominal` and `legacy_table` for area supplied by a historical table without calibration metadata in the motion file.

`end_s` accumulates commanded durations without acceleration, dwell or device response. Geometry indicators use the segment midpoint and the nearest XY projection on the preceding path layer. These include vertical gap, offset, overhang from vertical, estimated cross-section overlap and arrival delay. Heading change uses consecutive movement directions. Null means unavailable. Zero is a valid value.

## Risk flags

| Code | Review |
| --- | --- |
| `xyz_only` | Machine control and coordinate setup remain external. |
| `geometric_estimates` | Shape and timing estimates need physical validation. |
| `no_job_id` | Legacy export without a pairing ID. |
| `missing_ramp_table` | Affected ramps use nominal volume. |
| `travel_requires_material_control` | Plan material stop and restart around travel. |
| `no_layer_reference` | Raw strokes have no interlayer relationship. |
| `legacy_raw_clearance` | Earlier raw travel may cross previous strokes. Regenerate and inspect it. |
| `tight_level_lap` | Review the reported low-pitch section at a seam. |
| `scaled_section_estimate` | Adaptive pitches use a scaled area estimate. |

## Streaming, errors and compatibility

With `--ndjson`, each line is a JSON object. The `header` record holds all top-level fields except groups and movements. Next come all `group` records, all `movement` records, and one `end` record with `group_count` and `movement_count`. Each line carries its record name in `type`. Remove `type` and collect the records to reconstruct the default object. Require exit code 0, the end record, matching counts and contiguous indices before accepting a stream. Input validation and path analysis run before output. Streaming reduces serialization memory, while the tool still keeps the analyzed job in memory.

Invalid inputs produce empty stdout and a JSON error on stderr with `error` and `message`. Exit code 2 indicates usage errors. Code 3 indicates file, protocol, pairing or number errors. Code 1 indicates installation, runtime or output failure. Discard incomplete output.

The schema snapshot fixes the exact 1.0.0 producer fields. Consumers should reject unknown major versions, tolerate added fields in compatible minor versions and flag unknown enum values for review. Changes to meaning, required names or units require a major version. Patch versions preserve the data contract. The command rejects unknown exporter versions. Legacy 0.3 beta exports identify themselves as 0.3. Run `node tests/inspect.cjs` for local examples, the reference fixture, failure cases and stream parity. The maintainer's archive gate uses `node tests/inspect.cjs --history ARCHIVES` with all original release archives available.

See [integration guidance](Integration.en.md) for the limits of downstream machine adaptation.

### Motion integrity

In v1.0.0 and its RC 2 build, JOB must end in `CRC32=XXXXXXXX`. Compute CRC-32/ISO-HDLC over the original ASCII body from line 2 through END inclusive, excluding the space and checksum suffix on JOB. Terminate each line with one LF. Normalize CRLF to LF. A mismatch stops import. This check detects accidental edits. It cannot authenticate the author or replace CSV matching and independent path checks. Earlier files lack this protection. Read JOB by key to allow additional fields.
