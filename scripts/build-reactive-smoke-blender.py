"""Build volumetric 3D reactive smoke assets for Parkizmus (4KA TV BedVisualizer) in Blender 4.3.2.

Renders:
  1. public/fx/smoke-layer-far.webp   (640x640, deep atmospheric backlit 3D smoke banks)
  2. public/fx/smoke-layer-mid.webp   (640x640, swirling mid-ground 3D volumetric plumes)
  3. public/fx/smoke-layer-near.webp  (640x640, crisp high-contrast foreground smoke wisps)
  4. public/fx/fog-rainbow.webp       (1024x1024, 4x4 sprite sheet of 256x256 cells:
                                       2 Blender 3D volumetric smoke plume shapes x 8 hues)

Run:
  blender --background --python scripts/build-reactive-smoke-blender.py
"""
import colorsys
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "fx")
PREVIEW_PATH = "/workspace/ult55/smoke-layers-preview.png"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)


def reset_scene(res_x: int, res_y: int, samples: int = 40):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.volume_bounces = 1
    scene.cycles.volume_step_rate = 1.8
    scene.cycles.volume_max_steps = 48
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    scene.view_settings.exposure = 0.35

    # Pure black world so only our sculpted rim/back lights illuminate the volume
    world = bpy.data.worlds.new("SmokeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0

    # Orthographic camera looking straight down -Z onto the 3D volume slab
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.08
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0.0, 0.0, 3.2)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    scene.camera = cam
    return scene


def add_area_light(name, loc, rot_deg, energy, size, color):
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.scene.collection.objects.link(lobj)
    lobj.location = loc
    lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    return lobj


def build_smoke_volume(
    name: str,
    *,
    seed_offset=(0.0, 0.0, 0.0),
    warp_scale=1.6,
    warp_strength=0.65,
    main_scale=2.3,
    detail_scale=6.2,
    voronoi_mix=0.28,
    density_mult=4.8,
    threshold_lo=0.26,
    threshold_hi=0.78,
    radial_falloff=1.35,
    anisotropy=0.58,
    scatter_color=(0.94, 0.96, 1.0, 1.0),
    emission_strength=0.04,
    emission_color=(0.85, 0.92, 1.0, 1.0),
    slab_thickness=0.95,
):
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=(0.0, 0.0, 0.0))
    cube = bpy.context.active_object
    cube.name = name
    cube.scale = (1.0, 1.0, slab_thickness)

    mat = bpy.data.materials.new(name + "_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = scatter_color
    vol.inputs["Anisotropy"].default_value = anisotropy
    vol.inputs["Emission Color"].default_value = emission_color
    vol.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])

    # Object coordinates in [-1, 1]^3
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    # Radial spherical/ellipsoidal falloff so smoke fades to pure 0 before cube faces
    sep_rad = nt.nodes.new("ShaderNodeVectorMath")
    sep_rad.operation = "MULTIPLY"
    sep_rad.inputs[1].default_value = (1.0, 1.0, 1.15)
    nt.links.new(tex_coord.outputs["Object"], sep_rad.inputs[0])

    rad_len = nt.nodes.new("ShaderNodeVectorMath")
    rad_len.operation = "LENGTH"
    nt.links.new(sep_rad.outputs["Vector"], rad_len.inputs[0])

    rad_map = nt.nodes.new("ShaderNodeMapRange")
    rad_map.clamp = True
    rad_map.interpolation_type = "SMOOTHERSTEP"
    rad_map.inputs["From Min"].default_value = 0.94
    rad_map.inputs["From Max"].default_value = 0.12
    rad_map.inputs["To Min"].default_value = 0.0
    rad_map.inputs["To Max"].default_value = 1.0
    nt.links.new(rad_len.outputs["Value"], rad_map.inputs["Value"])

    rad_pow = nt.nodes.new("ShaderNodeMath")
    rad_pow.operation = "POWER"
    rad_pow.inputs[1].default_value = radial_falloff
    nt.links.new(rad_map.outputs["Result"], rad_pow.inputs[0])

    # Offset coordinates by seed
    seed_add = nt.nodes.new("ShaderNodeVectorMath")
    seed_add.operation = "ADD"
    seed_add.inputs[1].default_value = seed_offset
    nt.links.new(tex_coord.outputs["Object"], seed_add.inputs[0])

    # Domain warp: 3D noise displaces coordinates for curling fluid tendrils
    warp_noise = nt.nodes.new("ShaderNodeTexNoise")
    warp_noise.inputs["Scale"].default_value = warp_scale
    warp_noise.inputs["Detail"].default_value = 6.0
    warp_noise.inputs["Roughness"].default_value = 0.62
    warp_noise.inputs["Distortion"].default_value = 0.85
    nt.links.new(seed_add.outputs["Vector"], warp_noise.inputs["Vector"])

    warp_center = nt.nodes.new("ShaderNodeVectorMath")
    warp_center.operation = "ADD"
    warp_center.inputs[1].default_value = (-0.5, -0.5, -0.5)
    nt.links.new(warp_noise.outputs["Color"], warp_center.inputs[0])

    warp_scale_node = nt.nodes.new("ShaderNodeVectorMath")
    warp_scale_node.operation = "SCALE"
    warp_scale_node.inputs["Scale"].default_value = warp_strength
    nt.links.new(warp_center.outputs["Vector"], warp_scale_node.inputs[0])

    warped_coord = nt.nodes.new("ShaderNodeVectorMath")
    warped_coord.operation = "ADD"
    nt.links.new(seed_add.outputs["Vector"], warped_coord.inputs[0])
    nt.links.new(warp_scale_node.outputs["Vector"], warped_coord.inputs[1])

    # Primary turbulent plume noise
    main_noise = nt.nodes.new("ShaderNodeTexNoise")
    main_noise.noise_type = "FBM"
    main_noise.inputs["Scale"].default_value = main_scale
    main_noise.inputs["Detail"].default_value = 10.0
    main_noise.inputs["Roughness"].default_value = 0.64
    main_noise.inputs["Lacunarity"].default_value = 2.15
    main_noise.inputs["Distortion"].default_value = 1.15
    nt.links.new(warped_coord.outputs["Vector"], main_noise.inputs["Vector"])

    # Fine wispy detail ridges
    detail_noise = nt.nodes.new("ShaderNodeTexNoise")
    detail_noise.inputs["Scale"].default_value = detail_scale
    detail_noise.inputs["Detail"].default_value = 8.0
    detail_noise.inputs["Roughness"].default_value = 0.72
    detail_noise.inputs["Distortion"].default_value = 0.65
    nt.links.new(warped_coord.outputs["Vector"], detail_noise.inputs["Vector"])

    # Billowing cellular pockets (inverted Voronoi smooth F1)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "SMOOTH_F1"
    vor.inputs["Scale"].default_value = main_scale * 1.45
    vor.inputs["Smoothness"].default_value = 0.42
    nt.links.new(warped_coord.outputs["Vector"], vor.inputs["Vector"])

    vor_inv = nt.nodes.new("ShaderNodeMath")
    vor_inv.operation = "SUBTRACT"
    vor_inv.inputs[0].default_value = 1.0
    nt.links.new(vor.outputs["Distance"], vor_inv.inputs[1])

    # Blend main noise + fine tendrils
    mix_det = nt.nodes.new("ShaderNodeMix")
    mix_det.data_type = "FLOAT"
    mix_det.inputs["Factor"].default_value = 0.34
    nt.links.new(main_noise.outputs["Fac"], mix_det.inputs["A"])
    nt.links.new(detail_noise.outputs["Fac"], mix_det.inputs["B"])

    # Blend in Voronoi billows
    mix_vor = nt.nodes.new("ShaderNodeMix")
    mix_vor.data_type = "FLOAT"
    mix_vor.inputs["Factor"].default_value = voronoi_mix
    nt.links.new(mix_det.outputs["Result"], mix_vor.inputs["A"])
    nt.links.new(vor_inv.outputs["Value"], mix_vor.inputs["B"])

    # Sculpt crisp contrast: carve deep dark cavities between luminous wisps
    sculpt = nt.nodes.new("ShaderNodeMapRange")
    sculpt.clamp = True
    sculpt.interpolation_type = "SMOOTHERSTEP"
    sculpt.inputs["From Min"].default_value = threshold_lo
    sculpt.inputs["From Max"].default_value = threshold_hi
    sculpt.inputs["To Min"].default_value = 0.0
    sculpt.inputs["To Max"].default_value = 1.0
    nt.links.new(mix_vor.outputs["Result"], sculpt.inputs["Value"])

    # Multiply by radial falloff & density
    mul_rad = nt.nodes.new("ShaderNodeMath")
    mul_rad.operation = "MULTIPLY"
    nt.links.new(sculpt.outputs["Result"], mul_rad.inputs[0])
    nt.links.new(rad_pow.outputs["Value"], mul_rad.inputs[1])

    mul_dens = nt.nodes.new("ShaderNodeMath")
    mul_dens.operation = "MULTIPLY"
    mul_dens.inputs[1].default_value = density_mult
    nt.links.new(mul_rad.outputs["Value"], mul_dens.inputs[0])

    nt.links.new(mul_dens.outputs["Value"], vol.inputs["Density"])

    cube.data.materials.append(mat)
    return cube


def render_to_rgba(scene, tmp_path: str) -> np.ndarray:
    scene.render.filepath = tmp_path
    bpy.ops.render.render(write_still=True)
    im = Image.open(tmp_path).convert("RGBA").filter(ImageFilter.GaussianBlur(radius=1.0))
    arr = np.asarray(im, dtype=np.float32) / 255.0
    # Guarantee soft zero border so no edge seam can ever appear when rotated/scaled
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx / (w - 1)) * 2.0 - 1.0
    ny = (yy / (h - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    edge = np.clip((0.99 - r) / 0.14, 0.0, 1.0)
    edge = edge * edge * (3.0 - 2.0 * edge)
    arr[..., 3] *= edge
    arr[..., :3] *= edge[..., None]
    return arr


def save_webp(arr: np.ndarray, out_path: str, quality: int = 86):
    u8 = np.clip(arr * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(u8, "RGBA").save(out_path, "WEBP", quality=quality, method=6)
    sz = os.path.getsize(out_path)
    print(f"Saved {out_path} ({u8.shape[1]}x{u8.shape[0]}, {sz/1024:.1f} KB)")


def render_backdrop_layers(tmp_dir: str):
    configs = [
        {
            "file": "smoke-layer-far.webp",
            "res": 512,
            "samples": 36,
            "vol": dict(
                seed_offset=(1.7, -2.3, 0.9),
                warp_scale=1.15,
                warp_strength=0.72,
                main_scale=1.65,
                detail_scale=4.5,
                voronoi_mix=0.32,
                density_mult=4.4,
                threshold_lo=0.25,
                threshold_hi=0.74,
                radial_falloff=1.2,
                anisotropy=0.52,
                scatter_color=(0.76, 0.84, 1.0, 1.0),
                emission_strength=0.05,
                emission_color=(0.35, 0.52, 1.0, 1.0),
            ),
            "lights": [
                ("BackKey", (-1.1, 0.9, -2.1), (155, -24, 0), 220, 2.4, (0.35, 0.72, 1.0)),
                ("RimRight", (1.4, -1.0, -1.6), (145, 32, 0), 190, 2.0, (0.72, 0.32, 1.0)),
                ("TopFill", (0.2, 0.3, 2.4), (10, -8, 0), 42, 2.8, (0.55, 0.78, 1.0)),
            ],
        },
        {
            "file": "smoke-layer-mid.webp",
            "res": 512,
            "samples": 40,
            "vol": dict(
                seed_offset=(-3.4, 4.1, -1.2),
                warp_scale=1.65,
                warp_strength=0.92,
                main_scale=2.25,
                detail_scale=6.4,
                voronoi_mix=0.26,
                density_mult=5.2,
                threshold_lo=0.31,
                threshold_hi=0.76,
                radial_falloff=1.35,
                anisotropy=0.62,
                scatter_color=(0.94, 0.92, 1.0, 1.0),
                emission_strength=0.04,
                emission_color=(0.82, 0.45, 1.0, 1.0),
            ),
            "lights": [
                ("BackWarm", (1.2, 1.0, -2.0), (152, 28, 0), 240, 2.0, (1.0, 0.38, 0.85)),
                ("RimCyan", (-1.3, -0.9, -1.7), (148, -32, 0), 230, 1.9, (0.22, 0.95, 1.0)),
                ("FrontKiss", (-0.1, 0.2, 2.5), (5, 5, 0), 38, 2.4, (0.95, 0.95, 1.0)),
            ],
        },
        {
            "file": "smoke-layer-near.webp",
            "res": 512,
            "samples": 44,
            "vol": dict(
                seed_offset=(6.2, 2.8, 3.5),
                warp_scale=2.2,
                warp_strength=1.08,
                main_scale=3.0,
                detail_scale=8.5,
                voronoi_mix=0.22,
                density_mult=6.2,
                threshold_lo=0.38,
                threshold_hi=0.79,
                radial_falloff=1.45,
                anisotropy=0.68,
                scatter_color=(1.0, 0.98, 0.96, 1.0),
                emission_strength=0.06,
                emission_color=(0.95, 0.98, 1.0, 1.0),
            ),
            "lights": [
                ("BackHot", (0.0, 1.2, -1.9), (150, 0, 0), 290, 1.6, (0.85, 0.96, 1.0)),
                ("RimSideL", (-1.5, -0.6, -1.2), (128, -42, 0), 210, 1.5, (0.45, 0.88, 1.0)),
                ("RimSideR", (1.5, -0.5, -1.2), (128, 42, 0), 210, 1.5, (1.0, 0.55, 0.92)),
            ],
        },
    ]

    rendered = []
    for cfg in configs:
        scene = reset_scene(cfg["res"], cfg["res"], samples=cfg["samples"])
        build_smoke_volume(cfg["file"], **cfg["vol"])
        for l_args in cfg["lights"]:
            add_area_light(*l_args)
        arr = render_to_rgba(scene, os.path.join(tmp_dir, cfg["file"] + ".png"))
        # Boost luminous contrast slightly so additive blending pops on dark slot backdrop
        rgb = np.power(np.clip(arr[..., :3], 0.0, 1.0), 0.88)
        alpha = np.clip(arr[..., 3] * 1.15, 0.0, 1.0)
        arr = np.dstack([rgb, alpha])
        save_webp(arr, os.path.join(OUT_DIR, cfg["file"]), quality=82)
        rendered.append((cfg["file"], arr))
    return rendered


def render_rainbow_plume_sheet(tmp_dir: str):
    """Render 2 distinct monochrome 3D volumetric smoke plumes in Blender and grade into 8 hues."""
    plumes = [
        dict(
            name="PlumeA",
            seed_offset=(0.5, -0.8, 1.3),
            warp_scale=1.9,
            warp_strength=0.95,
            main_scale=2.5,
            detail_scale=7.2,
            voronoi_mix=0.28,
            density_mult=6.5,
            threshold_lo=0.33,
            threshold_hi=0.77,
            radial_falloff=1.55,
            anisotropy=0.64,
            scatter_color=(1.0, 1.0, 1.0, 1.0),
            emission_strength=0.05,
            emission_color=(1.0, 1.0, 1.0, 1.0),
        ),
        dict(
            name="PlumeB",
            seed_offset=(-4.7, 3.2, -2.1),
            warp_scale=2.3,
            warp_strength=1.05,
            main_scale=2.9,
            detail_scale=8.2,
            voronoi_mix=0.22,
            density_mult=6.8,
            threshold_lo=0.36,
            threshold_hi=0.79,
            radial_falloff=1.6,
            anisotropy=0.68,
            scatter_color=(1.0, 1.0, 1.0, 1.0),
            emission_strength=0.05,
            emission_color=(1.0, 1.0, 1.0, 1.0),
        ),
    ]

    C = 256
    HUES = [0, 30, 55, 130, 185, 220, 270, 315]
    sheet = Image.new("RGBA", (C * 4, C * 4))

    for s, p in enumerate(plumes):
        scene = reset_scene(384, 384, samples=60)
        build_smoke_volume(**p)
        add_area_light("KeyBack", (-0.9, 1.1, -1.9), (150, -24, 0), 300, 1.8, (1.0, 1.0, 1.0))
        add_area_light("RimBack", (1.2, -0.9, -1.5), (140, 32, 0), 220, 1.6, (1.0, 1.0, 1.0))
        add_area_light("FrontFill", (0.0, 0.0, 2.6), (0, 0, 0), 48, 2.4, (1.0, 1.0, 1.0))

        arr = render_to_rgba(scene, os.path.join(tmp_dir, p["name"] + ".png"))
        lum = np.clip(arr[..., :3].mean(axis=2), 0.0, 1.0)
        alp = np.clip(arr[..., 3], 0.0, 1.0)
        if lum.max() > 1e-4:
            lum = np.clip(lum / lum.max(), 0.0, 1.0)
        if alp.max() > 1e-4:
            alp = np.clip(alp / alp.max(), 0.0, 1.0)
        # Volumetric depth: backlit ridges glow brighter toward white, deep folds stay rich hue
        lum_c = np.power(lum, 0.82)
        alp_c = np.power(alp, 0.92)

        for h, deg in enumerate(HUES):
            base_col = np.array(colorsys.hsv_to_rgb(deg / 360.0, 0.92, 1.0), dtype=np.float32)
            hot = (np.clip((lum_c - 0.55) / 0.45, 0.0, 1.0) * 0.42)[..., None]
            shade = (0.35 + 0.65 * lum_c)[..., None]
            col = np.clip(base_col * shade * (1.0 - hot) + hot, 0.0, 1.0)
            rgba = np.dstack([(col * 255.0).astype(np.uint8), (alp_c * 255.0).astype(np.uint8)])
            cell = Image.fromarray(rgba, "RGBA").resize((C, C), Image.LANCZOS)
            idx = s * 8 + h
            sheet.paste(cell, ((idx % 4) * C, (idx // 4) * C))

    out_path = os.path.join(OUT_DIR, "fog-rainbow.webp")
    sheet.save(out_path, "WEBP", quality=84, method=6)
    sz = os.path.getsize(out_path)
    print(f"Saved {out_path} (1024x1024, {sz/1024:.1f} KB)")
    return sheet


def save_preview(layers, sheet_img):
    """Compose a 2x2 dark-background preview of all 3 Blender layers + the rainbow plume sheet."""
    tile = 420
    canvas = Image.new("RGB", (tile * 2, tile * 2), (8, 10, 18))
    items = [
        Image.fromarray(np.clip(layers[0][1] * 255, 0, 255).astype(np.uint8), "RGBA"),
        Image.fromarray(np.clip(layers[1][1] * 255, 0, 255).astype(np.uint8), "RGBA"),
        Image.fromarray(np.clip(layers[2][1] * 255, 0, 255).astype(np.uint8), "RGBA"),
        sheet_img,
    ]
    for i, im in enumerate(items):
        r = im.resize((tile, tile), Image.LANCZOS)
        bg = Image.new("RGBA", (tile, tile), (8, 10, 18, 255))
        comp = Image.alpha_composite(bg, r).convert("RGB")
        canvas.paste(comp, ((i % 2) * tile, (i // 2) * tile))
    canvas.save(PREVIEW_PATH, "PNG")
    print(f"Saved preview {PREVIEW_PATH}")


def main():
    with tempfile.TemporaryDirectory(prefix="smoke_blender_") as tmp_dir:
        layers = render_backdrop_layers(tmp_dir)
        sheet = render_rainbow_plume_sheet(tmp_dir)
        save_preview(layers, sheet)


if __name__ == "__main__":
    main()
