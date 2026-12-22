"""City and weather lookups use POST to keep location out of access-log URLs."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.integrations.weather import WeatherUnavailable


class CityQuery(BaseModel):
    name: str = Field(min_length=2, max_length=70)


class CityLocation(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


def create_router(app):
    router = APIRouter(prefix="/api/weather")

    @router.post("/cities")
    async def cities(query: CityQuery):
        name = " ".join(query.name.split())
        if len(name) < 2 or not all(c.isalpha() or c in " .-'’" for c in name):
            raise HTTPException(422, "Введи название города.")
        try:
            return await app.state.weather.cities(name)
        except WeatherUnavailable:
            raise HTTPException(503, "Поиск городов временно недоступен.") from None

    @router.post("/current")
    async def current(city: CityLocation):
        try:
            return await app.state.weather.current(city.lat, city.lon)
        except WeatherUnavailable:
            raise HTTPException(503, "Погода временно недоступна.") from None

    return router
