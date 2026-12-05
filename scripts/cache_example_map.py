"""Bundle a regional OSM basemap so the example works without remote tiles."""

import json
import math
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "frontend/public/map"
BOUNDS = (-92.0, 36.9, -81.6, 44.7)


def tile(lon, lat, zoom):
    n = 2**zoom
    return int((lon + 180) / 360 * n), int(
        (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * n / 2
    )


def save(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["curl", "--compressed", "--retry", "2", "--max-time", "30", "-fsSL", url, "-o", str(path)],
        check=True,
    )


if __name__ == "__main__":
    source = json.loads(
        subprocess.check_output(["curl", "-fsSL", "https://tiles.openfreemap.org/planet"])
    )
    template = source["tiles"][0]
    for z in (5, 6, 7):
        left, bottom = tile(BOUNDS[0], BOUNDS[1], z)
        right, top = tile(BOUNDS[2], BOUNDS[3], z)
        for x in range(left, right + 1):
            for y in range(top, bottom + 1):
                save(template.format(z=z, x=x, y=y), OUT / f"{z}/{x}/{y}.pbf")
    save(
        "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf",
        OUT / "font/Noto Sans Regular/0-255.pbf",
    )
