from django.http import JsonResponse
from django.urls import path
from routing import views

urlpatterns = [
    path("api/health", lambda request: JsonResponse({"status": "ok"})),
    path("api/places", views.search),
    path("api/trips/plan", views.plan),
]
