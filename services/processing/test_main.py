from fastapi.testclient import TestClient
from main import app

client = TestClient(app)
headers = {"X-Service-Key": "local-check"}

def test_radius_and_area_summary(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY","local-check")
    data = {"lat": 12.97,"lon": 77.64,"radius": 1,"items": [
        {"id": "local","area": "Indiranagar","lat": 12.97,"lon": 77.64,"rent": 4200000},
        {"id": "far","area": "Whitefield","lat": 12.97,"lon": 77.75},
    ]}
    assert client.post("/search",json=data).status_code == 401
    result = client.post("/search",json=data,headers=headers).json()
    assert result["by_area"] == {"Indiranagar": 1}
    assert result["items"][0]["distance"] == 0
    assert result["items"][0]["rent"] == 4200000

def test_portfolio_indicators(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY","local-check")
    item = {"id":"sample","name":"Example","area":"Bengaluru","units":3,"occupied":2,"monthly":100000,"arrears":2500,"maintenance":500}
    result = client.post("/analytics",json={"items":[item]},headers=headers).json()["items"][0]
    assert result["occupancy"] == 66.67
    assert result["estimated_value"] == 20000000
    assert client.post("/analytics",json={"items":[{**item,"occupied":4}]},headers=headers).status_code == 422
