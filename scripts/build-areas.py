#!/usr/bin/env python3
"""
Builds data/areas.json containing simplified GeoJSON MultiPolygon/Polygon boundaries for:
1) City of Warsaw ("Warszawa")
2) All 18 districts (dzielnice) of Warsaw
3) All suburban municipalities (gminas & cities) whose border lies within <= 20 km of Warsaw's outer border.
"""
import json, math, urllib.request, urllib.parse
from pathlib import Path

WARSAW_REL = 2907540
WARSAW_DISTRICTS = [
    2531595, 2556629, 2531981, 2536106, 2534033, 2544288,
    2553341, 2579781, 2556630, 2534034, 2536107, 2579782,
    2579783, 2536108, 2531982, 2534035, 2534036, 2531983,
]

RU_NAMES = {
    "Warszawa": "Вся Варшава",
    "Śródmieście": "Средместье",
    "Mokotów": "Мокотув",
    "Wola": "Воля",
    "Ursynów": "Урсынув",
    "Bielany": "Беляны",
    "Praga-Południe": "Прага-Полудне",
    "Praga-Północ": "Прага-Пулноц",
    "Targówek": "Таргувек",
    "Bemowo": "Бемово",
    "Ochota": "Охота",
    "Białołęka": "Бялоленка",
    "Wawer": "Вавер",
    "Żoliborz": "Жолибож",
    "Wilanów": "Вилянув",
    "Włochy": "Влохи",
    "Ursus": "Урсус",
    "Wesoła": "Весола",
    "Rembertów": "Рембертув",
    # Suburbs
    "Pruszków": "Прушкув",
    "Piastów": "Пястув",
    "Piaseczno": "Пясечно",
    "Konstancin-Jeziorna": "Констанцин-Езёрна",
    "Lesznowola": "Лешноволя",
    "Raszyn": "Рашин",
    "Michałowice": "Михаловице",
    "Nadarzyn": "Надажин",
    "Brwinów": "Брвинув",
    "Podkowa Leśna": "Подкова-Лесьна",
    "Milanówek": "Милянувек",
    "Grodzisk Mazowiecki": "Гродзиск-Мазовецки",
    "Ożarów Mazowiecki": "Ожарув-Мазовецки",
    "Stare Babice": "Старе-Бабице",
    "Izabelin": "Изабелин",
    "Łomianki": "Ломянки",
    "Czosnów": "Чоснув",
    "Jabłonna": "Яблонна",
    "Legionowo": "Легионово",
    "Wieliszew": "Велишев",
    "Nieporęt": "Непорент",
    "Marki": "Марки",
    "Ząbki": "Зомбки",
    "Zielonka": "Зелёнка",
    "Kobyłka": "Кобылка",
    "Wołomin": "Воломин",
    "Radzymin": "Радзымин",
    "Sulejówek": "Сулеювек",
    "Halinów": "Халинув",
    "Wiązowna": "Вёнзовна",
    "Józefów": "Юзефув",
    "Otwock": "Отвоцк",
    "Karczew": "Карчев",
    "Celestynów": "Целестынув",
    "Góra Kalwaria": "Гура-Кальвария",
    "Prażmów": "Пражмув",
    "Tarczyn": "Тарчин",
    "Żabia Wola": "Жабя-Воля",
    "Błonie": "Блоне",
    "Leszno": "Лешно",
    "Nowy Dwór Mazowiecki": "Новы-Двур-Мазовецки",
    "Dębe Wielkie": "Дембе-Вельке",
    "Klembów": "Клембув",
    "Dąbrówka": "Домбрувка",
    "Serock": "Сероцк",
    "Pomiechówek": "Помехувек",
    "Zakroczym": "Закрочим",
    "Jaktorów": "Якторув",
    "Kołbiel": "Колбель",
    "Mińsk Mazowiecki": "Миньск-Мазовецки",
    "Stanisławów": "Станиславув",
    "Poświętne": "Посвентне",
    "Nasielsk": "Насельск",
    "Sobienie-Jeziory": "Собене-Езёры",
    "Somianka": "Сомянка",
    "Tłuszcz": "Тлущ",
    "Chynów": "Хынув",
    "Leoncin": "Леонцин",
    "Siennica": "Сенница",
    "Osieck": "Осецк",
    "Pokrzywnica": "Покшивница",
    "Grójec": "Груец",
}

def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))

def rdp(points, eps):
    if len(points) <= 2:
        return points
    # Iterative Ramer-Douglas-Peucker
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i <= 1:
            continue
        x1, y1 = points[i]
        x2, y2 = points[j]
        dx, dy = x2 - x1, y2 - y1
        denom = math.hypot(dx, dy)
        max_d, idx = -1.0, -1
        for k in range(i + 1, j):
            xk, yk = points[k]
            if denom == 0:
                d = math.hypot(xk - x1, yk - y1)
            else:
                d = abs(dy * xk - dx * yk + x2 * y1 - y2 * x1) / denom
            if d > max_d:
                max_d, idx = d, k
        if max_d > eps and idx != -1:
            keep[idx] = True
            stack.append((i, idx))
            stack.append((idx, j))
    return [p for p, k in zip(points, keep) if k]

def stitch_outer_rings(members, way_map=None):
    segments = []
    for m in members:
        if m.get("type") == "way" and m.get("role") in ("outer", ""):
            geom = m.get("geometry") or (way_map.get(m.get("ref"), {}) if way_map else {}).get("geometry")
            if geom:
                pts = [(round(g["lon"], 5), round(g["lat"], 5)) for g in geom]
                if len(pts) >= 2:
                    segments.append(pts)
    rings = []
    while segments:
        chain = list(segments.pop(0))
        changed = True
        while changed and (chain[0] != chain[-1]):
            changed = False
            for idx, seg in enumerate(segments):
                if seg[0] == chain[-1]:
                    chain.extend(seg[1:])
                    segments.pop(idx)
                    changed = True
                    break
                if seg[-1] == chain[-1]:
                    chain.extend(reversed(seg[:-1]))
                    segments.pop(idx)
                    changed = True
                    break
                if seg[-1] == chain[0]:
                    chain = list(seg[:-1]) + chain
                    segments.pop(idx)
                    changed = True
                    break
                if seg[0] == chain[0]:
                    chain = list(reversed(seg[1:])) + chain
                    segments.pop(idx)
                    changed = True
                    break
        if chain[0] != chain[-1]:
            chain.append(chain[0])
        if len(chain) >= 4:
            simp = rdp(chain[:-1], 0.00045)
            if len(simp) >= 3:
                simp.append(simp[0])
                rings.append([[round(x, 4), round(y, 4)] for x, y in simp])
    return rings

def query_overpass(q):
    import subprocess, time
    for attempt in range(3):
        for url in ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]:
            try:
                proc = subprocess.run(
                    ["curl", "-s", "-S", "-m", "150", "-A", "Sportly-Warsaw/1.2", "-X", "POST", "--data-urlencode", f"data={q}", url],
                    capture_output=True, text=True, check=True
                )
                d = json.loads(proc.stdout)
                if d.get("elements"):
                    return d
                print("Empty elements from", url, d.get("remark"))
            except Exception as e:
                print("Mirror failed:", url, e)
        time.sleep(3)
    raise RuntimeError("All Overpass mirrors failed")

print("Fetching Warsaw, 18 districts, and level-7 suburbs geometry...")
d_ids = ",".join(str(i) for i in [WARSAW_REL] + WARSAW_DISTRICTS)
q = f"""[out:json][timeout:90];
(
  relation(id:{d_ids});
  relation["boundary"="administrative"]["admin_level"="7"](51.89,20.52,52.57,21.60);
)->.rels;
.rels out body;
way(r.rels);
out geom;"""

data = query_overpass(q)
elements = {el["id"]: el for el in data.get("elements", []) if el.get("type") == "relation"}
way_map = {el["id"]: el for el in data.get("elements", []) if el.get("type") == "way"}
print("Fetched relations:", len(elements), "ways:", len(way_map))

warsaw_el = elements[WARSAW_REL]
warsaw_rings = stitch_outer_rings(warsaw_el.get("members", []), way_map)
warsaw_border_pts = [pt for ring in warsaw_rings for pt in ring[::2]]

def min_dist_to_warsaw_km(rings):
    best = 9999.0
    for ring in rings:
        for lon, lat in ring:
            for wlon, wlat in warsaw_border_pts:
                d = haversine_km(lat, lon, wlat, wlon)
                if d < best:
                    best = d
                    if best < 0.05:
                        return 0.0
    return best

def ring_bbox(rings):
    lons = [p[0] for r in rings for p in r]
    lats = [p[1] for r in rings for p in r]
    return [round(min(lats), 4), round(min(lons), 4), round(max(lats), 4), round(max(lons), 4)]

features = []

def make_feature(area_id, group, name_pl, rings, dist_km=0.0):
    name_ru = RU_NAMES.get(name_pl, name_pl)
    geom = {"type": "Polygon", "coordinates": [rings[0]]} if len(rings) == 1 else {"type": "MultiPolygon", "coordinates": [[r] for r in rings]}
    return {
        "type": "Feature",
        "properties": {
            "id": area_id,
            "group": group,  # "city" | "district" | "suburb"
            "namePl": name_pl,
            "nameRu": name_ru,
            "bbox": ring_bbox(rings),
            "distKm": round(dist_km, 1),
        },
        "geometry": geom,
    }

features.append(make_feature("Warszawa", "city", "Warszawa", warsaw_rings, 0.0))

for rel_id in WARSAW_DISTRICTS:
    el = elements.get(rel_id)
    if not el:
        continue
    name_pl = el["tags"]["name"]
    rings = stitch_outer_rings(el.get("members", []), way_map)
    features.append(make_feature(name_pl, "district", name_pl, rings, 0.0))

seen_suburbs = set()
for rel_id, el in elements.items():
    if rel_id == WARSAW_REL or rel_id in WARSAW_DISTRICTS:
        continue
    tags = el.get("tags", {})
    if tags.get("admin_level") != "7":
        continue
    raw_name = tags.get("name", "")
    clean_name = raw_name.replace("gmina ", "").strip()
    if not clean_name or clean_name == "Warszawa":
        continue
    rings = stitch_outer_rings(el.get("members", []), way_map)
    if not rings:
        continue
    d_km = min_dist_to_warsaw_km(rings)
    if d_km <= 20.0:
        # Merge urban + rural gmina of the same name (e.g. Mińsk Mazowiecki + gmina Mińsk Mazowiecki) if needed
        if clean_name in seen_suburbs:
            for f in features:
                if f["properties"]["id"] == clean_name:
                    old_coords = f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiPolygon" else [f["geometry"]["coordinates"]]
                    all_rings = [c[0] for c in old_coords] + rings
                    f["geometry"] = {"type": "MultiPolygon", "coordinates": [[r] for r in all_rings]}
                    f["properties"]["bbox"] = ring_bbox(all_rings)
                    f["properties"]["distKm"] = round(min(f["properties"]["distKm"], d_km), 1)
                    break
            continue
        seen_suburbs.add(clean_name)
        features.append(make_feature(clean_name, "suburb", clean_name, rings, d_km))

# Sort: city first, then 18 Warsaw districts alphabetically by Russian/Polish label, then suburbs by distance from Warsaw
districts = sorted([f for f in features if f["properties"]["group"] == "district"], key=lambda x: x["properties"]["namePl"])
suburbs = sorted([f for f in features if f["properties"]["group"] == "suburb"], key=lambda x: (x["properties"]["distKm"], x["properties"]["namePl"]))
ordered = [features[0]] + districts + suburbs

all_bboxes = [f["properties"]["bbox"] for f in ordered]
overall_bbox = [
    min(b[0] for b in all_bboxes),
    min(b[1] for b in all_bboxes),
    max(b[2] for b in all_bboxes),
    max(b[3] for b in all_bboxes),
]

out_obj = {
    "type": "FeatureCollection",
    "bbox": overall_bbox,
    "features": ordered,
}

out_path = Path("/Users/viachaslau/Desktop/programming/sport-agent/data/areas.json")
out_path.write_text(json.dumps(out_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Saved {len(ordered)} areas (1 city, {len(districts)} districts, {len(suburbs)} suburbs <=20km) -> {out_path} ({out_path.stat().st_size} bytes)")
print("Overall bbox:", overall_bbox)
for f in suburbs:
    p = f["properties"]
    print(f"  suburb: {p['id']:22s} ({p['nameRu']:22s}) dist={p['distKm']} km bbox={p['bbox']}")
