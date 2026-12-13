"""Generate country map panels. Run from the repository root with the Natural Earth
Admin 1 v5.1.1 ZIP as the first argument (public domain, https://naturalearthdata.com).
Source: https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip
Requires pyshp, pyproj and shapely >= 2.1. Increment the asset version when replacing data.
"""
import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path

import shapefile
import shapely as geo
from pyproj import Transformer
from shapely.geometry import shape

SOURCE = Path(sys.argv[1])
SHA256 = "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05"
DEST = Path("public/geo/adm1-v2")
WIDTH, HEIGHT = 1600, 1280
MARGIN = 100


def polygons(g):
    if g.geom_type == "Polygon":
        yield g
    elif hasattr(g, "geoms"):
        for part in g.geoms:
            yield from polygons(part)


def svg_path(g, decimals=0):
    """Coordinates on a shared grid keep both sides of each border aligned."""
    if hasattr(g, "geoms"):
        return "".join(svg_path(part, decimals) for part in g.geoms)
    if g.is_empty:
        return ""
    if g.geom_type == "Polygon":
        return svg_path(g.exterior, decimals) + "".join(svg_path(r, decimals) for r in g.interiors)
    if g.geom_type not in ("LineString", "LinearRing"):
        return ""
    points = []
    for x, y in g.coords:
        point = f"{x:.{decimals}f},{y:.{decimals}f}"
        if not points or point != points[-1]:
            points.append(point)
    if len(points) < 2:
        return ""
    if g.is_ring:
        if len(points) < 4:
            return ""
        points.pop()
    # Relative integer steps are lossless and compress repeated shared edges.
    if not decimals:
        xy = [tuple(map(int, point.split(","))) for point in points]
        steps = [f"{x-a},{y-b}" for (a, b), (x, y) in zip(xy, xy[1:])]
        path = points[0] + "l" + " ".join(steps)
    else:
        path = " ".join(points)
    return "M" + path + ("Z" if g.is_ring else "")


def main_cluster(records, projected, scale):
    """Offer an extra view if remote territories drastically shrink the primary landmass."""
    parts = [(i, p) for i, g in enumerate(projected) for p in polygons(g)]
    largest = max((p for _, p in parts), key=lambda p: p.area)
    # Include nearby islands and contiguous units. Group by distance in the local projection.
    if sum(p.area for _, p in parts) * scale**2 > WIDTH * HEIGHT * 0.19:
        return None
    distance = max(largest.bounds[2]-largest.bounds[0], largest.bounds[3]-largest.bounds[1]) * 0.38
    # Sizes of administrative units vary. Start with the contiguous landmass.
    connected = max(polygons(geo.union_all(projected)), key=lambda p: p.area)
    distance = max(distance, max(connected.bounds[2]-connected.bounds[0],
                                 connected.bounds[3]-connected.bounds[1]) * 0.2)
    region = connected.convex_hull.buffer(distance)
    geo.prepare(region)
    selected = defaultdict(list)
    for i, (row, geom) in enumerate(records):
        for g, local in zip(polygons(geom), polygons(projected[i])):
            if region.intersects(local):
                selected[i].append(g)
    chosen = [p for i, p in parts if i in selected and region.intersects(p)]
    # Avoid defaulting to a close-up of just one of several peer islands.
    if len(selected) < len(records) * 0.75:
        return None
    if not chosen or sum(p.area for p in chosen) < sum(p.area for _, p in parts) * 0.75:
        return None
    x0, y0, x1, y1 = geo.total_bounds(chosen)
    gain = min((WIDTH-2*MARGIN)/(x1-x0), (HEIGHT-2*MARGIN)/(y1-y0)) / scale
    if gain < 1.6:
        return None
    return [(records[i][0], geo.MultiPolygon(geoms)) for i, geoms in selected.items()]


def panel(code, records, outlines, index, codes, *, full=True):
    # Local equal-area projection. Project each island independently across the dateline.
    land = outlines[code]
    centre = max(polygons(land), key=lambda p: p.area).centroid
    crs = f"+proj=laea +lat_0={centre.y} +lon_0={centre.x} +datum=WGS84"
    project = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform
    projected = [geo.transform(g, project, interleaved=False) for _, g in records]
    left, bottom, right, top = geo.total_bounds(projected)
    scale = min((WIDTH - MARGIN * 2) / (right - left), (HEIGHT - MARGIN * 2) / (top - bottom))
    cx, cy = (left + right) / 2, (bottom + top) / 2

    def fit(g):
        return geo.transform(g, lambda x, y: ((x-cx)*scale+WIDTH/2, (cy-y)*scale+HEIGHT/2),
                             interleaved=False)

    # Simplify the entire coverage in one pass so shared edges remain identical.
    small = sum(p.area for p in projected) * scale**2 < WIDTH * HEIGHT * 0.005
    parts = geo.coverage_simplify([fit(p) for p in projected], tolerance=0.25 if small else 1.65)
    # Preserve tiny islands and enclaves when rounding would erase a whole region.
    precision = 2 if small or any(not svg_path(g) for g in parts) else 0
    body = geo.union_all(parts)
    divisions = []
    for (row, _), part in zip(records, parts):
        name = row.name_en or row.name or row.adm1_code
        pl = row.name_pl or row.name or name
        if code == "PL":
            pl = pl.removeprefix("województwo ").capitalize()
        if row.iso_3166_2 == "UA-32":
            pl, name = "Obwód kijowski", "Kyiv Oblast"
        d = svg_path(part, precision)
        if d and len(records) > 1:
            divisions.append({"id": row.adm1_code, "pl": pl, "en": name, "d": d})

    # Clip lines, not polygons. Closing a clipped ring would draw a fictitious border.
    neighbours = []
    viewport = geo.box(0, 0, WIDTH, HEIGHT)
    for i in sorted(index.query(land, predicate="intersects")):
        other = codes[i]
        if other == code:
            continue
        edge = outlines[other].boundary.difference(land)
        lines = geo.transform(edge, project, interleaved=False)
        clipped = fit(lines).intersection(viewport).difference(body.buffer(1))
        if not clipped.is_empty:
            neighbours.append(clipped)
    context = geo.union_all(neighbours).simplify(1.6, preserve_topology=False)
    data = {"id": code, "d": svg_path(body, precision), "context": svg_path(context),
            "divisions": divisions}
    if full:
        cluster = main_cluster(records, projected, scale)
        if cluster:
            data["main"] = panel(code, cluster, outlines, index, codes, full=False)
    return data


def write_supplement(outlines):
    """Three small territories absent from world-atlas 50m (coordinates in WGS84)."""
    extra = []
    for code, numeric, name in [("TV", "798", "Tuvalu"), ("TK", "772", "Tokelau"),
                                 ("GI", "292", "Gibraltar")]:
        parts = geo.set_precision(outlines[code], 0.00001)
        extra.append({"numericId": numeric, "name": name,
                      "polygons": [p.__geo_interface__["coordinates"] for p in polygons(parts)]})
    target = Path("scripts/map-supplement-10m.json")
    target.write_text(json.dumps(extra, separators=(",", ":")) + "\n", encoding="utf-8")


def generate():
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected Natural Earth archive")
    DEST.mkdir(parents=True, exist_ok=True)
    records = defaultdict(list)
    with shapefile.Reader(str(SOURCE)) as reader:
        for item in reader.iterShapeRecords():
            row = item.record
            code = row.iso_a2
            # Group Crimea and Sevastopol with Ukraine by their ISO subdivision codes.
            if row.iso_3166_2 in ("UA-43", "UA-40"):
                code = "UA"
            # Exclude Antarctica and the dispersed, uninhabited US Minor Outlying Islands.
            if not code.isalpha() or len(code) != 2 or code in {"AQ", "UM"}:
                continue
            geom = geo.make_valid(shape(item.shape.__geo_interface__))
            records[code].append((row, geo.MultiPolygon(list(polygons(geom)))))
    codes = sorted(records)
    outlines = {c: geo.union_all([g for _, g in records[c]]) for c in codes}
    write_supplement(outlines)
    index = geo.STRtree(list(outlines.values()))
    for code in codes:
        data = panel(code, records[code], outlines, index, codes)
        if not data["d"]:
            raise ValueError(f"No outline for {code}")
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        (DEST / f"{code}.json").write_text(text + "\n", encoding="utf-8")
    print(" ".join(codes))


if __name__ == "__main__":
    generate()
