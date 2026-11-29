import os
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from math import asin, cos, radians, sin, sqrt
from secrets import compare_digest

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

app = FastAPI(title="PropertySphere search and analytics")

def access(x_service_key: str = Header(default="")):
    key = os.getenv("SERVICE_KEY", "")
    if not key or not compare_digest(key.encode(), x_service_key.encode()):
        raise HTTPException(401, "Service key required")

class Listing(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str
    area: str
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)

class Search(BaseModel):
    items: list[Listing] = Field(max_length=100)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    radius: float = Field(gt=0, le=250)

class Property(BaseModel):
    id: str
    name: str
    area: str
    units: int = Field(gt=0)
    occupied: int = Field(ge=0)
    monthly: int = Field(ge=0)
    arrears: int = Field(ge=0)
    maintenance: int = Field(ge=0)

class Portfolio(BaseModel):
    items: list[Property] = Field(max_length=1000)

def km(a, b, c, d):
    lat_change, lon_change = radians(c-a), radians(d-b)
    value = sin(lat_change/2)**2 + cos(radians(a))*cos(radians(c))*sin(lon_change/2)**2
    return round(12742*asin(min(1.0,sqrt(value))),2)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/search", dependencies=[Depends(access)])
def search(query: Search):
    matches = []
    for item in query.items:
        distance = km(item.lat,item.lon,query.lat,query.lon)
        if distance <= query.radius:
            matches.append({**item.model_dump(), "distance": distance})
    matches.sort(key=lambda item: (item["distance"],item["id"]))
    return {"items": matches,"by_area": dict(Counter(item["area"] for item in matches))}

@app.post("/analytics", dependencies=[Depends(access)])
def analytics(portfolio: Portfolio):
    items = []
    for item in portfolio.items:
        if item.occupied > item.units:
            raise HTTPException(422,"Occupied count exceeds units")
        occupancy = (Decimal(item.occupied)*100/item.units).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
        value = (Decimal(item.monthly)*12/Decimal(".06")).quantize(Decimal("1"),rounding=ROUND_HALF_UP)
        items.append({**item.model_dump(),"occupancy": float(occupancy),"estimated_value": int(value),"yield_percent": 6})
    return {"items": items}
