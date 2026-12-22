import asyncio

import httpx
import pytest

from app.integrations import weather
from app.integrations.weather import Weather, WeatherUnavailable


def test_city_weather_shared_in_flight_then_cached_by_area(monkeypatch):
    calls = []
    time = 5000
    monkeypatch.setattr(weather, "monotonic", lambda: time)

    async def respond(request):
        calls.append(request)
        await asyncio.sleep(0)
        if request.url.path.endswith("/search"):
            return httpx.Response(200, json={"results": [
                {"name": "Минск", "feature_code": "PPLC", "latitude": 53.91, "longitude": 27.56},
                {"name": "Область", "feature_code": "ADM1"},
            ]})
        return httpx.Response(200, json={"current": {"temperature_2m": -2.7, "is_day": 0, "weather_code": 73}})

    async def check():
        nonlocal time
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            service = Weather(client)
            city, = await service.cities("Минск")
            assert (city["lat"], city["lon"]) == (53.9, 27.6)
            assert await service.cities("минск") == [city]
            calls.clear()
            results = await asyncio.gather(*(service.current(53.9, 27.6) for _ in range(100)))
            assert results == [{"temperature": -3, "day": False, "code": 73}] * 100
            assert len(calls) == 1
            assert set(calls[0].url.params) == {"latitude", "longitude", "current"}
            time += 1799
            await service.current(53.91, 27.59)
            assert len(calls) == 1
            await service.current(52.5, 13.4)
            assert len(calls) == 2
            time += 2
            await service.current(53.9, 27.6)
            assert len(calls) == 3

    asyncio.run(check())


def test_weather_failure_has_a_short_cooldown():
    calls = []

    def respond(request):
        calls.append(request)
        return httpx.Response(503)

    async def check():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            service = Weather(client)
            for _ in range(3):
                with pytest.raises(WeatherUnavailable):
                    await service.current(53.9, 27.6)
            assert len(calls) == 1

    asyncio.run(check())
