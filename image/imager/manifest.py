"""Writes a Raspberry Pi Imager manifest for a built image.

Usage: manifest.py <template.json> <output path without extension> [image URL]

Without a URL the manifest points to the image file next to it.
"""

import json
import sys
from datetime import date
from pathlib import Path


def main() -> None:
    template = Path(sys.argv[1])
    base = Path(sys.argv[2]).resolve()
    image = base.with_name(base.name + ".img.zst")
    url = sys.argv[3] if len(sys.argv) > 3 else image.as_uri()
    size, sha256 = base.with_name(base.name + ".raw").read_text().split()

    manifest = json.loads(template.read_text())
    manifest["os_list"][0].update(
        {
            "url": url,
            "extract_size": int(size),
            "extract_sha256": sha256,
            "image_download_size": image.stat().st_size,
            "release_date": date.today().isoformat(),
        }
    )
    output = base.with_name(base.name + ".rpi-imager-manifest")
    output.write_text(json.dumps(manifest, indent=2) + "\n")
    print(output)


main()
