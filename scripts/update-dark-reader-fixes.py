"""Build the bundled Dark Reader fixes from a pinned upstream commit."""
import argparse
import json
from pathlib import Path
import re
from urllib.request import urlopen


FIELDS = {
    "INVERT": "invert",
    "CSS": "css",
    "IGNORE INLINE STYLE": "ignoreInlineStyle",
    "IGNORE IMAGE ANALYSIS": "ignoreImageAnalysis",
    "IGNORE CSS URL": "ignoreCSSUrl",
}


def parse_config(config):
    entries = []
    for block in re.split(r"(?m)^={2,}\s*$", config):
        parts = re.split(r"(?m)^([A-Z][A-Z ]+)\s*$", block.strip())
        if not parts[0].strip():
            continue
        entry = {"urls": parts[0].split()}
        for command, value in zip(parts[1::2], parts[2::2]):
            field = FIELDS[command]
            value = value.strip()
            entry[field] = value if field == "css" else value.splitlines()
        entries.append(entry)
    if len(entries) < 1000 or entries[0]["urls"] != ["*"]:
        raise ValueError("Unexpected Dark Reader configuration format")
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("commit", help="full Git commit SHA from darkreader/darkreader")
    parser.add_argument("--source", type=Path, help="use an already downloaded upstream config")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.commit):
        parser.error("commit must be a full lowercase Git SHA")
    src = f"https://raw.githubusercontent.com/darkreader/darkreader/{args.commit}/src/config/dynamic-theme-fixes.config"
    if args.source:
        config = args.source.read_text(encoding="utf-8")
    else:
        with urlopen(src, timeout=30) as response:
            config = response.read().decode("utf-8")
    entries = parse_config(config)
    data = ",\n".join(json.dumps(entry, ensure_ascii=True, separators=(",", ":")) for entry in entries)
    output = Path(__file__).resolve().parents[1] / "pdf-viewer-extension/vendor/darkreader/site-fixes.js"
    output.write_text(f"// Generated from {src}\n// MIT License, Dark Reader Ltd.\n"
                      f"globalThis.paperTouchUpstreamFixes = [\n{data}\n];\n", encoding="utf-8")
    print(f"Bundled {len(entries)} Dark Reader fix groups from {args.commit}.")


if __name__ == "__main__":
    main()
