"""Vercel's WSGI entry point. Local development uses the same Django application."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from config.wsgi import application as app

__all__ = ["app"]
