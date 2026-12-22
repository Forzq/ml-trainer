"""Weather endpoint access, validation and provider failure."""
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from app.integrations.weather import WeatherUnavailable
from app.server import create_app
from test_app import authenticated, settings_at


def test_village_weather_requires_token_and_valid_city(tmp_path):
    settings = settings_at(tmp_path)
    settings.beta_origin = ""
    app = create_app(settings)
    with TestClient(app) as client:
        service = app.state.weather
        service.cities = AsyncMock(return_value=[{"name": "Минск", "lat": 53.9, "lon": 27.6}])
        service.current = AsyncMock(return_value={"code": 71, "day": True, "temperature": -5})
        headers = authenticated(client)
        lookup = "/api/weather/cities"
        current = "/api/weather/current"
        assert client.post(lookup, json={"name": "Минск"}).status_code == 403
        assert client.post(current, json={"lat": 54, "lon": 27}).status_code == 403
        assert client.post(lookup, json={"name": "127.0.0.1"}, headers=headers).status_code == 422
        assert client.post(current, json={"lat": 100, "lon": 0}, headers=headers).status_code == 422
        service.cities.assert_not_called()
        service.current.assert_not_called()
        city, = client.post(lookup, json={"name": " Минск "}, headers=headers).json()
        service.cities.assert_awaited_once_with("Минск")
        area = {"lat": city["lat"], "lon": city["lon"]}
        assert client.post(current, json=area, headers=headers).json()["code"] == 71
        service.current.assert_awaited_once_with(53.9, 27.6)
        service.current.side_effect = WeatherUnavailable()
        assert client.post(current, json=area, headers=headers).status_code == 503
        assert client.get("/api/health").status_code == 200
