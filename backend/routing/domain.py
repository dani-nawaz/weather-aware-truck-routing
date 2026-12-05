"""Weather thresholds and route comparisons. Distances are miles, weight is cargo lb."""

from bisect import bisect_right
from datetime import datetime, timedelta
from math import asin, ceil, cos, hypot, radians, sin, sqrt

LEVELS = ("Low", "Moderate", "High", "Severe", "No Travel")
CRITERIA = ("severeMiles", "highMiles", "averageRisk", "seconds")
MI_TO_M = 1609.344


def risk(wind, rain, snow, load):
    """Return level and governing factor. Missing data cannot certify an eligible route."""
    wind_level = None if wind is None else bisect_right([25, 35, 45, 55], wind)
    load_rule = False
    if wind_level == 3 and load > 30_000:
        wind_level, load_rule = 4, True
    elif wind_level == 2 and load > 40_000:
        wind_level, load_rule = 3, True

    def precipitation(value, boundaries, maximum):
        if value is None:
            return None
        return 4 if value > maximum else bisect_right(boundaries, value)

    readings = [
        (wind_level, "Wind and load" if load_rule else "Wind"),
        (precipitation(rain, [0.10, 0.25, 0.50], 1.0), "Rain"),
        (precipitation(snow, [0.5, 1.0, 2.0], 3.0), "Snow"),
    ]
    known = [(value, cause) for value, cause in readings if value is not None]
    highest = max(known, default=(0, ""), key=lambda item: item[0])
    if len(known) < 3 and highest[0] != 4:
        return None, "Forecast incomplete"
    return highest if highest[0] else (0, "Below all thresholds")


def distance_m(a, b):
    lon1, lat1 = map(radians, a)
    lon2, lat2 = map(radians, b)
    chord = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 12_742_000 * asin(min(1, sqrt(chord)))


def checkpoints(route, spacing, departure):
    # Map provider distance and elapsed time onto the actual vertices between progress anchors.
    points, anchors = route["geometry"], route["progress"]
    arc = [0.0]
    for left, right in zip(points, points[1:]):
        arc.append(arc[-1] + distance_m(left, right))
    targets = [i * spacing * MI_TO_M for i in range(ceil(route["meters"] / (spacing * MI_TO_M)))]
    targets.append(route["meters"])
    result = []
    distances = [item[1] for item in anchors]
    for target in targets:
        j = min(len(anchors) - 2, max(0, bisect_right(distances, target) - 1))
        (lo, start, t0), (hi, end, t1) = anchors[j : j + 2]
        f = (target - start) / (end - start) if end > start else 1
        along = arc[lo] + f * (arc[hi] - arc[lo])
        i = min(len(points) - 2, max(0, bisect_right(arc, along) - 1))
        span = arc[i + 1] - arc[i]
        part = (along - arc[i]) / span if span else 0
        xy = [round(a + part * (b - a), 6) for a, b in zip(points[i], points[i + 1])]
        eta = departure + timedelta(seconds=round(t0 + f * (t1 - t0)))
        result.append({"mile": target / MI_TO_M, "point": xy, "eta": eta.isoformat()})
    return result


def summarize(stops, seconds):
    exposure = [0.0] * len(LEVELS)
    unknown = 0.0
    for a, b in zip(stops, stops[1:]):
        length = b["mile"] - a["mile"]
        pair = (a["risk"], b["risk"])
        if 4 in pair:
            exposure[4] += length
        elif None in pair:
            unknown += length
        else:
            exposure[max(pair)] += length
    status = (
        "blocked"
        if any(s["risk"] == 4 for s in stops)
        else ("incomplete" if any(s["risk"] is None for s in stops) else "eligible")
    )
    average = (
        sum(i * miles for i, miles in enumerate(exposure)) / sum(exposure)
        if sum(exposure)
        else None
    )
    return {
        "seconds": seconds,
        "severeMiles": exposure[3],
        "highMiles": exposure[2],
        "milesByRisk": exposure,
        "unknownMiles": unknown,
        "averageRisk": average,
        "status": status,
    }


def recommend(routes):
    ranked = sorted(
        (r for r in routes if r["status"] == "eligible"),
        key=lambda r: tuple(r[k] for k in CRITERIA),
    )
    if not ranked:
        return None, "Every route has a No Travel checkpoint or incomplete weather coverage."
    winner = ranked[0]
    if len(ranked) == 1:
        return winner[
            "id"
        ], "The only route with full forecast coverage and no No Travel checkpoints."
    other = ranked[1]
    for key, explanation in zip(
        CRITERIA,
        [
            "fewer Severe miles",
            "fewer High miles",
            "lower average risk across the trip",
            "shorter travel time",
        ],
    ):
        if winner[key] < other[key]:
            reason = f"Selected for {explanation} than {other['id']}."
            fastest = min(ranked, key=lambda r: r["seconds"])
            extra_minutes = round((winner["seconds"] - fastest["seconds"]) / 60)
            if fastest is not winner and extra_minutes:
                for metric, label in (("severeMiles", "Severe"), ("highMiles", "High")):
                    saved = round(fastest[metric] - winner[metric])
                    if saved > 0:
                        reason += f" Avoids {saved} {label} miles for {extra_minutes} extra minutes versus {fastest['id']}."
                        break
            return winner["id"], reason
    return winner[
        "id"
    ], "The leading routes tie on all four criteria. Shown in routing-provider order."


def corridor(routes, limit=72):
    """Equal-area grid in a local miles projection; retain cells close to each route."""
    path = [p for r in routes for p in r["geometry"]]
    lon0, lat0 = path[0]
    scale_x = max(10, 69.1 * cos(radians(lat0)))

    def project(p):
        return ((p[0] - lon0) * scale_x, (p[1] - lat0) * 69.1)

    step = 13.0
    while True:
        cells = set()
        for route in routes:
            coords = [project(p) for p in route["geometry"]]
            for (x, y), (xx, yy) in zip(coords, coords[1:]):
                n = max(1, ceil(hypot(xx - x, yy - y) / step * 2))
                for i in range(n + 1):
                    cx, cy = (
                        round((x + (xx - x) * i / n) / step),
                        round((y + (yy - y) * i / n) / step),
                    )
                    cells.update((cx + dx, cy + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
        if len(cells) <= limit:
            return {
                "size": [step / scale_x, step / 69.1],
                "points": [
                    [round(lon0 + x * step / scale_x, 5), round(lat0 + y * step / 69.1, 5)]
                    for x, y in sorted(cells)
                ],
            }
        step *= 1.4


def assemble(routes, trip, fetch_forecasts):
    start = datetime.fromisoformat(trip["departure"])
    groups = [checkpoints(r, trip["spacing"], start) for r in routes]
    grid = corridor(routes)
    locations = [p["point"] for group in groups for p in group] + grid["points"]
    last = max(start + timedelta(hours=48), *(datetime.fromisoformat(s[-1]["eta"]) for s in groups))
    forecast = fetch_forecasts(locations, start, last)
    options = []
    for index, (route, stops) in enumerate(zip(routes, groups), 1):
        for stop in stops:
            weather = forecast(stop["point"], datetime.fromisoformat(stop["eta"]))
            level, reason = risk(*weather, trip["load"])
            stop.update(
                risk=level, reason=reason, wind=weather[0], rain=weather[1], snow=weather[2]
            )
        options.append(
            {
                "id": f"R{index}",
                "name": route["name"],
                "geometry": route["geometry"],
                "miles": route["meters"] / MI_TO_M,
                "checkpoints": stops,
                **summarize(stops, route["seconds"]),
            }
        )
    grid["frames"] = [
        [
            risk(*forecast(point, start + timedelta(hours=h)), trip["load"])[0]
            for point in grid["points"]
        ]
        for h in range(49)
    ]
    best, reason = recommend(options)
    return {
        "trip": trip,
        "routes": options,
        "recommended": best,
        "reason": reason,
        "corridor": grid,
    }
