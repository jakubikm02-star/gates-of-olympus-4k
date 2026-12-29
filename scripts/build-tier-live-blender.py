"""ULT-187: 3D sprite pre živé bonusové pozadia. Blender vyrenderuje otáčajúci sa brúsený kryštál
(16 snímok, bezšvová otočka) do jedného pásu public/tier-bg/live/shard.webp. Biela/sivá, farbu dáva tier.
Spustenie: blender -b --python scripts/build-tier-live-blender.py -- <tmp dir>
"""
import bpy, bmesh, math, sys, os

out = sys.argv[sys.argv.index("--") + 1]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples = 24
sc.cycles.use_denoising = False
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 128
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.25, 0.25, 1)

bm = bmesh.new()
N = 6
top = [bm.verts.new((0.42 * math.cos(i * math.tau / N), 0.42 * math.sin(i * math.tau / N), 0.55)) for i in range(N)]
bot = [bm.verts.new((0.42 * math.cos(i * math.tau / N), 0.42 * math.sin(i * math.tau / N), -0.55)) for i in range(N)]
a = bm.verts.new((0, 0, 1.25)); b = bm.verts.new((0, 0, -1.25))
for i in range(N):
    j = (i + 1) % N
    bm.faces.new((top[i], bot[i], bot[j], top[j])); bm.faces.new((a, top[i], top[j])); bm.faces.new((b, bot[j], bot[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("c"); bm.to_mesh(me)
ob = bpy.data.objects.new("c", me); sc.collection.objects.link(ob)
bev = ob.modifiers.new("b", "BEVEL"); bev.width = 0.04; bev.segments = 2
m = bpy.data.materials.new("m"); m.use_nodes = True
p = m.node_tree.nodes["Principled BSDF"]
p.inputs["Base Color"].default_value = (0.9, 0.9, 0.9, 1)
p.inputs["Metallic"].default_value = 0.6
p.inputs["Roughness"].default_value = 0.22
me.materials.append(m)
piv = bpy.data.objects.new("p", None); sc.collection.objects.link(piv); ob.parent = piv
piv.rotation_euler = (0.35, 0.4, 0)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.9
cam.location = (0, -6, 0); cam.rotation_euler = (math.pi / 2, 0, 0); sc.camera = cam
for loc, e in (((3, -4, 3), 900), ((-4, -2, -1), 250), ((0, 3, 4), 600)):
    L = bpy.data.lights.new("l", "AREA"); L.energy = e; L.size = 3
    lo = bpy.data.objects.new("l", L); sc.collection.objects.link(lo); lo.location = loc
    c = lo.constraints.new("TRACK_TO"); c.target = piv
F = 16
for i in range(F):
    ob.rotation_euler = (0, 0, i * (math.tau / N) / F)
    sc.render.filepath = os.path.join(out, f"s{i:02d}.png")
    bpy.ops.render.render(write_still=True)
