"""
Parkizmus – DAŇOVÝ ÚRAD: fyzická LED vyvolávacia tabuľa (ULT-51), podľa fotky úradnej tabule.
Headless: blender -b --factory-startup --python scripts/build-tax-board-blender.py -- public/slot/tax-board.webp

Tmavá eloxovaná hliníková hlavička s bielym pätkovým nápisom, pod ňou dva čierne LED moduly
(skosené puzdro, lesklý akrylový štít, špára medzi modulmi), mäkký tieň na stenu (shadow catcher),
priehľadné pozadie. Čísla na moduloch kreslí hra živo (TaxBoard.tsx, bodová LED maska 5×7),
preto sú štíty v renderi zhasnuté. Rozmery nižšie musia sedieť s TAX_BOARD v src/lib/slot/tax-board.ts.

Súradnice: X = šírka, Z = výška, -Y = predná strana (ku kamere).
"""
import bpy, math, sys, os, json

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/slot/tax-board.webp")
SAMPLES = int(os.environ.get("TAX_BOARD_SAMPLES", "256"))

W = 1.00          # šírka tabule
HH = 0.15         # výška hlavičky
MH = 0.19         # výška jedného LED modulu
G = 0.008         # špára medzi dielmi
ROWS = 2
TOTAL = HH + ROWS * (G + MH)
TOP = TOTAL / 2
INSET = 0.018     # rám modulu okolo akrylového štítu
MARGIN = {"l": 0.05, "r": 0.05, "t": 0.03, "b": 0.11}
RES_X = 1600
FRAME_W = W + MARGIN["l"] + MARGIN["r"]
FRAME_H = TOTAL + MARGIN["t"] + MARGIN["b"]
RES_Y = round(RES_X * FRAME_H / FRAME_W)
SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, base, metal=0.0, rough=0.5, coat=0.0, coat_rough=0.05, spec=0.5, brushed=False, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*base, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    p.inputs["Specular IOR Level"].default_value = spec
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_rough
    if emit:
        p.inputs["Emission Color"].default_value = (*emit[0], 1)
        p.inputs["Emission Strength"].default_value = emit[1]
    if brushed:
        # eloxovaný hliník: jemné pozdĺžne brúsenie (šum natiahnutý v osi X) do drsnosti
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (3.0, 260.0, 260.0)
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 6.0
        nz.inputs["Detail"].default_value = 8.0
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = rough - 0.08
        mr.inputs["To Max"].default_value = rough + 0.1
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], p.inputs["Roughness"])
    return m


M_ALU = mat("AnodizedAlu", (0.03, 0.031, 0.034), metal=0.85, rough=0.34, brushed=True)
M_BODY = mat("ModuleBody", (0.006, 0.006, 0.007), rough=0.34, spec=0.5)
M_LENS = mat("AcrylicLens", (0.003, 0.002, 0.003), rough=0.16, coat=0.7, coat_rough=0.04, spec=0.6)
M_SEAM = mat("Seam", (0.002, 0.002, 0.002), rough=0.8)
M_PAINT = mat("WhitePaint", (0.80, 0.80, 0.78), rough=0.55)
M_TAG = mat("TagPrint", (0.05, 0.05, 0.052), rough=0.5)


def box(name, cx, cz, w, h, y0, y1, m, bevel=0.0, seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, (y0 + y1) / 2, cz))
    o = bpy.context.object
    o.name = name
    o.scale = (w, y1 - y0, h)
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = seg
        b.limit_method = "ANGLE"
        o.modifiers.new("wn", "WEIGHTED_NORMAL")
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o


def text(body, x, z, y, size, m, align="LEFT", font=SERIF, spacing=1.0):
    bpy.ops.object.text_add(location=(x, y, z), rotation=(math.radians(90), 0, 0))
    t = bpy.context.object
    t.data.body = body
    t.data.font = bpy.data.fonts.load(font, check_existing=True)
    t.data.size = size
    t.data.extrude = 0.0004
    t.data.align_x = align
    t.data.space_character = spacing
    t.data.materials.append(m)
    return t


# --- hlavička: tmavosivý eloxovaný profil so skosením ---
zh = TOP - HH / 2
box("Header", 0, zh, W, HH, -0.05, 0.0, M_ALU, bevel=0.007, seg=5)
# zadná lišta (nosný profil), aby bok tabule pôsobil hlbšie
box("Rail", 0, 0, W - 0.03, TOTAL - 0.02, -0.012, 0.0, M_SEAM)

# nápis hlavičky v štýle úradnej tabule (dva stĺpce, dva riadky)
ty = -0.0506
fs = 0.040
lx, rx = -W / 2 + 0.035, 0.08
text("DAŇOVÝ ÚRAD", lx, zh + 0.012, ty, fs, M_PAINT)
text("PORADOVÉ ČÍSLO", lx, zh - 0.045, ty, fs, M_PAINT)
text("ZOSTÁVA", rx, zh + 0.012, ty, fs, M_PAINT)
text("SPINOV", rx, zh - 0.045, ty, fs, M_PAINT)

# --- LED moduly ---
windows = []
z = TOP - HH
for i in range(ROWS):
    z -= G
    zc = z - MH / 2
    box(f"SeamBack{i}", 0, z + G / 2, W - 0.01, G + 0.004, -0.03, -0.001, M_SEAM)
    box(f"Module{i}", 0, zc, W, MH, -0.06, 0.0, M_BODY, bevel=0.009, seg=5)
    lw, lh = W - 2 * INSET, MH - 2 * INSET
    box(f"Lens{i}", 0, zc, lw, lh, -0.0612, -0.055, M_LENS, bevel=0.0025, seg=3)
    # drobný štítok výrobcu vpravo dole (ako na fotke)
    text("parkizmus", W / 2 - INSET - 0.004, zc - MH / 2 + 0.0045, -0.0601, 0.0105, M_TAG, align="RIGHT")
    windows.append({"x": INSET / W, "y": (TOP - (zc + lh / 2)) / TOTAL, "w": lw / W, "h": lh / TOTAL})
    z -= MH

# --- stena za tabuľou: zachytí len tieň (priehľadné pozadie) ---
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0.0015, 0), rotation=(math.radians(90), 0, 0))
wall = bpy.context.object
wall.is_shadow_catcher = True

# --- svetlá: stropný svetelný panel ako na fotke + jemný výplň ---
def area(name, loc, aim, size, sy, power, shadow=True):
    from mathutils import Vector
    bpy.ops.object.light_add(type="AREA", location=loc)
    l = bpy.context.object
    l.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    l.name = name
    l.data.shape = "RECTANGLE"
    l.data.size = size
    l.data.size_y = sy
    l.data.energy = power
    l.data.use_shadow = shadow
    return l

# jediné svetlo, ktoré vrhá tieň na stenu: veľký mäkký panel spredu zhora -> krátky jemný tieň pod tabuľou
area("Ceiling", (0.0, -1.5, 1.3), (0, 0, 0), 2.6, 1.2, 120)
area("Fill", (-1.4, -1.6, 0.1), (0, 0, 0), 1.4, 1.4, 14, shadow=False)
area("Kicker", (1.1, -0.35, 0.7), (0.3, 0, 0.1), 0.4, 0.4, 18, shadow=False)

# odraz okolia na akryle: neviditeľná svietiaca plocha vpredu hore (strop kancelárie)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0.25, -1.6, 1.0), rotation=(math.radians(-55), 0, 0))
ref = bpy.context.object
ref.scale = (2.4, 0.5, 1)
ref.data.materials.append(mat("CeilingGlow", (0, 0, 0), emit=((1.0, 0.98, 0.95), 2.2)))
ref.visible_camera = False
ref.visible_shadow = False

# šikmý odlesk okna/stropného svetla na akrylových štítoch (ortografická kamera vidí odraz rovno za sebou)
bpy.ops.mesh.primitive_plane_add(size=1, location=(-0.12, -2.2, -0.02), rotation=(math.radians(90), math.radians(-28), 0))
sheen = bpy.context.object
sheen.scale = (0.1, 1.6, 1)
sheen.data.materials.append(mat("Sheen", (0, 0, 0), emit=((0.9, 0.92, 1.0), 0.3)))
sheen.visible_camera = False
sheen.visible_shadow = False
sheen.visible_diffuse = False

world = bpy.data.worlds.new("Office")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.035, 0.036, 0.04, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
scene.world = world

# --- kamera: ortografická, presne na tabuľu (živé LED čísla potom sedia na štítoch) ---
bpy.ops.object.camera_add(location=(0, -3, TOP + MARGIN["t"] - FRAME_H / 2), rotation=(math.radians(90), 0, 0))
cam = bpy.context.object
cam.data.type = "ORTHO"
cam.data.ortho_scale = FRAME_W
cam.location.x = (MARGIN["r"] - MARGIN["l"]) / 2
scene.camera = cam

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = False  # box build has no OpenImageDenoise: more samples instead
scene.render.film_transparent = True
scene.render.resolution_x = RES_X
scene.render.resolution_y = RES_Y
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "16"
png = os.path.splitext(OUT)[0] + ".render.png"
scene.render.filepath = png
bpy.ops.render.render(write_still=True)

blend = os.environ.get("TAX_BOARD_BLEND")
if blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))

layout = {
    "res": [RES_X, RES_Y],
    "aspect": W / TOTAL,
    "bleed": {k: v / (W if k in "lr" else TOTAL) for k, v in MARGIN.items()},
    "header": HH / TOTAL,
    "windows": windows,
}
print("TAX_BOARD_LAYOUT " + json.dumps(layout))
print("TAX_BOARD_PNG " + png)
