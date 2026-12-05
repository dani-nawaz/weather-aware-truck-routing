import hashlib
import math
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from threading import BoundedSemaphore
from urllib.parse import quote

import httpx
from django.core.cache import cache

from .domain import MI_TO_M

HTTP = httpx.Client(
    timeout=httpx.Timeout(12, connect=4),
    transport=httpx.HTTPTransport(retries=1),
    headers={"User-Agent": "Haulcast/1.0"},
)
WEATHER_SLOTS = BoundedSemaphore(3)


class ServiceError(Exception):
    def __init__(self, message, status=503):
        self.status = status
        super().__init__(message)


def request_json(url, params, service):
    try:
        response = HTTP.get(url, params=params)
        if response.status_code == 429:
            raise ServiceError(f"{service} reached its request limit. Try again later.", 429)
        if response.status_code in (400, 404) and service == "Truck routing":
            raise ServiceError(
                "No truck route was available for these stops. Try different endpoints.", 422
            )
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError):
        # Provider URLs can contain credentials. Only propagate the public error.
        raise ServiceError(f"{service} is unavailable. Please try again shortly.") from None


def tomtom_key():
    key = os.getenv("TOMTOM_API_KEY")
    if not key:
        raise ServiceError(
            "Live routing is waiting for the server’s TomTom key. The example trip is available."
        )
    return key


def places(query):
    key = "places:" + hashlib.sha256(query.casefold().encode()).hexdigest()
    saved = cache.get(key)
    if saved is not None:
        return saved
    data = request_json(
        "https://api.tomtom.com/search/2/geocode/" + quote(query, safe="") + ".json",
        {"key": tomtom_key(), "limit": 5, "timeZone": "iana"},
        "Place search",
    )
    result = []
    for hit in data.get("results", []):
        address = hit["address"]
        result.append(
            {
                "label": ", ".join(
                    filter(None, [address.get("freeformAddress"), address.get("countryCode")])
                ),
                "point": [hit["position"]["lon"], hit["position"]["lat"]],
                "zone": hit.get("timeZone", {}).get("ianaId"),
            }
        )
    cache.set(key, result, 600)
    return result


def truck_routes(trip):
    path = ":".join(
        f"{p['point'][1]:.6f},{p['point'][0]:.6f}" for p in (trip["origin"], trip["destination"])
    )
    data = request_json(
        f"https://api.tomtom.com/routing/1/calculateRoute/{path}/json",
        {
            "key": tomtom_key(),
            "travelMode": "truck",
            "maxAlternatives": 2,
            "departAt": trip["departure"],
            "routeRepresentation": "polyline",
            "extendedRouteRepresentation": ["distance", "travelTime"],
            "instructionsType": "text",
        },
        "Truck routing",
    )
    routes, seen = [], set()
    for route in data.get("routes", [])[:3]:
        leg = route["legs"][0]
        geometry = [[p["longitude"], p["latitude"]] for p in leg["points"]]
        signature = tuple(map(tuple, geometry))
        if len(geometry) < 2 or signature in seen:
            continue
        seen.add(signature)
        summary = route["summary"]
        meters, seconds = summary["lengthInMeters"], summary["travelTimeInSeconds"]
        if meters <= 0:
            continue
        if meters > 1_200 * MI_TO_M:
            raise ServiceError(
                "This demo supports routes up to 1,200 miles. Try a shorter trip.", 422
            )
        anchors = [(0, 0, 0)]
        for p in route.get("progress", []):
            anchor = (p["pointIndex"], p["distanceInMeters"], p["travelTimeInSeconds"])
            if (
                anchors[-1][0] < anchor[0] < len(geometry) - 1
                and anchors[-1][1] < anchor[1] < meters
            ):
                anchors.append(anchor)
        anchors.append((len(geometry) - 1, meters, seconds))
        instructions = route.get("guidance", {}).get("instructions", [])
        spans = [
            (b.get("routeOffsetInMeters", 0) - a.get("routeOffsetInMeters", 0), name)
            for a, b in zip(instructions, instructions[1:])
            if (name := (a.get("roadNumbers") or [a.get("street")])[0])
        ]
        main_road = max(spans, default=(0, f"Route {len(routes) + 1}"))[1]
        routes.append(
            {
                "name": main_road,
                "meters": meters,
                "seconds": seconds,
                "geometry": geometry,
                "progress": anchors,
            }
        )
    if not routes:
        raise ServiceError("No distinct truck routes were found for these stops.", 422)
    return routes


def grid_key(point):
    return tuple(round(v, 3) for v in point)


def fetch_weather(points, start, end):
    coords = list(dict.fromkeys(map(grid_key, points)))
    first = start.astimezone(timezone.utc).date().isoformat()
    last = (end.astimezone(timezone.utc) + timedelta(hours=1)).date().isoformat()
    keys = {xy: f"wx:{xy[0]}:{xy[1]}:{first}:{last}" for xy in coords}
    stored = cache.get_many(keys.values())
    missing = [xy for xy in coords if keys[xy] not in stored]

    def fetch_batch(batch):
        with WEATHER_SLOTS:
            raw = request_json(
                "https://api.open-meteo.com/v1/forecast",
                {
                    "latitude": ",".join(str(y) for _, y in batch),
                    "longitude": ",".join(str(x) for x, _ in batch),
                    "hourly": "wind_speed_10m,rain,showers,snowfall",
                    "wind_speed_unit": "mph",
                    "precipitation_unit": "inch",
                    "timezone": "GMT",
                    "timeformat": "unixtime",
                    "start_date": first,
                    "end_date": last,
                },
                "Weather forecast",
            )
        responses = raw if isinstance(raw, list) else [raw]
        if len(responses) != len(batch):
            raise ServiceError("Weather provider returned an incomplete location batch. Try again.")
        items = {}
        for xy, record in zip(batch, responses, strict=True):
            hourly = record.get("hourly", {})
            times = hourly.get("time", [])
            columns = []
            for field in ("wind_speed_10m", "rain", "showers", "snowfall"):
                values = hourly.get(field)
                columns.append(
                    values
                    if isinstance(values, list) and len(values) == len(times)
                    else [None] * len(times)
                )
            items[keys[xy]] = dict(zip(times, zip(*columns, strict=True), strict=True))
        cache.set_many(items, 1800)
        return items

    batches = [missing[i : i + 32] for i in range(0, len(missing), 32)]
    if batches:
        with ThreadPoolExecutor(max_workers=min(3, len(batches))) as pool:
            for group in pool.map(fetch_batch, batches):
                stored.update(group)

    def at(point, eta):
        series = stored[keys[grid_key(point)]]
        timestamp = eta.timestamp()
        before = math.floor(timestamp / 3600) * 3600
        after = math.ceil(timestamp / 3600) * 3600
        w0 = series.get(before, [None] * 4)[0]
        w1, rain, showers, snow = series.get(after, [None] * 4)
        f = (timestamp - before) / 3600
        wind = None if w0 is None or w1 is None else w0 + (w1 - w0) * f
        # Liquid rain and showers are disjoint, preceding-hour accumulations.
        liquid = None if rain is None or showers is None else round(rain + showers, 6)
        return wind, liquid, snow

    return at
