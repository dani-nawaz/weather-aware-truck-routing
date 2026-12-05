from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx
from django.core.cache import cache
from django.test import SimpleTestCase
from routing.providers import ServiceError, fetch_weather, request_json, truck_routes

from tests.test_domain import ROAD


def upcoming():
    return (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()


def payload():
    return {
        "origin": {"label": "A", "point": [-87, 41]},
        "destination": {"label": "B", "point": [-86.5, 40.5]},
        "load": 0,
        "departure": upcoming(),
        "zone": "America/Chicago",
        "spacing": 25,
    }


class ApiTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_health_and_boundary_validation(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok"})
        self.assertEqual(self.client.get("/api/places", {"q": "a"}).status_code, 400)
        self.assertEqual(self.client.get("/api/trips/plan").status_code, 405)
        for changes in [
            {"load": -1},
            {"spacing": 1},
            {"zone": "bad/zone"},
            {"departure": "2000-01-01T00:00"},
            {"origin": {"label": "bad", "point": [200, 90]}},
            {"destination": payload()["origin"]},
        ]:
            with self.subTest(changes=changes):
                self.assertEqual(
                    self.client.post(
                        "/api/trips/plan", {**payload(), **changes}, content_type="application/json"
                    ).status_code,
                    400,
                )

    @patch("routing.views.fetch_weather", return_value=lambda point, at: (25, 0, 0))
    @patch("routing.views.truck_routes", return_value=[ROAD])
    def test_http_plan_empty_load_single_route_and_cache(self, routes, weather):
        trip = payload()
        for _ in range(2):
            response = self.client.post("/api/trips/plan", trip, content_type="application/json")
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertEqual(data["source"], "live")
            self.assertEqual(data["recommended"], "R1")
            self.assertEqual(len(data["corridor"]["frames"]), 49)
            self.assertEqual(data["routes"][0]["checkpoints"][1]["risk"], 1)
        routes.assert_called_once()
        weather.assert_called_once()

    @patch(
        "routing.views.truck_routes",
        side_effect=ServiceError("Weather forecast is unavailable.", 503),
    )
    def test_provider_errors_are_visible(self, routes):
        response = self.client.post("/api/trips/plan", payload(), content_type="application/json")
        self.assertEqual(response.status_code, 503)
        self.assertIn("unavailable", response.json()["error"])


class ProviderTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    @patch("routing.providers.tomtom_key", return_value="test")
    @patch("routing.providers.request_json")
    def test_truck_options_use_progress_anchors_and_skip_duplicates(self, get, key):
        route = {
            "summary": {"lengthInMeters": 6000, "travelTimeInSeconds": 600},
            "legs": [{"points": [{"longitude": x, "latitude": 41} for x in [-87, -86.98, -86.95]]}],
            "progress": [{"pointIndex": 1, "distanceInMeters": 1800, "travelTimeInSeconds": 350}],
        }
        get.return_value = {"routes": [route, route]}
        options = truck_routes(payload())
        self.assertEqual(len(options), 1)
        self.assertEqual(options[0]["progress"][1], (1, 1800, 350))
        params = get.call_args.args[1]
        self.assertEqual(params["travelMode"], "truck")
        self.assertEqual(params["maxAlternatives"], 2)
        self.assertNotIn("vehicleWeight", params)

    @patch("routing.providers.request_json")
    def test_hourly_precipitation_uses_interval_end_and_wind_interpolates(self, get):
        start = datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
        t = int(start.timestamp())
        get.return_value = {
            "hourly": {
                "time": [t, t + 3600],
                "wind_speed_10m": [20, 40],
                "rain": [0.01, 0.2],
                "showers": [0.02, 0.05],
                "snowfall": [0, 1],
            }
        }
        at = fetch_weather([[-87, 41], [-87, 41]], start, start + timedelta(hours=1))
        self.assertEqual(at([-87, 41], start + timedelta(minutes=30)), (30, 0.25, 1))
        self.assertEqual(at([-87, 41], start), (20, 0.03, 0))
        self.assertEqual(at([-87, 41], start + timedelta(hours=2)), (None, None, None))
        self.assertEqual(get.call_count, 1)

    @patch("routing.providers.HTTP.get")
    def test_rate_limit_does_not_leak_provider_key(self, http):
        http.return_value = httpx.Response(429)
        with self.assertRaises(ServiceError) as caught:
            request_json("https://example.com", {"key": "super-secret"}, "Weather forecast")
        self.assertEqual(caught.exception.status, 429)
        self.assertNotIn("super-secret", str(caught.exception))
