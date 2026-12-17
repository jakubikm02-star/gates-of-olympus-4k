"""
Parkizmus – 3D fóliový booster balíček (ULT-47).
Headless: blender -b --factory-startup --python scripts/build-pack-glb.py -- public/models/booster-pack.glb

Súradnice v Blenderi: X = šírka, Z = výška, -Y = predná strana (v glTF +Z, smerom ku kamere).
Výstup: PackBody (telo + spodný vlnitý zvar), TearStrip (horný odtrhávací prúžok + horný zvar,
pivot na šve), InnerGlow (svietiace vnútro v ústí po roztrhnutí).
"""
import bpy, bmesh, math, sys, os
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models/booster-pack.glb")

W, H = 2.0, 3.2           # šírka, výška balíčka
T = 0.17                  # max. polovičná hrúbka vankúšika
CH = 0.2                  # výška zvaru
C = 0.012                 # polovičná hrúbka zvaru
SEAM = H / 2 - CH - 0.26  # výška švu odtrhávacieho prúžku
NX, NXC = 18, 32          # segmenty telo / zvar

bpy.ops.wm.read_factory_settings(use_empty=True)

def f_side(u):
    u = min(1.0, abs(u))
    return (1.0 - u ** 6) ** 0.42

def pillow(x, z):
    lo, hi = -H / 2 + CH, H / 2 - CH
    v = (z - (lo + hi) / 2) / ((hi - lo) / 2)
    g = (1.0 - min(1.0, abs(v)) ** 5) ** 0.5
    return (C + (T - C) * g) * f_side(x / (W / 2))

def uv_of(x, z, back):
    u = x / W + 0.5
    return ((1.0 - u) if back else u, z / H + 0.5)

def shell_grid(xs, zs, depth_fn, origin_z=0.0):
    """Predná a zadná plocha z mriežky; vrcholy na bokoch sa neskôr zlúčia."""
    verts, faces, uvs, mats = [], [], [], []
    nx, nz = len(xs), len(zs)
    for side, sgn in ((0, -1.0), (1, 1.0)):
        base = len(verts)
        for j in range(nz):
            for i in range(nx):
                x, z = xs[i], zs[j]
                verts.append((x, sgn * depth_fn(x, z, i, j), z - origin_z))
        for j in range(nz - 1):
            for i in range(nx - 1):
                a = base + j * nx + i
                q = (a, a + 1, a + nx + 1, a + nx)
                if side == 1:
                    q = q[::-1]
                faces.append(q)
                uvs.append([uv_of(xs[ii], zs[jj], side == 1) for ii, jj in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))][:: (1 if side == 0 else -1)])
                mats.append(side)
    return verts, faces, uvs, mats

def lin(a, b, n):
    return [a + (b - a) * k / n for k in range(n + 1)]

def crimp_depth(outer_row):
    def d(x, z, i, j):
        if j == outer_row:
            return 0.0
        ridge = 0.55 + 0.45 * abs(math.cos(i * math.pi / 2))  # vlnité drážky zvaru
        return C * ridge * f_side(x / (W / 2)) * (0.75 if abs(j - outer_row) == 1 else 1.0)
    return d

def build(name, parts, origin_z=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    for verts, faces, uvs, mats in parts:
        bv = [bm.verts.new(v) for v in verts]
        for q, uvq, m in zip(faces, uvs, mats):
            try:
                f = bm.faces.new([bv[k] for k in q])
            except ValueError:
                continue
            f.material_index = m
            f.smooth = True
            for loop, uv in zip(f.loops, uvq):
                loop[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # odstráň degenerované plochy (okraje s nulovou hrúbkou)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = (0, 0, origin_z)
    bpy.context.collection.objects.link(ob)
    return ob

# ---------- Telo + spodný zvar ----------
xs = lin(-W / 2, W / 2, NX)
xc = lin(-W / 2, W / 2, NXC)
zb = lin(-H / 2 + CH, SEAM, 18)
body = shell_grid(xs, zb, lambda x, z, i, j: pillow(x, z))
# spodný vlnitý zvar: vonkajší okraj zúbkovaný
zc_bot = [-H / 2, -H / 2 + CH * 0.35, -H / 2 + CH * 0.75, -H / 2 + CH]
def zig_bot(z, i, j):
    return z + (0.018 if (j == 0 and i % 2) else 0.0)
cb_v, cb_f, cb_uv, cb_m = shell_grid(xc, zc_bot, crimp_depth(0))
cb_v = [(x, y, zig_bot(z, k % len(xc), (k % (len(xc) * len(zc_bot))) // len(xc))) for k, (x, y, z) in enumerate(cb_v)]
bot_crimp = (cb_v, cb_f, cb_uv, cb_m)
# prechod zvaru do vankúšika: posledný rad zvaru musí sedieť na hrúbke C
pack_body = build("PackBody", [body, bot_crimp])

# ---------- Odtrhávací prúžok (pivot na šve) ----------
zt = lin(SEAM, H / 2 - CH, 4)
strip = shell_grid(xs, zt, lambda x, z, i, j: pillow(x, z), origin_z=SEAM)
zc_top = [H / 2 - CH, H / 2 - CH * 0.75, H / 2 - CH * 0.35, H / 2]
nr = len(zc_top) - 1
ct_v, ct_f, ct_uv, ct_m = shell_grid(xc, zc_top, crimp_depth(nr), origin_z=SEAM)
ct_v = [(x, y, z - (0.018 if ((k % (len(xc) * len(zc_top))) // len(xc) == nr and (k % len(xc)) % 2) else 0.0)) for k, (x, y, z) in enumerate(ct_v)]
tear = build("TearStrip", [strip, (ct_v, ct_f, ct_uv, ct_m)], origin_z=SEAM)

# ---------- Svietiace vnútro (elipsa v ústí) ----------
gm = bpy.data.meshes.new("InnerGlow")
bm = bmesh.new()
uvl = bm.loops.layers.uv.new("UVMap")
segs = 16
center = bm.verts.new((0, 0, -0.02))
ring = []
for k in range(segs):
    a = 2 * math.pi * k / segs
    x = math.cos(a) * W * 0.47
    ring.append(bm.verts.new((x, math.sin(a) * pillow(x, SEAM) * 0.92, -0.02)))
for k in range(segs):
    f = bm.faces.new((center, ring[k], ring[(k + 1) % segs]))
    for loop in f.loops:
        co = loop.vert.co
        loop[uvl].uv = (co.x / W + 0.5, co.y / (2 * T) + 0.5)
bm.to_mesh(gm)
bm.free()
glow = bpy.data.objects.new("InnerGlow", gm)
glow.location = (0, 0, SEAM)
bpy.context.collection.objects.link(glow)

# ---------- Pokrčená normal mapa (procedurálne, numpy) ----------
N = 256
rng = np.random.default_rng(47)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
hgt = np.zeros((N, N), np.float32)
for _ in range(70):  # náhodné záhyby fólie
    a = rng.uniform(0, math.pi)
    nx_, ny_ = math.cos(a), math.sin(a)
    off = rng.uniform(-0.2, 1.2)
    d = (xx * nx_ + yy * ny_ - off)
    d = d - np.round(d)  # bezšvové opakovanie
    w = rng.uniform(0.004, 0.02)
    hgt += rng.uniform(0.3, 1.0) * np.exp(-(d / w) ** 2) * (1 if rng.random() < 0.6 else -1)
for s, amp in ((8, 0.25), (16, 0.12)):
    g = rng.standard_normal((s, s)).astype(np.float32)
    ix = (xx * s).astype(int) % s
    iy = (yy * s).astype(int) % s
    hgt += amp * g[iy, ix]
k = np.ones(5, np.float32) / 5
for _ in range(2):
    hgt = (np.roll(hgt, 1, 0) + hgt + np.roll(hgt, -1, 0)) / 3
    hgt = (np.roll(hgt, 1, 1) + hgt + np.roll(hgt, -1, 1)) / 3
dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 1.6
dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 1.6
nz = np.ones_like(dx)
ln = np.sqrt(dx * dx + dy * dy + nz * nz)
nmap = np.stack([(-dx / ln) * 0.5 + 0.5, (-dy / ln) * 0.5 + 0.5, (nz / ln) * 0.5 + 0.5, np.ones_like(dx)], -1)
img = bpy.data.images.new("FoilCrinkleNormal", N, N, alpha=False)
img.colorspace_settings.name = "Non-Color"
img.pixels.foreach_set(nmap.astype(np.float32).ravel())
img.filepath_raw = "/tmp/foil-crinkle-normal.png"
img.file_format = "PNG"
img.save()
img.pack()

def foil_mat(name, color, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = color
    p.inputs["Metallic"].default_value = 1.0
    p.inputs["Roughness"].default_value = rough
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.55
    nt.links.new(tex.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
    return m

front = foil_mat("FoilFront", (0.92, 0.92, 0.95, 1), 0.24)
back = foil_mat("FoilBack", (0.78, 0.78, 0.82, 1), 0.3)
for ob in (pack_body, tear):
    ob.data.materials.append(front)
    ob.data.materials.append(back)

gmat = bpy.data.materials.new("InnerGlow")
gmat.use_nodes = True
p = gmat.node_tree.nodes["Principled BSDF"]
p.inputs["Base Color"].default_value = (1.0, 0.86, 0.45, 1)
p.inputs["Emission Color"].default_value = (1.0, 0.86, 0.45, 1)
p.inputs["Emission Strength"].default_value = 6.0
glow.data.materials.append(gmat)

tris = 0
for ob in (pack_body, tear, glow):
    tris += sum(len(pl.vertices) - 2 for pl in ob.data.polygons)
print("PACK_TRIS", tris)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=False, export_apply=True,
                          export_normals=True, export_materials="EXPORT",
                          export_image_format="AUTO", export_yup=True, export_animations=False)
print("PACK_GLB", OUT, os.path.getsize(OUT))
