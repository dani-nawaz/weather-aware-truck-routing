import hashlib
import json
import math
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .domain import assemble, distance_m
from .providers import ServiceError, fetch_weather, places, truck_routes


def validate(raw):
    if not isinstance(raw, dict):
        raise ValueError("Enter trip details as an object.")
    trip = {}
    for field in ("origin", "destination"):
        item = raw.get(field)
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("label"), str)
            or not item["label"].strip()
        ):
            raise ValueError(f"Choose a matching {field} from the place search.")
        point = item.get("point")
        if (
            not isinstance(point, list)
            or len(point) != 2
            or not all(
                type(v) in (float, int) and math.isfinite(v) and abs(v) <= bound
                for v, bound in zip(point, (180, 85))
            )
        ):
            raise ValueError(f"The {field} coordinates are invalid.")
        trip[field] = {"label": item["label"].strip()[:180], "point": point}
    distance = distance_m(trip["origin"]["point"], trip["destination"]["point"])
    if distance < 100:
        raise ValueError("Choose two different stops.")
    if distance > 1_200 * 1609.344:
        raise ValueError("Choose stops within 1,200 miles for this demo.")
    load, spacing = raw.get("load"), raw.get("spacing")
    if type(load) not in (float, int) or not 0 <= load <= 200_000:
        raise ValueError("Cargo weight must be between 0 and 200,000 lb.")
    if spacing not in (10, 25, 50):
        raise ValueError("Choose a checkpoint spacing of 10, 25, or 50 miles.")
    try:
        zone = ZoneInfo(raw["zone"])
        local = datetime.fromisoformat(raw["departure"])
        if local.tzinfo is None:
            wall = local.replace(tzinfo=zone)
            if wall.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None) != local:
                raise ValueError()
            local = wall
        start = local.astimezone(timezone.utc)
    except (KeyError, TypeError, ValueError, ZoneInfoNotFoundError):
        raise ValueError("Enter a valid departure time and time zone.") from None
    now = datetime.now(timezone.utc)
    if not now - timedelta(minutes=5) <= start <= now + timedelta(days=5):
        raise ValueError("Choose a departure within the next five days.")
    return {
        **trip,
        "zone": zone.key,
        "departure": start.isoformat(),
        "load": load,
        "spacing": int(spacing),
    }


def limit(request, group, maximum):
    client = request.META.get("REMOTE_ADDR", "unknown")
    key = f"traffic:{group}:{client}"
    cache.add(key, 0, 60)
    if cache.incr(key) > maximum:
        raise ServiceError("Too many requests. Try again in a minute.", 429)


def error(exc):
    return JsonResponse(
        {"error": str(exc)}, status=exc.status if isinstance(exc, ServiceError) else 400
    )


@require_GET
def search(request):
    try:
        q = request.GET.get("q", "").strip()
        if not 2 <= len(q) <= 160:
            raise ValueError("Enter 2–160 characters to find a place.")
        limit(request, "search", 60)
        return JsonResponse({"places": places(q)})
    except (ServiceError, ValueError) as exc:
        return error(exc)


@csrf_exempt
@require_POST
def plan(request):
    if request.content_type != "application/json":
        return JsonResponse({"error": "Send trip details as JSON."}, status=415)
    try:
        trip = validate(json.loads(request.body))
        key = "plan:" + hashlib.sha256(json.dumps(trip, sort_keys=True).encode()).hexdigest()
        saved = cache.get(key)
        if saved is not None:
            return JsonResponse(saved)
        limit(request, "plan", 12)
        result = assemble(truck_routes(trip), trip, fetch_weather)
        result.update(source="live", created=datetime.now(timezone.utc).isoformat())
        cache.set(key, result, 600)
        return JsonResponse(result)
    except (ValueError, ServiceError) as exc:
        return error(exc)
