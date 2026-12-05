"""Refresh the published teaching scenario. Run with the backend on PYTHONPATH."""

import json
import math
import sys
from pathlib import Path

from routing.domain import MI_TO_M, assemble

ROOT = Path(__file__).resolve().parents[1]
TRIP = {
    "origin": {"label": "Chicago, IL", "point": [-87.6298, 41.8781]},
    "destination": {"label": "Indianapolis, IN", "point": [-86.1581, 39.7684]},
    "zone": "America/Chicago",
    "departure": "2026-12-05T14:00:00+00:00",
    "load": 32000,
    "spacing": 25,
}


def decode(encoded):
    index, lat, lon = 0, 0, 0
    while index < len(encoded):
        deltas = []
        for _ in range(2):
            shift = value = 0
            while True:
                char = ord(encoded[index]) - 63
                index += 1
                value |= (char & 31) << shift
                if char < 32:
                    break
                shift += 5
            deltas.append(~(value >> 1) if value & 1 else value >> 1)
        lat += deltas[0]
        lon += deltas[1]
        yield [lon / 1e6, lat / 1e6]


def normalize(trip, name):
    leg = trip["legs"][0]
    points = list(decode(leg["shape"]))
    # Keep every maneuver anchor and simplify long straight roads between checkpoints.
    indices = {m["begin_shape_index"] for m in leg["maneuvers"]} | {0, len(points) - 1}
    last = points[0]
    for i, point in enumerate(points):
        if math.dist(last, point) > 0.006:
            indices.add(i)
            last = point
    keep = sorted(indices)
    lookup = {old: new for new, old in enumerate(keep)}
    distance = seconds = 0
    progress = []
    for m in leg["maneuvers"]:
        progress.append((lookup[m["begin_shape_index"]], distance * MI_TO_M, seconds))
        distance += m["length"]
        seconds += m["time"]
    meters = trip["summary"]["length"] * MI_TO_M
    duration = round(trip["summary"]["time"])
    progress = [p for p in progress if p[0] < len(keep) - 1 and p[1] < meters]
    progress.append((len(keep) - 1, meters, duration))
    return {
        "geometry": [points[i] for i in keep],
        "meters": meters,
        "seconds": duration,
        "progress": progress,
        "name": name,
    }


def scenario(_points, start, _end):
    def at(point, time):
        lon, lat = point
        hours = (time - start).total_seconds() / 3600
        center = -87.28 + 0.27 * math.sin(hours / 6)
        strength = math.exp(-(((lon - center) / 0.32) ** 2) - ((lat - 41.12) / 0.58) ** 2)
        return round(13 + 31 * strength, 1), round(0.018 + 0.36 * strength, 3), 0.0

    return at


if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text())
    trips = [data["trip"]] + [item["trip"] for item in data["alternates"]]
    routes = [
        normalize(t, name)
        for t, name in zip(trips, ("I-65", "IL-394 / US-24", "I-57 / US-52"), strict=True)
    ]
    result = assemble(routes, TRIP, scenario)
    result.update(source="example", created=TRIP["departure"])
    (ROOT / "frontend/public/example.json").write_text(
        json.dumps(result, separators=(",", ":")) + "\n"
    )
