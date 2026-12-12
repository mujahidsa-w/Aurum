#!/usr/bin/env python3
"""Builds HeistHarbor.rbxlx: the full Harbor City map plus all game scripts.

Run:  python3 build_place.py
Then open HeistHarbor.rbxlx in Roblox Studio (File > Open from File).

Also writes map_preview.png, a top-down picture of the map.
"""
import math
import random
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "HeistHarbor.rbxlx"
PREVIEW = ROOT / "map_preview.png"

random.seed(7)  # same city every build

MAT = {
    "Plastic": 256, "SmoothPlastic": 272, "Neon": 288, "Wood": 512,
    "WoodPlanks": 528, "Concrete": 816, "Brick": 848, "DiamondPlate": 1040,
    "Metal": 1088, "Grass": 1280, "Sand": 1296, "Asphalt": 1376, "Glass": 1568,
}
BALL, BLOCK, CYLINDER = 0, 1, 2

ROT_ID = (1, 0, 0, 0, 1, 0, 0, 0, 1)
ROT_UP = (0, -1, 0, 1, 0, 0, 0, 0, 1)  # local X -> world Y (standing cylinders)


def rot_yaw(theta):
    c, s = math.cos(theta), math.sin(theta)
    return (c, 0, s, 0, 1, 0, -s, 0, c)


# Yaw that points a part's Front face (-Z) toward a direction.
FACE_YAW = {"+z": math.pi, "-z": 0.0, "+x": -math.pi / 2, "-x": math.pi / 2}


# ---------------------------------------------------------------------------
# Instance tree + rbxlx writer
# ---------------------------------------------------------------------------
class Node:
    def __init__(self, cls, name, props=None):
        self.cls, self.name, self.props, self.children = cls, name, props or [], []

    def add(self, node):
        self.children.append(node)
        return node


def folder(parent, name):
    return parent.add(Node("Folder", name))


def model(parent, name):
    return parent.add(Node("Model", name))


def fmt(v):
    v = round(float(v), 4)
    return "0" if v == 0 else repr(v)


def ser(kind, name, v):
    if kind == "string":
        return f'<string name="{name}">{escape(v)}</string>'
    if kind == "bool":
        return f'<bool name="{name}">{"true" if v else "false"}</bool>'
    if kind == "float":
        return f'<float name="{name}">{fmt(v)}</float>'
    if kind in ("int", "token"):
        return f'<{kind} name="{name}">{int(v)}</{kind}>'
    if kind == "Vector3":
        x, y, z = v
        return f'<Vector3 name="{name}"><X>{fmt(x)}</X><Y>{fmt(y)}</Y><Z>{fmt(z)}</Z></Vector3>'
    if kind == "CoordinateFrame":
        (x, y, z), r = v
        rs = "".join(f"<R{i // 3}{i % 3}>{fmt(r[i])}</R{i // 3}{i % 3}>" for i in range(9))
        return f'<CoordinateFrame name="{name}"><X>{fmt(x)}</X><Y>{fmt(y)}</Y><Z>{fmt(z)}</Z>{rs}</CoordinateFrame>'
    if kind == "Color3uint8":
        r, g, b = v
        return f'<Color3uint8 name="{name}">{0xFF000000 | (r << 16) | (g << 8) | b}</Color3uint8>'
    if kind == "Color3":
        r, g, b = v
        return f'<Color3 name="{name}"><R>{fmt(r)}</R><G>{fmt(g)}</G><B>{fmt(b)}</B></Color3>'
    if kind == "ProtectedString":
        assert "]]>" not in v
        return f'<ProtectedString name="{name}"><![CDATA[{v}]]></ProtectedString>'
    raise ValueError(kind)


def write_place(roots, path):
    out = ['<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" '
           'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
           'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">',
           "<External>null</External>", "<External>nil</External>"]
    count = 0

    def emit(n):
        nonlocal count
        count += 1
        out.append(f'<Item class="{n.cls}" referent="RBX{count:08X}">')
        out.append("<Properties>")
        out.append(ser("string", "Name", n.name))
        out.extend(ser(*p) for p in n.props)
        out.append("</Properties>")
        for c in n.children:
            emit(c)
        out.append("</Item>")

    for r in roots:
        emit(r)
    out.append("</roblox>")
    path.write_text("\n".join(out), encoding="utf-8")
    return count


# ---------------------------------------------------------------------------
# Part helpers
# ---------------------------------------------------------------------------
PREVIEW_RECTS = []  # (x0, z0, x1, z1, top, color, transparency)
PART_COUNT = 0


def part(parent, name, pos, size, color, mat="SmoothPlastic", transparency=0.0,
         collide=True, shape=BLOCK, rot=ROT_ID, cls="Part", extra=None):
    global PART_COUNT
    PART_COUNT += 1
    props = [
        ("bool", "Anchored", True),
        ("bool", "CanCollide", collide),
        ("token", "Material", MAT[mat]),
        ("Color3uint8", "Color3uint8", color),
        ("Vector3", "size", size),
        ("CoordinateFrame", "CFrame", (pos, rot)),
        ("float", "Transparency", transparency),
        ("token", "TopSurface", 0),
        ("token", "BottomSurface", 0),
    ]
    if cls == "Part":
        props.append(("token", "shape", shape))
    if extra:
        props += extra
    node = parent.add(Node(cls, name, props))

    if transparency < 0.95:
        sx, sy, sz = size
        r = rot
        ex = abs(r[0]) * sx + abs(r[1]) * sy + abs(r[2]) * sz
        ey = abs(r[3]) * sx + abs(r[4]) * sy + abs(r[5]) * sz
        ez = abs(r[6]) * sx + abs(r[7]) * sy + abs(r[8]) * sz
        x, y, z = pos
        PREVIEW_RECTS.append((x - ex / 2, z - ez / 2, x + ex / 2, z + ez / 2,
                              y + ey / 2, color, transparency, shape))
    return node


def box(parent, name, x0, x1, y0, y1, z0, z1, color, mat="SmoothPlastic", **kw):
    return part(parent, name, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
                (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), color, mat, **kw)


def cylinder_up(parent, name, x, z, y0, height, diameter, color, mat="SmoothPlastic", **kw):
    return part(parent, name, (x, y0 + height / 2, z), (height, diameter, diameter),
                color, mat, shape=CYLINDER, rot=ROT_UP, **kw)


def darker(c, f=0.7):
    return tuple(int(v * f) for v in c)


# ---------------------------------------------------------------------------
# City layout
# ---------------------------------------------------------------------------
MINX, MAXX, MINZ, MAXZ = -400, 400, -400, 300
XROADS = [-240, -80, 80, 240]  # roads running north-south (along Z)
ZROADS = [-200, 0, 200]        # roads running east-west (along X)
RW = 24                        # road width
G = 0.6                        # top of sidewalks / city blocks


def intervals(lo, hi, roads):
    edges = [lo]
    for r in roads:
        edges += [r - RW / 2, r + RW / 2]
    edges.append(hi)
    return [(edges[i], edges[i + 1]) for i in range(0, len(edges), 2)]


BX = intervals(MINX, MAXX, XROADS)  # 5 columns
BZ = intervals(MINZ, MAXZ, ZROADS)  # 4 rows


def block(ix, iz):
    (x0, x1), (z0, z1) = BX[ix], BZ[iz]
    return x0, x1, z0, z1


ASPHALT = (48, 48, 54)
SIDEWALK = (175, 172, 165)
GRASS = (88, 145, 70)
GLASS = (90, 130, 170)
WHITE = (240, 240, 240)

BUILDING_STYLES = [
    ((196, 186, 170), "Concrete"), ((150, 82, 62), "Brick"), ((122, 132, 142), "Concrete"),
    ((222, 216, 200), "SmoothPlastic"), ((92, 102, 122), "SmoothPlastic"),
    ((172, 122, 92), "Brick"), ((205, 200, 185), "Concrete"),
]


def tower(parent, x0, x1, z0, z1, h):
    color, mat = random.choice(BUILDING_STYLES)
    m = model(parent, "Building")
    box(m, "Body", x0, x1, G, G + h, z0, z1, color, mat)
    box(m, "Roof", x0 - 0.6, x1 + 0.6, G + h, G + h + 1.2, z0 - 0.6, z1 + 0.6, darker(color))
    y = G + 6
    while y + 5 < G + h - 2:
        box(m, "Windows", x0 + 2, x1 - 2, y, y + 4, z0 - 0.3, z0, GLASS, "Glass")
        box(m, "Windows", x0 + 2, x1 - 2, y, y + 4, z1, z1 + 0.3, GLASS, "Glass")
        box(m, "Windows", x0 - 0.3, x0, y, y + 4, z0 + 2, z1 - 2, GLASS, "Glass")
        box(m, "Windows", x1, x1 + 0.3, y, y + 4, z0 + 2, z1 - 2, GLASS, "Glass")
        y += 10
    # rooftop air-con unit
    if h > 30 and random.random() < 0.7:
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        box(m, "AirCon", cx - 4, cx + 4, G + h + 1.2, G + h + 5, cz - 3, cz + 3, (150, 150, 155), "Metal")


def fill(parent, x0, x1, z0, z1, nx, nz, hmin, hmax, gap=8):
    w = (x1 - x0 - gap * (nx - 1)) / nx
    d = (z1 - z0 - gap * (nz - 1)) / nz
    for i in range(nx):
        for j in range(nz):
            bx0 = x0 + i * (w + gap)
            bz0 = z0 + j * (d + gap)
            tower(parent, bx0, bx0 + w, bz0, bz0 + d, random.randrange(hmin, hmax + 1, 2))


def sign(signs, text, x, y, z, face, length, color, height=5):
    """A sign part whose Front faces `face`. MapSetup writes its Name on it."""
    part(signs, text, (x, y, z), (length, height, 0.6), color, rot=rot_yaw(FACE_YAW[face]))


def shop(parent, signs, name, cx, cz, w, d, h, face, wall, wall_mat="Concrete",
         sign_text=None, sign_color=(40, 40, 45), floor=(215, 210, 198)):
    """A building with a glass storefront and a door on `face`."""
    m = model(parent, name)
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    y0, y1, t = G, G + h, 1.0
    DW, DH = 10, 11  # door width / storefront height
    box(m, "Floor", x0, x1, y0, y0 + 0.2, z0, z1, floor)
    box(m, "Roof", x0 - 1, x1 + 1, y1, y1 + 1.2, z0 - 1, z1 + 1, darker(wall))

    for side in ("+z", "-z", "+x", "-x"):
        if side in ("+z", "-z"):
            wz0 = z1 - t if side == "+z" else z0
            a0, a1 = x0, x1

            def seg(b0, b1, c0, c1, color, mat, **kw):
                box(m, "Wall", b0, b1, c0, c1, wz0, wz0 + t, color, mat, **kw)
        else:
            wx0 = x1 - t if side == "+x" else x0
            a0, a1 = z0 + t, z1 - t

            def seg(b0, b1, c0, c1, color, mat, **kw):
                box(m, "Wall", wx0, wx0 + t, c0, c1, b0, b1, color, mat, **kw)

        if side != face:
            seg(a0, a1, y0, y1, wall, wall_mat)
            continue
        mid = (a0 + a1) / 2
        for b0, b1 in ((a0, mid - DW / 2), (mid + DW / 2, a1)):
            seg(b0, b1, y0, y0 + 1, wall, wall_mat)
            seg(b0, b1, y0 + 1, y0 + DH, GLASS, "Glass", transparency=0.45)
        seg(a0, a1, y0 + DH, y1, wall, wall_mat)

    if sign_text:
        sy = y1 + 3.6
        length = min(w - 4, 34) if face in ("+z", "-z") else min(d - 4, 34)
        pos = {"+z": (cx, z1 + 0.4), "-z": (cx, z0 - 0.4),
               "+x": (x1 + 0.4, cz), "-x": (x0 - 0.4, cz)}[face]
        sign(signs, sign_text, pos[0], sy, pos[1], face, length, sign_color)
    return m


def counter_with_register(parent, targets, target_name, cx, cz, along_x=True):
    """Shop counter with the robbery target (cash register) on top."""
    if along_x:
        box(parent, "Counter", cx - 8, cx + 8, G, G + 4, cz - 1.5, cz + 1.5, (120, 80, 50), "Wood")
    else:
        box(parent, "Counter", cx - 1.5, cx + 1.5, G, G + 4, cz - 8, cz + 8, (120, 80, 50), "Wood")
    box(targets, target_name, cx - 1.5, cx + 1.5, G + 4, G + 5.4, cz - 1, cz + 1, (60, 60, 65), "Metal")


def shelves(parent, x0, x1, z0, z1, rows, along_x=True):
    colors = [(200, 60, 60), (60, 140, 200), (230, 190, 60), (90, 180, 90)]
    for i in range(rows):
        if along_x:
            z = z0 + (z1 - z0) * (i + 0.5) / rows
            box(parent, "Shelf", x0, x1, G, G + 6, z - 1, z + 1, (150, 150, 155), "Metal")
            box(parent, "Goods", x0 + 0.5, x1 - 0.5, G + 6, G + 7, z - 0.8, z + 0.8, random.choice(colors))
        else:
            x = x0 + (x1 - x0) * (i + 0.5) / rows
            box(parent, "Shelf", x - 1, x + 1, G, G + 6, z0, z1, (150, 150, 155), "Metal")
            box(parent, "Goods", x - 0.8, x + 0.8, G + 6, G + 7, z0 + 0.5, z1 - 0.5, random.choice(colors))


def car(parent, cx, cz, color, police=False):
    """Simple parked car pointing along Z."""
    m = model(parent, "PoliceCar" if police else "Car")
    L, W = 14, 7
    box(m, "Body", cx - W / 2, cx + W / 2, G + 1.2, G + 3.6, cz - L / 2, cz + L / 2, color)
    box(m, "Cabin", cx - W / 2 + 0.6, cx + W / 2 - 0.6, G + 3.6, G + 6, cz - 3.5, cz + 2.5, (40, 50, 60), "Glass")
    for wx in (cx - W / 2 + 0.5, cx + W / 2 - 0.5):
        for wz in (cz - L / 2 + 3, cz + L / 2 - 3):
            part(m, "Wheel", (wx, G + 1.3, wz), (1.4, 2.6, 2.6), (25, 25, 25), shape=CYLINDER)
    if police:
        box(m, "LightRed", cx - 2, cx, G + 6, G + 6.6, cz - 1, cz, (255, 40, 40), "Neon")
        box(m, "LightBlue", cx, cx + 2, G + 6, G + 6.6, cz - 1, cz, (40, 90, 255), "Neon")


def tree(parent, x, z):
    m = model(parent, "Tree")
    box(m, "Trunk", x - 0.8, x + 0.8, G, G + 9, z - 0.8, z + 0.8, (110, 75, 45), "Wood")
    s = random.choice([9, 10, 11])
    part(m, "Leaves", (x, G + 9 + s / 2 - 1, z), (s, s, s), random.choice([(70, 130, 60), (60, 120, 55), (85, 145, 65)]),
         "Grass", shape=BALL)


def lamp(parent, x, z):
    m = model(parent, "StreetLamp")
    box(m, "Pole", x - 0.4, x + 0.4, G, G + 14, z - 0.4, z + 0.4, (60, 60, 65), "Metal")
    head = box(m, "Head", x - 1.2, x + 1.2, G + 14, G + 14.8, z - 1.2, z + 1.2, (255, 238, 200), "Neon")
    head.add(Node("PointLight", "Light", [
        ("float", "Range", 26), ("float", "Brightness", 1.4), ("Color3", "Color", (1, 0.92, 0.78)),
        ("bool", "Shadows", False),
    ]))


def bench(parent, x, z, along_x=True):
    m = model(parent, "Bench")
    if along_x:
        box(m, "Seat", x - 3, x + 3, G + 1.6, G + 2.1, z - 0.8, z + 0.8, (130, 90, 55), "WoodPlanks")
        box(m, "Back", x - 3, x + 3, G + 2.1, G + 4, z + 0.6, z + 0.9, (130, 90, 55), "WoodPlanks")
        for lx in (x - 2.6, x + 2.6):
            box(m, "Leg", lx - 0.2, lx + 0.2, G, G + 1.6, z - 0.6, z + 0.6, (50, 50, 50), "Metal")
    else:
        box(m, "Seat", x - 0.8, x + 0.8, G + 1.6, G + 2.1, z - 3, z + 3, (130, 90, 55), "WoodPlanks")
        box(m, "Back", x + 0.6, x + 0.9, G + 2.1, G + 4, z - 3, z + 3, (130, 90, 55), "WoodPlanks")
        for lz in (z - 2.6, z + 2.6):
            box(m, "Leg", x - 0.6, x + 0.6, G, G + 1.6, lz - 0.2, lz + 0.2, (50, 50, 50), "Metal")


def crate(parent, x, z, size=4, y=G):
    box(parent, "Crate", x - size / 2, x + size / 2, y, y + size, z - size / 2, z + size / 2, (150, 110, 65), "WoodPlanks")


CONTAINER_COLORS = [(180, 50, 40), (40, 90, 160), (50, 130, 70), (210, 140, 40), (120, 120, 125)]


def container(parent, x, z, level=0, along_x=True):
    y0 = G + level * 8.6
    if along_x:
        box(parent, "Container", x - 10, x + 10, y0, y0 + 8.5, z - 4, z + 4, random.choice(CONTAINER_COLORS), "Metal")
    else:
        box(parent, "Container", x - 4, x + 4, y0, y0 + 8.5, z - 10, z + 10, random.choice(CONTAINER_COLORS), "Metal")


def marker(markers, name, x, z, y=G + 0.5):
    part(markers, name, (x, y, z), (8, 1, 8), (255, 0, 255), transparency=1, collide=False,
         extra=[("bool", "CanQuery", False), ("bool", "CanTouch", False)])


# ---------------------------------------------------------------------------
# Build the map
# ---------------------------------------------------------------------------
def build_map():
    root = Node("Model", "Map")
    city = folder(root, "City")
    landmarks = folder(root, "Landmarks")
    harbor = folder(root, "Harbor")
    targets = folder(root, "Targets")
    interact = folder(root, "Interact")
    markers = folder(root, "Markers")
    signs = folder(root, "Signs")

    # Ground, water, map edges
    box(city, "Ground", MINX, MAXX, -2, 0, MINZ, MAXZ, GRASS, "Grass")
    box(harbor, "Water", MINX, MAXX, -6, -1.5, MAXZ, 400, (35, 105, 160), "SmoothPlastic", transparency=0.15)
    edge = dict(transparency=1, extra=[("bool", "CanQuery", False)])
    box(city, "EdgeWall", MINX - 2, MINX, -6, 120, MINZ, 400, (0, 0, 0), **edge)
    box(city, "EdgeWall", MAXX, MAXX + 2, -6, 120, MINZ, 400, (0, 0, 0), **edge)
    box(city, "EdgeWall", MINX, MAXX, -6, 120, MINZ - 2, MINZ, (0, 0, 0), **edge)
    box(city, "EdgeWall", MINX, MAXX, -6, 120, 400, 402, (0, 0, 0), **edge)

    # Roads with dashed center lines
    roads = folder(city, "Roads")
    for z in ZROADS:
        box(roads, "Road", MINX, MAXX, 0, 0.32, z - RW / 2, z + RW / 2, ASPHALT, "Asphalt")
        x = MINX
        while x < MAXX:
            if all(abs(x + 4 - r) > 18 for r in XROADS):
                box(roads, "Line", x, x + 8, 0.32, 0.36, z - 0.3, z + 0.3, (235, 200, 50))
            x += 16
    for xr in XROADS:
        box(roads, "Road", xr - RW / 2, xr + RW / 2, 0, 0.3, MINZ, MAXZ, ASPHALT, "Asphalt")
        z = MINZ
        while z < MAXZ:
            if all(abs(z + 4 - r) > 18 for r in ZROADS):
                box(roads, "Line", xr - 0.3, xr + 0.3, 0.3, 0.34, z, z + 8, (235, 200, 50))
            z += 16

    # Sidewalk slab under every block, and a lamp at each block corner
    blocks = folder(city, "Blocks")
    lamps = folder(city, "Lamps")
    for ix in range(len(BX)):
        for iz in range(len(BZ)):
            x0, x1, z0, z1 = block(ix, iz)
            box(blocks, "Sidewalk", x0, x1, 0, G, z0, z1, SIDEWALK, "Concrete")
            for lx, lz in ((x0 + 2.5, z0 + 2.5), (x1 - 2.5, z0 + 2.5), (x0 + 2.5, z1 - 2.5), (x1 - 2.5, z1 - 2.5)):
                if MINX + 5 < lx < MAXX - 5 and MINZ + 5 < lz < MAXZ - 5:
                    lamp(lamps, lx, lz)

    buildings = folder(city, "Buildings")

    # --- Prison (block 0,0) ------------------------------------------------
    prison = model(landmarks, "Prison")
    px0, px1, pz0, pz1 = -392, -262, -392, -222
    WALL = (150, 150, 145)
    WH, T = 22, 2
    gate_z = -307
    box(prison, "Yard", px0, px1, G, G + 0.1, pz0, pz1, (125, 125, 120), "Concrete")
    box(prison, "Wall", px0, px1, G, G + WH, pz0, pz0 + T, WALL, "Concrete")
    box(prison, "Wall", px0, px1, G, G + WH, pz1 - T, pz1, WALL, "Concrete")
    box(prison, "Wall", px0, px0 + T, G, G + WH, pz0 + T, pz1 - T, WALL, "Concrete")
    box(prison, "Wall", px1 - T, px1, G, G + WH, pz0 + T, gate_z - 7, WALL, "Concrete")
    box(prison, "Wall", px1 - T, px1, G, G + WH, gate_z + 7, pz1 - T, WALL, "Concrete")
    box(prison, "GateTop", px1 - T, px1, G + 16, G + WH, gate_z - 7, gate_z + 7, WALL, "Concrete")
    z = gate_z - 7
    while z < gate_z + 7:
        box(prison, "GateBar", px1 - 1.3, px1 - 0.7, G, G + 16, z, z + 0.6, (60, 60, 65), "Metal")
        z += 2
    # razor-wire strip on top of the walls
    box(prison, "Wire", px0, px1, G + WH, G + WH + 1, pz0, pz0 + 0.4, (90, 90, 90), "Metal")
    box(prison, "Wire", px0, px1, G + WH, G + WH + 1, pz1 - 0.4, pz1, (90, 90, 90), "Metal")
    # cell block along the north wall, barred fronts facing the yard
    cb_z0, cb_z1, cb_h = pz0 + T, -352, 16
    box(prison, "CellBlockRoof", px0 + T, px1 - T, G + cb_h, G + cb_h + 1, cb_z0, cb_z1, (110, 110, 110), "Concrete")
    n_cells = 7
    cw = (px1 - px0 - 2 * T) / n_cells
    for i in range(n_cells + 1):
        x = px0 + T + i * cw
        box(prison, "CellWall", x - 0.5, x + 0.5, G, G + cb_h, cb_z0, cb_z1, WALL, "Concrete")
    x = px0 + T
    while x < px1 - T:
        box(prison, "CellBar", x, x + 0.4, G, G + cb_h, cb_z1 - 0.4, cb_z1, (60, 60, 65), "Metal")
        x += 1.8
    for i in range(n_cells):
        x = px0 + T + (i + 0.5) * cw
        box(prison, "Bed", x - 2, x + 2, G, G + 2, cb_z0 + 2, cb_z0 + 9, (200, 200, 195))
    # yard: basketball court + benches
    box(prison, "Court", -350, -300, G + 0.1, G + 0.15, -330, -290, (170, 100, 60))
    box(prison, "Hoop", -351, -350, G, G + 10, -311, -309, (80, 80, 80), "Metal")
    box(prison, "Hoop", -300, -299, G, G + 10, -311, -309, (80, 80, 80), "Metal")
    for bz in (-270, -250):
        bench(prison, -370, bz)
        bench(prison, -290, bz)
    # watchtowers in the corners
    for tx, tz in ((px0 + 4, pz0 + 4), (px1 - 4, pz0 + 4), (px0 + 4, pz1 - 4), (px1 - 4, pz1 - 4)):
        for lx in (tx - 3, tx + 3):
            for lz in (tz - 3, tz + 3):
                box(prison, "TowerLeg", lx - 0.5, lx + 0.5, G, G + 26, lz - 0.5, lz + 0.5, (90, 90, 90), "Metal")
        box(prison, "TowerFloor", tx - 4, tx + 4, G + 26, G + 27, tz - 4, tz + 4, (120, 120, 120), "Metal")
        box(prison, "TowerRoof", tx - 4.5, tx + 4.5, G + 33, G + 34, tz - 4.5, tz + 4.5, (90, 90, 90), "Metal")
        for lx in (tx - 4, tx + 3.6):
            box(prison, "TowerPost", lx, lx + 0.4, G + 27, G + 33, tz - 4, tz - 3.6, (90, 90, 90), "Metal")
            box(prison, "TowerPost", lx, lx + 0.4, G + 27, G + 33, tz + 3.6, tz + 4, (90, 90, 90), "Metal")
    sign(signs, "HARBOR CITY PRISON", px1 + 0.4, G + 19, gate_z, "+x", 26, (60, 60, 70), height=4)
    # escape tunnel grate (robbery-style prompt is added by GameServer)
    box(interact, "EscapeTunnel", px0 + 12, px0 + 17, G + 0.1, G + 0.4, pz1 - 16, pz1 - 11, (40, 40, 40), "DiamondPlate")
    marker(markers, "Spawn_Prison", -325, -275)

    # outside the prison: release point (bus stop) and tunnel exit (manhole)
    box(landmarks, "BusStopRoof", -306, -294, G + 9, G + 9.5, -186, -180, (60, 110, 160), "Metal")
    box(landmarks, "BusStopBack", -306, -294, G, G + 9, -180.5, -180, (90, 130, 170), "Glass", transparency=0.4)
    bench(landmarks, -300, -182)
    part(landmarks, "Manhole", (-360, G + 0.05, -184), (0.2, 5, 5), (50, 50, 50), "DiamondPlate",
         shape=CYLINDER, rot=ROT_UP)
    marker(markers, "Spawn_Criminal", -300, -176)
    marker(markers, "EscapeExit", -360, -176)
    fill(buildings, -392, -260, -160, -20, 2, 2, 24, 60)

    # --- Police station (block 1,0) ---------------------------------------
    st = shop(landmarks, signs, "PoliceStation", -160, -330, 76, 56, 22, "+z", (210, 210, 220),
              sign_text="POLICE", sign_color=(30, 70, 170))
    for dx in (-25, -10, 10, 25):
        box(st, "Desk", -160 + dx - 3, -160 + dx + 3, G, G + 3, -340, -336, (90, 70, 50), "Wood")
    box(st, "Stripe", -198, -122, G + 12, G + 13.5, -302, -301.6, (30, 70, 170))
    for i, x in enumerate((-205, -190, -130, -115)):
        car(landmarks, x, -255, (240, 240, 245), police=True)
    box(landmarks, "FlagPole", -201, -200, G, G + 30, -290, -289, (200, 200, 200), "Metal")
    box(landmarks, "Flag", -200, -192, G + 24, G + 29, -289.6, -289.4, (30, 70, 170))
    marker(markers, "Spawn_Police", -160, -280)

    # --- Bank (block 2,1) ---------------------------------------------------
    bank = shop(landmarks, signs, "Bank", 0, -100, 84, 70, 30, "+z", (230, 225, 210), "Concrete",
                sign_text="HARBOR BANK", sign_color=(150, 120, 40))
    for x in range(-35, 36, 14):
        cylinder_up(bank, "Column", x, -60, G + 1, 25, 3.2, (240, 236, 225), "Concrete")
    box(bank, "Portico", -42, 42, G + 26, G + 28, -66, -55, (230, 225, 210), "Concrete")
    box(bank, "Steps", -42, 42, G, G + 1, -65, -55, (215, 210, 200), "Concrete")
    box(bank, "TellerCounter", -30, 30, G, G + 4, -95, -92, (120, 80, 50), "Wood")
    box(bank, "Vault", -16, 16, G, G + 16, -134, -122, (120, 120, 128), "Metal")
    box(targets, "Bank", -6, 6, G + 2, G + 14, -122, -121, (190, 165, 90), "DiamondPlate")
    fill(buildings, -62, 62, -182, -146, 3, 1, 30, 60)

    # --- Jewelry store (block 3,1) ------------------------------------------
    jw = shop(landmarks, signs, "JewelryStore", 160, -45, 56, 34, 16, "+z", (40, 40, 48), "SmoothPlastic",
              sign_text="DIAMOND & CO.", sign_color=(120, 30, 90), floor=(235, 235, 240))
    for cx in (138, 182):
        for cz in (-55, -42):
            box(jw, "CaseBase", cx - 3, cx + 3, G, G + 3, cz - 2, cz + 2, (230, 230, 235))
            box(jw, "CaseGlass", cx - 3, cx + 3, G + 3, G + 5.5, cz - 2, cz + 2, (200, 230, 255), "Glass", transparency=0.6)
            box(jw, "Gem", cx - 0.5, cx + 0.5, G + 3, G + 4, cz - 0.5, cz + 0.5, (120, 220, 255), "Neon")
    box(targets, "Jewelry", 156, 164, G, G + 3.2, -52, -44, (212, 175, 55))
    box(jw, "CaseGlass", 156, 164, G + 3.2, G + 6, -52, -44, (200, 230, 255), "Glass", transparency=0.6)
    box(jw, "Gem", 159, 161, G + 3.2, G + 4.6, -49, -47, (255, 60, 120), "Neon")
    fill(buildings, 98, 222, -182, -76, 2, 1, 40, 84)

    # --- Corner store (block 1,2) -------------------------------------------
    sa = shop(landmarks, signs, "CornerStore", -160, 40, 44, 30, 14, "-z", (200, 90, 60), "Brick",
              sign_text="CORNER STORE", sign_color=(180, 40, 40))
    counter_with_register(sa, targets, "StoreA", -170, 33)
    shelves(sa, -158, -142, 32, 52, 3, along_x=False)
    fill(buildings, -222, -98, 72, 182, 2, 2, 24, 60)

    # --- Gas station (block 3,2) --------------------------------------------
    gas = model(landmarks, "GasStation")
    box(gas, "Canopy", 130, 190, G + 14, G + 15.5, 30, 70, (245, 245, 245))
    box(gas, "CanopyTrim", 129.8, 190.2, G + 14.4, G + 15.1, 29.8, 70.2, (220, 40, 40), "Neon")
    for cx, cz in ((133, 33), (187, 33), (133, 67), (187, 67)):
        box(gas, "Pillar", cx - 0.8, cx + 0.8, G, G + 14, cz - 0.8, cz + 0.8, (230, 230, 230))
    for x in (142, 160, 178):
        box(gas, "Island", x - 3, x + 3, G, G + 0.5, 42, 58, (200, 200, 200), "Concrete")
        box(gas, "Pump", x - 1.2, x + 1.2, G + 0.5, G + 6, 48, 52, (220, 40, 40))
    car(gas, 150, 50, (40, 120, 200))
    kiosk = shop(gas, signs, "GasKiosk", 160, 115, 40, 26, 13, "-z", (240, 240, 240), "SmoothPlastic",
                 sign_text="FUEL & SNACKS", sign_color=(200, 40, 40))
    counter_with_register(kiosk, targets, "GasStation", 150, 109)
    shelves(kiosk, 158, 176, 110, 124, 3, along_x=True)
    fill(buildings, 98, 222, 144, 182, 2, 1, 24, 44)

    # --- Mini mart (block 4,0) ----------------------------------------------
    sb = shop(landmarks, signs, "MiniMart", 326, -245, 44, 30, 14, "+z", (70, 140, 90), "Brick",
              sign_text="MINI MART", sign_color=(30, 120, 60))
    counter_with_register(sb, targets, "StoreB", 316, -238)
    shelves(sb, 330, 344, -256, -236, 3, along_x=False)
    fill(buildings, 258, 394, -394, -276, 2, 1, 30, 70)

    # --- Park and spawn (block 2,2) -----------------------------------------
    park = model(landmarks, "Park")
    box(park, "Lawn", -62, 62, G, G + 0.1, 18, 182, GRASS, "Grass")
    box(park, "Path", -4, 4, G + 0.1, G + 0.15, 18, 182, (205, 195, 170), "Concrete")
    box(park, "Path", -62, 62, G + 0.1, G + 0.15, 96, 104, (205, 195, 170), "Concrete")
    cylinder_up(park, "FountainBasin", 0, 100, G + 0.15, 1.6, 24, (190, 190, 195), "Concrete")
    cylinder_up(park, "FountainWater", 0, 100, G + 0.15, 1.8, 21, (70, 150, 220), "SmoothPlastic", transparency=0.2)
    cylinder_up(park, "FountainColumn", 0, 100, G + 0.15, 7, 2.5, (200, 200, 205), "Concrete")
    cylinder_up(park, "FountainTop", 0, 100, G + 7, 0.8, 7, (200, 200, 205), "Concrete")
    for tx in (-50, -34, -18, 18, 34, 50):
        for tz in (30, 66, 134, 170):
            tree(park, tx + random.uniform(-3, 3), tz + random.uniform(-3, 3))
    for bx in (-24, 24):
        bench(park, bx, 92)
        bench(park, bx, 108)
    part(landmarks, "SpawnLocation", (0, G + 0.65, 150), (12, 1, 12), (230, 230, 235),
         cls="SpawnLocation", extra=[("bool", "Neutral", True), ("bool", "AllowTeamChangeOnTouch", False),
                                     ("int", "Duration", 0)])
    for px in (-14, 14):
        box(park, "SignPost", px - 0.5, px + 0.5, G, G + 12, 29.5, 30.5, (60, 60, 65), "Metal")
    sign(signs, "WELCOME TO HARBOR CITY", 0, G + 10, 31, "+z", 30, (30, 40, 60), height=5)
    sign(signs, "ROB STORES - STASH LOOT AT THE HARBOR - DODGE THE COPS", 0, G + 5.5, 31, "+z", 30, (150, 40, 40), height=3)

    # --- Hideout warehouse (block 4,3) --------------------------------------
    ho = shop(landmarks, signs, "Hideout", 326, 256, 76, 60, 22, "-z", (110, 100, 90), "Metal",
              sign_text="OLD WAREHOUSE", sign_color=(70, 60, 50), floor=(90, 85, 80))
    box(ho, "StashTable", 316, 336, G, G + 3.5, 268, 276, (80, 55, 35), "Wood")
    box(interact, "LootDrop", 318, 334, G + 3.5, G + 4, 269, 275, (60, 220, 90), "Neon")
    box(interact, "SpeedShop", 348, 354, G, G + 5, 240, 246, (40, 140, 255), "Neon")
    for cx, cz in ((294, 280), (298, 280), (294, 276), (358, 280), (358, 276), (296, 240)):
        crate(ho, cx, cz)
    crate(ho, 296, 278, 4, G + 4)
    box(ho, "Couch", 300, 312, G, G + 3, 262, 266, (120, 40, 40))
    box(ho, "Rug", 298, 316, G + 0.2, G + 0.3, 250, 262, (140, 60, 50))

    # --- Harbor blocks (row 3, columns 0-3): containers, warehouse, crane ---
    hx0, hx1, hz0, hz1 = block(0, 3)
    shop(harbor, signs, "Warehouse", -326, 256, 100, 56, 20, "-z", (150, 130, 100), "Metal")
    for ix in (1, 2, 3):
        x0, x1, z0, z1 = block(ix, 3)
        for row_z in (228, 248, 268):
            x = x0 + 16
            while x + 10 < x1 - 6:
                levels = random.randint(1, 3)
                for lv in range(levels):
                    container(harbor, x, row_z, lv)
                x += 24
    # crane on the quay
    crane = model(harbor, "Crane")
    for lx in (-10, 10):
        for lz in (284, 296):
            box(crane, "Leg", lx - 1, lx + 1, G, G + 40, lz - 1, lz + 1, (230, 180, 40), "Metal")
    box(crane, "Beam", -12, 12, G + 40, G + 43, 280, 350, (230, 180, 40), "Metal")
    box(crane, "Cabin", -4, 4, G + 34, G + 40, 300, 306, (60, 60, 65), "Metal")
    # docks and boats
    for dx in (-300, -150, 150, 300):
        box(harbor, "Dock", dx - 7, dx + 7, G - 1, G, MAXZ, MAXZ + 50, (130, 95, 60), "WoodPlanks")
        for pz in (MAXZ + 10, MAXZ + 30, MAXZ + 48):
            for px in (dx - 6, dx + 6):
                box(harbor, "Piling", px - 0.7, px + 0.7, -6, G - 1, pz - 0.7, pz + 0.7, (100, 75, 50), "Wood")
        bx = dx + 16
        box(harbor, "BoatHull", bx - 5, bx + 5, -2.5, 1.5, MAXZ + 14, MAXZ + 40, (240, 240, 240))
        box(harbor, "BoatCabin", bx - 3.5, bx + 3.5, 1.5, 6, MAXZ + 22, MAXZ + 32, (40, 70, 120))

    # --- Generic downtown blocks --------------------------------------------
    for ix, iz in ((2, 0), (3, 0), (1, 1), (4, 1), (0, 2), (4, 2)):
        x0, x1, z0, z1 = block(ix, iz)
        fill(buildings, x0 + 8, x1 - 8, z0 + 8, z1 - 8, 2, 2, 28, 90)

    return root


# ---------------------------------------------------------------------------
# Place file
# ---------------------------------------------------------------------------
def script(cls, name, path):
    return Node(cls, name, [("ProtectedString", "Source", path.read_text(encoding="utf-8"))])


def build_place():
    workspace = Node("Workspace", "Workspace")
    workspace.add(build_map())

    replicated = Node("ReplicatedStorage", "ReplicatedStorage")
    replicated.add(script("ModuleScript", "Config", SRC / "ReplicatedStorage" / "Config.lua"))

    server = Node("ServerScriptService", "ServerScriptService")
    server.add(script("Script", "GameServer", SRC / "ServerScriptService" / "GameServer.server.lua"))
    server.add(script("Script", "MapSetup", SRC / "ServerScriptService" / "MapSetup.server.lua"))

    starter_player = Node("StarterPlayer", "StarterPlayer")
    sps = starter_player.add(Node("StarterPlayerScripts", "StarterPlayerScripts"))
    sps.add(script("LocalScript", "HUD", SRC / "StarterPlayerScripts" / "HUD.client.lua"))

    roots = [workspace, Node("Lighting", "Lighting"), replicated, server, starter_player,
             Node("StarterGui", "StarterGui"), Node("Teams", "Teams")]
    total = write_place(roots, OUT)
    print(f"Wrote {OUT.name}: {total} instances, {PART_COUNT} parts")


def render_preview():
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print("Pillow not installed; skipping preview")
        return
    S = 1.5
    W, H = int((MAXX - MINX) * S), int((400 - MINZ) * S)
    img = Image.new("RGB", (W, H), (35, 105, 160))
    d = ImageDraw.Draw(img)

    def px(x, z):
        return (x - MINX) * S, (z - MINZ) * S

    for x0, z0, x1, z1, top, color, tr, shape in sorted(PREVIEW_RECTS, key=lambda r: r[4]):
        shade = min(1.0, 0.75 + top / 160)
        c = tuple(min(255, int(v * shade)) for v in color)
        if tr > 0:
            c = tuple(int(v * (1 - tr) + b * tr) for v, b in zip(c, (110, 110, 110)))
        a, b = px(x0, z0), px(x1, z1)
        if b[0] - a[0] < 0.5 or b[1] - a[1] < 0.5:
            continue
        if shape == BALL:
            d.ellipse([a, b], fill=c)
        else:
            d.rectangle([a, b], fill=c)
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 20)
    except OSError:
        font = ImageFont.load_default()
    labels = [("PRISON", -326, -307), ("POLICE", -160, -300), ("BANK", 0, -100),
              ("JEWELRY", 160, -45), ("CORNER STORE", -160, 40), ("GAS STATION", 160, 80),
              ("MINI MART", 326, -245), ("PARK / SPAWN", 0, 100), ("HIDEOUT", 326, 256),
              ("HARBOR", -60, 345), ("TUNNEL EXIT", -350, -170)]
    for text, x, z in labels:
        cx, cz = px(x, z)
        bbox = d.textbbox((0, 0), text, font=font)
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        d.rectangle([cx - w / 2 - 6, cz - h / 2 - 5, cx + w / 2 + 6, cz + h / 2 + 7], fill=(20, 22, 30))
        d.text((cx - w / 2, cz - h / 2), text, fill=(255, 220, 90), font=font)
    img.save(PREVIEW)
    print(f"Wrote {PREVIEW.name}")


if __name__ == "__main__":
    build_place()
    render_preview()
