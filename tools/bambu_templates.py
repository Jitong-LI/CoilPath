"""Extract audited V2 machine envelopes, never the private GH graph or sample job."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile

# Only the four reviewed archives may contribute executable machine commands.
# Review any new machine and its config before accepting another digest.
AUDITED = (
    ("H2S", "Basic", "5f762769b07dd009e96191e1a0455bacc51922cb6f60988659be76c2bd1ed35e"),
    ("H2S", "Lite", "97b88f1da32153ec9d7fa124be17c1e7b5924b8fc453f9ebba4278d099be98ec"),
    ("A1", "Basic", "a7792ce1b9aca267649ac861e9ac210b9bf211c9b187976fff3589ab62450b5e"),
    ("A1", "Lite", "f5fe767c05697a46c2f4cff80b6932a9fb805003aaa107001835446bfb7f7dd8"),
)
# Do not copy plate JSON, thumbnails, or embedded sample filament overrides.
STRUCTURE = ("[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model",
             "Metadata/model_settings.config", "Metadata/_rels/model_settings.config.rels",
             "Metadata/cut_information.xml", "Metadata/filament_sequence.json")
OMIT = re.compile(r"host|passw|auth|api_key|secret|token|_gcode$|filename_format|device_id|serial_number", re.I)


def extract(raw, model, material, digest):
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f"Unreviewed V2 template for {model} {material}")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        def read(key):
            return archive.read(key).decode("utf-8-sig").replace("\r\n", "\n")

        settings = json.loads(read("Metadata/project_settings.config"))
        if (settings["printer_model"] != "Bambu Lab " + model
                or settings["filament_settings_id"] != [f"Bambu PLA {material} @BBL {model}"]
                or settings["nozzle_diameter"] != ["0.4"]
                or settings["curr_bed_type"] != "Textured PEI Plate"):
            raise ValueError("Profile mismatch")
        files = {key: read(key).replace("GH custom toolpath V2", "CoilPath")
                 .replace("GH_custom_path", "CoilPath") for key in STRUCTURE}
        info = ET.fromstring(read("Metadata/slice_info.config"))
        # Retain slicer warnings. Replace all values associated with the old job.
        for item in info.iter("metadata"):
            if item.get("key") in ("prediction", "weight", "first_layer_time"):
                item.set("value", "0")
        for item in info.iter("object"):
            item.attrib.update(name="CoilPath", identify_id="1")
        for item in info.iter("filament"):
            item.attrib.update(used_m="0", used_g="0")
        for item in info.iter("layer_filament_list"):
            item.set("layer_ranges", "0 0")
        gcode = read("Metadata/plate_1.gcode")
        # One V2 file has 0.20 mm moves and a stale 0.16 mm preset name.
        # Match the standard profile before serializing the 0.20 mm shell.
        assert float(settings['layer_height']) == .2
        settings['print_settings_id'] = f"0.20mm Standard @BBL {model}"
        gcode = re.sub(r"(?m)^; print_settings_id = .*$", "; print_settings_id = " + settings['print_settings_id'], gcode)
        start, body = gcode.split("; CUSTOM_TOOLPATH_START")
        empty, end = body.split("; CUSTOM_TOOLPATH_END")
        if empty.strip():
            raise ValueError("Embedded sample motion")
        def keep(line):
            match = re.match(r"; (\w+) = ", line)
            return not (match and OMIT.search(match[1]))
        start = "\n".join(l for l in start.splitlines() if keep(l)) + "\n"
        start = re.sub(r"(?m)^M73 P\d+ R\d+.*$", "M73 P0 R@@MINUTES@@", start)
        # All variable header fields are regenerated at export.
        start = re.sub(r"(?m)^(; (?:model printing time|total [^:]+|max_z_height):).*$", r"\1 0", start)
        return dict(files=files, settings={k: v for k, v in settings.items() if not OMIT.search(k)},
                    slice=ET.tostring(info, encoding="unicode", xml_declaration=True),
                    start=start, end=end)


def build(ghx):
    root = ET.parse(ghx)
    archives = [base64.b64decode(v, validate=True)
                for source in root.findall('.//item[@name="AdditionalSource"]')
                for v in re.findall(r'"(UEs[0-9A-Za-z+/=]{1000,})"', source.text or "")]
    if len(archives) != len(AUDITED):
        raise ValueError("Expected exactly four original V2 templates")
    result = {f"{model}/PLA {material}": extract(data, model, material, digest)
              for data, (model, material, digest) in zip(archives, AUDITED)}
    payload = json.dumps(result, separators=(",", ":")).replace("<", r"\u003c")
    if re.search(r"/Users/|/home/|/private/|\.3mf|\.stl|P1S|GH_custom_path|@[^ ]+\.com\b", payload, re.I):
        raise ValueError("Unexpected personal or sample metadata")
    return ("// Generated from reviewed Bambu V2 envelopes by tools/bambu_templates.py.\n"
            "(function (templates) {\n"
            "  if (typeof module !== 'undefined' && module.exports) module.exports = templates;\n"
            "  else globalThis.CoilPathBambuTemplates = templates;\n"
            "})(" + payload + ");\n")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("ghx", type=Path)
    cli.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "src/bambu-templates.js")
    args = cli.parse_args()
    args.output.write_text(build(args.ghx), encoding="utf8")
