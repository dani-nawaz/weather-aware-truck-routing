from datetime import datetime, timedelta, timezone

from django.test import SimpleTestCase
from routing.domain import MI_TO_M, assemble, checkpoints, recommend, risk, summarize


class RiskTests(SimpleTestCase):
    def test_wind_thresholds_use_unrounded_speed(self):
        for wind, expected in [
            (0, 0),
            (24.99, 0),
            (25, 1),
            (34.99, 1),
            (35, 2),
            (44.99, 2),
            (45, 3),
            (54.99, 3),
            (55, 4),
        ]:
            with self.subTest(wind=wind):
                self.assertEqual(risk(wind, 0, 0, 0)[0], expected)

    def test_precipitation_boundaries_and_strict_no_travel_cutoff(self):
        for rain, expected in [
            (0.099, 0),
            (0.1, 1),
            (0.249, 1),
            (0.25, 2),
            (0.499, 2),
            (0.5, 3),
            (1, 3),
            (1.001, 4),
        ]:
            with self.subTest(rain=rain):
                self.assertEqual(risk(0, rain, 0, 0)[0], expected)
        for snow, expected in [(0.49, 0), (0.5, 1), (1, 2), (2, 3), (3, 3), (3.001, 4)]:
            with self.subTest(snow=snow):
                self.assertEqual(risk(0, 0, snow, 0)[0], expected)

    def test_load_cutoffs_and_worst_factor(self):
        for wind, load, expected in [
            (45, 30000, 3),
            (45, 30001, 4),
            (35, 40000, 2),
            (35, 40001, 3),
            (55, 0, 4),
            (34.99, 100000, 1),
        ]:
            with self.subTest(wind=wind, load=load):
                self.assertEqual(risk(wind, 0, 0, load)[0], expected)
        self.assertEqual(risk(12, 0.51, 0.1, 45000), (3, "Rain"))
        self.assertEqual(risk(40, 0, 0, 40001), (3, "Wind and load"))

    def test_gaps_remain_unknown_but_known_no_travel_prevails(self):
        self.assertIsNone(risk(12, None, 0, 0)[0])
        self.assertEqual(risk(55, None, 0, 0)[0], 4)


START = datetime(2026, 12, 5, 23, 45, tzinfo=timezone.utc)
ROAD = {
    "name": "Service road",
    "geometry": [[-87, 41], [-87, 40.5], [-86.5, 40.5]],
    "progress": [(0, 0, 0), (1, 25 * MI_TO_M, 2700), (2, 53 * MI_TO_M, 3600)],
    "meters": 53 * MI_TO_M,
    "seconds": 3600,
}


class RouteTests(SimpleTestCase):
    def test_checkpoints_use_provider_time_and_include_partial_last_segment(self):
        for spacing, expected in [
            (10, [0, 10, 20, 30, 40, 50, 53]),
            (25, [0, 25, 50, 53]),
            (50, [0, 50, 53]),
        ]:
            with self.subTest(spacing=spacing):
                stops = checkpoints(ROAD, spacing, START)
                self.assertEqual([round(s["mile"]) for s in stops], expected)
                self.assertEqual(stops[-1]["point"], ROAD["geometry"][-1])
        midpoint = checkpoints(ROAD, 25, START)[1]
        self.assertEqual(midpoint["point"], ROAD["geometry"][1])
        self.assertEqual(datetime.fromisoformat(midpoint["eta"]), START + timedelta(minutes=45))

    def test_exact_interval_endpoint_occurs_once(self):
        route = dict(ROAD, meters=50 * MI_TO_M, progress=[(0, 0, 0), (2, 50 * MI_TO_M, 3600)])
        self.assertEqual(len(checkpoints(route, 25, START)), 3)

    def test_risk_mileage_and_weighted_mean_use_segment_lengths(self):
        stops = [{"mile": d, "risk": r} for d, r in [(0, 0), (25, 2), (50, 0), (53, 3)]]
        summary = summarize(stops, 3600)
        self.assertEqual(summary["milesByRisk"], [0, 0, 50, 3, 0])
        self.assertAlmostEqual(summary["averageRisk"], 109 / 53)
        stops[0]["risk"] = None
        self.assertEqual(summarize(stops, 3600)["status"], "incomplete")
        stops[1]["risk"] = 4
        self.assertEqual(summarize(stops, 3600)["status"], "blocked")

    def test_each_ranking_criterion_and_ineligible_routes(self):
        base = dict(
            id="best", status="eligible", severeMiles=0, highMiles=0, averageRisk=1, seconds=3600
        )
        for key in ["severeMiles", "highMiles", "averageRisk", "seconds"]:
            other = {**base, "id": "other", key: base[key] + 1}
            with self.subTest(key=key):
                self.assertEqual(recommend([other, base])[0], "best")
        self.assertEqual(
            recommend([dict(base, id="slow", seconds=9999), dict(base, severeMiles=1)])[0], "slow"
        )
        self.assertIsNone(
            recommend([dict(base, status="incomplete"), dict(base, status="blocked")])[0]
        )

    def test_timeline_does_not_change_eta_assessments(self):
        times = []

        def provider(points, first, last):
            self.assertTrue(len(points) > len(ROAD["geometry"]))
            self.assertGreaterEqual(last - first, timedelta(hours=48))

            def at(point, time):
                times.append(time)
                return (56 if time >= first + timedelta(hours=24) else 12, 0, 0)

            return at

        result = assemble(
            [ROAD], {"departure": START.isoformat(), "spacing": 25, "load": 32000}, provider
        )
        self.assertEqual(result["recommended"], "R1")
        self.assertEqual(len(result["corridor"]["frames"]), 49)
        self.assertEqual(set(result["corridor"]["frames"][48]), {4})
        self.assertEqual({s["risk"] for s in result["routes"][0]["checkpoints"]}, {0})
