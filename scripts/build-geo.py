"""Regenerate src/data/geo.json (border + lakes) and src/data/peaks.json (OSM summits).

    python3 -m venv /tmp/geo && /tmp/geo/bin/pip install shapely
    /tmp/geo/bin/python scripts/build-geo.py

Sources: datasets/geo-countries (border), Natural Earth 10m lakes, OpenStreetMap
natural=peak via Overpass (ODbL — attribute OpenStreetMap contributors).
"""
import json, math, re, urllib.parse, urllib.request
from shapely.geometry import Point, shape
from shapely.prepared import prep

def get(url, data=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "swiss-alps-map"})
    return json.load(urllib.request.urlopen(req, timeout=300))

countries = get("https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson")
ch_geom = shape(next(f for f in countries["features"] if f["properties"]["name"] == "Switzerland")["geometry"])
border = ch_geom.simplify(0.004, preserve_topology=True)

NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
WANT = {
    "Lake Geneva": "Lac Léman", "Bodensee": "Bodensee", "Walensee": "Walensee", "Zugersee": "Zugersee",
    "Bielersee": "Bielersee", "Zürichsee": "Zürichsee", "Neuchâtel": "Lac de Neuchâtel", "MURTENSEE": "Murtensee",
    "Vierwaldstättersee": "Vierwaldstättersee", "Lago di Lugano - Ceresio": "Lago di Lugano",
    "Brienzersee": "Brienzersee", "Thunersee": "Thunersee",
}
lakes = []
for fn, only in (("ne_10m_lakes.geojson", {"Lake Geneva", "Bodensee", "Lago di Como"}), ("ne_10m_lakes_europe.geojson", None)):
    for f in get(NE + fn)["features"]:
        n = f["properties"].get("name")
        g = shape(f["geometry"])
        if only is not None and n not in only:
            continue
        if only is None and n in ("Lake Geneva", "Bodensee"):
            continue
        if n == "Lago di Como" and abs(g.centroid.x - 8.65) < 0.1:
            label = "Lago Maggiore"  # mislabelled in the 10m set
        elif n in WANT:
            label = WANT[n]
        else:
            continue
        clipped = g.intersection(border)
        for p in [clipped] if clipped.geom_type == "Polygon" else getattr(clipped, "geoms", []):
            if p.geom_type == "Polygon" and p.area >= 0.0005:
                lakes.append({"name": label, "ring": [[round(x, 4), round(y, 4)] for x, y in p.exterior.coords]})

json.dump({"border": [[round(x, 4), round(y, 4)] for x, y in border.exterior.coords], "lakes": lakes},
          open("src/data/geo.json", "w"), separators=(",", ":"))

# Summits: everything ≥ 900 m inside CH, thinned to one per 2 km (highest wins).
query = '[out:json][timeout:170];node["natural"="peak"]["ele"](45.8,5.9,47.85,10.5);out body;'
els = get("https://overpass.kumi.systems/api/interpreter", urllib.parse.urlencode({"data": query}).encode())["elements"]
inside = prep(ch_geom)

def ele(e):
    m = re.match(r"\s*([0-9]+(?:\.[0-9]+)?)", e["tags"].get("ele", "").replace(",", "."))
    return float(m.group(1)) if m else 0

pts = sorted(
    ((ele(e), e["lon"], e["lat"], (e["tags"].get("name:de") or e["tags"].get("name") or "").split(" / ")[0])
     for e in els if 900 <= ele(e) <= 4700 and inside.contains(Point(e["lon"], e["lat"]))),
    reverse=True,
)
kx, ky, MIN = 111.32 * math.cos(math.radians(46.8)), 110.57, 2.0
grid, kept = {}, []
for h, lon, lat, name in pts:
    x, y = lon * kx, lat * ky
    gx, gy = int(x // MIN), int(y // MIN)
    if any((ox - x) ** 2 + (oy - y) ** 2 < MIN * MIN
           for i in (-1, 0, 1) for j in (-1, 0, 1) for ox, oy in grid.get((gx + i, gy + j), [])):
        continue
    grid.setdefault((gx, gy), []).append((x, y))
    kept.append([round(lon, 4), round(lat, 4), int(h), name])
json.dump(kept, open("src/data/peaks.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(f"{len(lakes)} lakes, {len(kept)} summits")
