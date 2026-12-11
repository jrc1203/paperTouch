"""Build the exact ZIP used by testers and by the Chrome Web Store."""

import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "pdf-viewer-extension"
FILES = (
    "manifest.json", "viewer.html", "viewer.css", "viewer.js", "engine.js",
    "annotations.js", "reading-modes.js", "reading-preferences.js", "smart-dark.js",
    "web-popup.html", "web-popup.css", "web-popup.js", "web-page.js", "web-export.js", "web-capture.js",
    "THIRD_PARTY_NOTICES.md", "vendor/pdfjs/LICENSE", "vendor/pdfjs/pdf.mjs",
    "vendor/pdfjs/pdf.worker.mjs",
)


def build():
    manifest = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    parts = version.split(".")
    if not 1 <= len(parts) <= 4 or not any(part != "0" for part in parts) or any(
        not part.isascii() or not part.isdecimal() or str(int(part)) != part
        or int(part) > 65535 for part in parts
    ):
        raise ValueError("Invalid Chrome extension version")
    if manifest["manifest_version"] != 3 or manifest["name"] != "paperTouch":
        raise ValueError("Unexpected release manifest")
    icons = tuple(manifest["icons"].values())
    for name in icons:
        if Path(name).parts[:1] != ("icons",) or len(Path(name).parts) != 2:
            raise ValueError(f"Unexpected icon path: {name}")
    destination = ROOT / "dist" / f"paperTouch-{version}.zip"
    destination.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in FILES + icons:
            archive.write(EXTENSION / name, name)
        for name in ("LICENSE", "PRIVACY.md"):
            archive.write(ROOT / name, name)
    with zipfile.ZipFile(destination) as archive:
        if archive.testzip() is not None or "manifest.json" not in archive.namelist():
            raise RuntimeError("Release ZIP failed its integrity check")
    print(destination.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    build()
