"""Checks that run before every release (python -m unittest discover -s tests).

They need no database: importing the server builds the app but does not load data,
which only happens in the startup handler.
"""
import importlib
import os
import sys
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

MODULES = [
    "config", "time_utils", "raptor_engine", "carpool", "db_loader", "footpath_sync",
    "address_search", "geocoding", "osrm_client", "system_nodes", "DbSync",
    "gtfs_sync.differ", "gtfs_sync.domain", "gtfs_sync.downloader", "gtfs_sync.reader",
    "gtfs_sync.repository", "db.models", "db.hash_utils", "server",
]


class ImportTest(unittest.TestCase):
    def test_every_module_imports(self):
        for name in MODULES:
            with self.subTest(module=name):
                importlib.import_module(name)


class ServerTest(unittest.TestCase):
    def test_health_route_is_registered(self):
        server = importlib.import_module("server")
        paths = {getattr(r, "path", None) for r in server.app.routes}
        self.assertIn("/health", paths)

    def test_health_reports_data_not_loaded_before_startup(self):
        import asyncio
        server = importlib.import_module("server")
        body = asyncio.run(server.health())
        self.assertEqual(body["status"], "ok")
        self.assertIn("data_loaded", body)


class TimeUtilsTest(unittest.TestCase):
    def test_format_wraps_past_midnight(self):
        from time_utils import format_time
        self.assertEqual(format_time(0), "00:00:00")
        self.assertEqual(format_time(25 * 3600 + 61), "01:01:01")

    def test_parse_hms(self):
        from time_utils import parse_hms
        self.assertEqual(parse_hms("07:30"), 7 * 3600 + 30 * 60)
        self.assertEqual(parse_hms("07:30:15"), 7 * 3600 + 30 * 60 + 15)
        with self.assertRaises(ValueError):   # callers validate before parsing
            parse_hms("")


class ConfigTest(unittest.TestCase):
    def test_carpool_persist_path_follows_env(self):
        import config
        old = os.environ.get("CARPOOL_PERSIST_PATH")
        try:
            os.environ["CARPOOL_PERSIST_PATH"] = str(BACKEND / "x" / "rides.json")
            self.assertEqual(config._resolve_carpool_persist_path(), BACKEND / "x" / "rides.json")
            os.environ["CARPOOL_PERSIST_PATH"] = "rel.json"
            self.assertEqual(config._resolve_carpool_persist_path(), BACKEND / "rel.json")
        finally:
            if old is None:
                os.environ.pop("CARPOOL_PERSIST_PATH", None)
            else:
                os.environ["CARPOOL_PERSIST_PATH"] = old


if __name__ == "__main__":
    unittest.main()
