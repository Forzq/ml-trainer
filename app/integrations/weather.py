"""On-demand city weather. No account identifiers or incoming headers leave Mockroom."""
import asyncio
from collections import OrderedDict, deque
from time import monotonic

import httpx


class WeatherUnavailable(Exception):
    pass


class Weather:
    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        self.cache = OrderedDict()
        self.pending = {}
        self.requests = deque()

    async def _fetch(self, key, url, params, parse, ttl):
        now = monotonic()
        while self.requests and self.requests[0] <= now - 60:
            self.requests.popleft()
        if len(self.requests) >= 60:
            raise WeatherUnavailable()
        self.requests.append(now)
        try:
            response = await self.client.get(url, params=params)
            response.raise_for_status()
            value = parse(response.json())
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
            value, ttl = None, 60
        self.cache[key] = (monotonic() + ttl, value)
        self.cache.move_to_end(key)
        if len(self.cache) > 512:
            self.cache.popitem(last=False)
        return value

    async def _get(self, key, url, params, parse, ttl):
        expires, value = self.cache.get(key, (0, None))
        if expires <= monotonic():
            if key not in self.pending:
                task = asyncio.create_task(self._fetch(key, url, params, parse, ttl))
                self.pending[key] = task
                task.add_done_callback(lambda _: self.pending.pop(key, None))
            value = await asyncio.shield(self.pending[key])
        if value is None:
            raise WeatherUnavailable()
        return value

    async def cities(self, query):
        def parse(data):
            return [
                {"name": city["name"], "region": city.get("admin1"), "country": city.get("country"),
                 "lat": round(city["latitude"], 1), "lon": round(city["longitude"], 1)}
                for city in data.get("results", []) if city.get("feature_code", "").startswith("PPL")
            ][:6]

        return await self._get(
            query.casefold(), "https://geocoding-api.open-meteo.com/v1/search",
            {"name": query, "language": "ru", "count": 12}, parse, 3600,
        )

    async def current(self, latitude, longitude):
        def parse(data):
            current = data["current"]
            return {"temperature": round(current["temperature_2m"]), "code": int(current["weather_code"]),
                    "day": bool(current["is_day"])}

        lat, lon = round(latitude, 1), round(longitude, 1)
        return await self._get(
            (lat, lon), "https://api.open-meteo.com/v1/forecast",
            {"latitude": lat, "longitude": lon, "current": "temperature_2m,weather_code,is_day"}, parse, 1800,
        )
