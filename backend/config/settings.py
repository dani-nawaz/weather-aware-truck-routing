import os
import secrets

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or secrets.token_urlsafe(48)
DEBUG = False
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver"]
ALLOWED_HOSTS += [
    h
    for h in (
        os.getenv("RENDER_EXTERNAL_HOSTNAME"),
        os.getenv("VERCEL_URL"),
        os.getenv("VERCEL_PROJECT_PRODUCTION_URL"),
        os.getenv("APP_HOST"),
    )
    if h
]
ROOT_URLCONF = "config.urls"
INSTALLED_APPS = []
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]
USE_TZ = True
DATA_UPLOAD_MAX_MEMORY_SIZE = 16_384
SECURE_CONTENT_TYPE_NOSNIFF = True
