"""
Split the 10 static 320x384 facility PNGs into layered static bases (*-base.png)
and independent moving painted parts (*-part.png), inpainting occluded regions
and generating Cocos Creator 3.8.8 .meta files.
"""
import json
import os
import uuid
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FAC_DIR = r'E:\Study\MLQ\塔防\cocos-game\assets\resources\facilities'
OUT_DIR = os.path.join(FAC_DIR, 'layers')
os.makedirs(OUT_DIR, exist_ok=True)


def flood_region(im, seeds, is_barrier, bounds):
    h, w, _ = im.shape
    x0, y0, x1, y1 = bounds
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for sx, sy in seeds:
        if x0 <= sx < x1 and y0 <= sy < y1 and not is_barrier(sx, sy):
            visited[sy, sx] = True
            q.append((sx, sy))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if x0 <= nx < x1 and y0 <= ny < y1 and not visited[ny, nx]:
                if not is_barrier(nx, ny):
                    visited[ny, nx] = True
                    q.append((nx, ny))
    return visited


def dilate_mask(mask, radius):
    pil = Image.fromarray((mask.astype(np.uint8) * 255), mode='L')
    pil = pil.filter(ImageFilter.MaxFilter(radius * 2 + 1))
    return np.array(pil) > 127


def write_meta(png_path):
    meta_path = png_path + '.meta'
    if os.path.exists(meta_path):
        return
    base_uuid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'cocos-td-layer://' + os.path.basename(png_path)))
    meta = {
        "ver": "1.0.29",
        "importer": "image",
        "imported": True,
        "uuid": base_uuid,
        "files": [".json"],
        "subMetas": {
            "6c48a": {
                "importer": "texture",
                "id": "6c48a",
                "name": os.path.basename(png_path) + "/texture",
                "userData": {
                    "wrapModeS": "clamp-to-edge",
                    "wrapModeT": "clamp-to-edge",
                    "minfilter": "linear",
                    "magfilter": "linear",
                    "mipfilter": "none",
                    "anisotropy": 0,
                    "isUuid": True,
                    "imageUuidOrDatabaseUri": base_uuid,
                    "visible": False
                },
                "ver": "1.0.25",
                "imported": True,
                "uuid": base_uuid + "@6c48a",
                "files": [".json"],
                "subMetas": {}
            },
            "f9941": {
                "importer": "sprite-frame",
                "id": "f9941",
                "name": os.path.basename(png_path) + "/spriteFrame",
                "userData": {
                    "trimType": "auto",
                    "trimThreshold": 1,
                    "rotated": False,
                    "offsetX": 0,
                    "offsetY": 0,
                    "trimX": 0,
                    "trimY": 0,
                    "width": 320,
                    "height": 384,
                    "rawWidth": 320,
                    "rawHeight": 384,
                    "borderTop": 0,
                    "borderBottom": 0,
                    "borderLeft": 0,
                    "borderRight": 0,
                    "packable": True,
                    "pixelsToUnit": 100,
                    "pivotX": 0.5,
                    "pivotY": 0.5,
                    "meshType": 0,
                    "isUuid": True,
                    "imageUuidOrDatabaseUri": base_uuid + "@6c48a",
                    "atlasUuid": ""
                },
                "ver": "1.0.10",
                "imported": True,
                "uuid": base_uuid + "@f9941",
                "files": [".json"],
                "subMetas": {}
            }
        },
        "userData": {
            "type": "sprite-frame",
            "fixAlphaTransparencyArtifacts": True,
            "hasAlpha": True,
            "redirect": base_uuid + "@f9941",
            "compressSettings": {}
        }
    }
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2)


def save_layer(arr, name):
    out_path = os.path.join(OUT_DIR, name + '.png')
    im = Image.fromarray(arr, mode='RGBA')
    # Lossless RGBA -> 256-color palette with alpha preserves sharp cartoon outlines at ~12KB/file
    q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    q.save(out_path, optimize=True)
    write_meta(out_path)
    return out_path, os.path.getsize(out_path)


def split_barracks(im):
    h, w, _ = im.shape
    base = im.copy()
    part = np.zeros_like(im)

    # Flood-fill ONLY the waving blue+cream flag pennant right of flagpole (x >= 176),
    # stopping cleanly at dark ink outlines (lum < 105) so the golden roof diamond & eaves stay 100% intact.
    lum = 0.299 * im[:, :, 0] + 0.587 * im[:, :, 1] + 0.114 * im[:, :, 2]
    def is_barrier(x, y):
        return im[y, x, 3] < 120 or lum[y, x] < 105

    # Seed inside the flag's blue center stripe and top/bottom cream hems
    seeds = [(200, 82), (218, 92), (242, 102), (196, 68), (206, 98), (235, 114), (258, 92)]
    flag_interior = flood_region(im, seeds, is_barrier, (176, 56, 286, 130))
    flag_full = dilate_mask(flag_interior, 3) & (im[:, :, 3] > 15)
    # Keep flagpole vertical column x <= 174 untouched on base
    flag_full[:, :175] = False

    part[flag_full] = im[flag_full]
    # Erase flag interior + outer outline cleanly right of flagpole (x >= 176)
    flag_erase = dilate_mask(flag_interior, 6)
    flag_erase[:, :176] = False
    base[flag_erase] = [0, 0, 0, 0]
    # Restore crisp dark ink edge along right side of flagpole where flag attached
    for y in range(62, 100):
        if base[y, 174, 3] > 120:
            base[y, 175] = [66, 40, 26, 255]
    return base, part


def split_matrix(im):
    h, w, _ = im.shape
    base = im.copy()
    part = np.zeros_like(im)

    # Crystal is a completely isolated floating component inside y in [85..215], x in [98..228]
    def is_barrier(x, y):
        return im[y, x, 3] <= 12

    # Seed near center of the floating diamond crystal
    crystal = flood_region(im, [(162, 152), (160, 140), (165, 165)], is_barrier, (98, 84, 228, 217))
    part[crystal] = im[crystal]
    base[crystal] = [0, 0, 0, 0]
    return base, part


def split_prism(im):
    h, w, _ = im.shape
    base = im.copy()
    part = np.zeros_like(im)

    # Dark ink outline has low luminance (< 125) or low alpha. Flood-fill the bright yellow crystal interior!
    lum = (0.299 * im[:, :, 0] + 0.587 * im[:, :, 1] + 0.114 * im[:, :, 2])
    def is_barrier(x, y):
        return im[y, x, 3] < 120 or lum[y, x] < 125

    interior = flood_region(
        im,
        [(188, 154), (176, 150), (200, 158), (186, 136), (186, 174)],
        is_barrier,
        (132, 110, 245, 208),
    )
    # Include crisp dark brown crystal outline on part
    crystal_with_outline = dilate_mask(interior, 3) & (im[:, :, 3] > 15)
    part[crystal_with_outline] = im[crystal_with_outline]

    # Erase crystal + its dark outline cleanly from base (protecting bright gold ring pixels outside interior)
    r, g, b = im[:, :, 0].astype(int), im[:, :, 1].astype(int), im[:, :, 2].astype(int)
    is_gold_ring = (~interior) & (r > 195) & (g > 130) & (b < 130)
    erase_mask = dilate_mask(interior, 5) & (~is_gold_ring)
    base[erase_mask] = [0, 0, 0, 0]

    # Inpaint small occluded gap on the cannon back-shoulder where bottom-left of crystal touched barrel
    barrel_patch = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(barrel_patch)
    bdraw.polygon([(136, 164), (198, 200), (188, 216), (132, 184)], fill=(70, 74, 146, 255))
    bdraw.line([(136, 164), (198, 200)], fill=(60, 38, 28, 255), width=4)
    bp = np.array(barrel_patch)
    fill_zone = erase_mask & (bp[:, :, 3] > 0)
    base[fill_zone] = bp[fill_zone]

    return base, part


def split_superweapon(im):
    h, w, _ = im.shape
    base = im.copy()
    part = np.zeros_like(im)

    # Exact circular reactor iris center inside golden bezel: (cx=155, cy=194), inner radius=47px
    cx, cy, r_in = 155.0, 194.0, 47.0
    yy, xx = np.ogrid[:h, :w]
    dist_sq = (xx - cx) ** 2 + (yy - cy) ** 2
    iris_full = dist_sq <= (r_in - 1.5) ** 2
    # Visible chamber in base excludes bottom diamond clasp (y >= 228, |x-155| <= 24)
    clasp = (yy >= 227) & (np.abs(xx - 155) <= 25)
    chamber = (dist_sq <= (r_in + 1.5) ** 2) & (~clasp) & (im[:, :, 3] > 10)

    # Build a 100% full 360-degree symmetrical circular iris on part:
    # copy pixels inside iris_full, and for the small bottom sliver occluded by the clasp,
    # mirror vertically across cy=194 so the circular rotor spins seamlessly!
    part[iris_full] = im[iris_full]
    for y in range(224, int(cy + r_in) + 1):
        my = int(round(2 * cy - y))
        if 0 <= my < h:
            for x in range(int(cx - 32), int(cx + 33)):
                if iris_full[y, x] and (clasp[y, x] or y >= 226):
                    part[y, x] = im[my, x]

    # Paint a deep recessed glowing metallic reactor chamber inside the base where the iris rotates
    r_norm = np.sqrt(dist_sq) / r_in
    iris_rgb = im[chamber][:, :3].mean(axis=0)
    dark_tint = np.clip(iris_rgb * 0.34, 16, 115)
    for c in range(3):
        grad = np.clip(dark_tint[c] * (1.25 - 0.55 * r_norm), 14, 135).astype(np.uint8)
        base[:, :, c] = np.where(chamber, grad, base[:, :, c])
    base[:, :, 3] = np.where(chamber, 255, base[:, :, 3])
    return base, part


def main():
    jobs = [
        ('barracks', split_barracks),
        ('prism', split_prism),
        ('matrix-fire', split_matrix),
        ('matrix-ice', split_matrix),
        ('matrix-electric', split_matrix),
        ('matrix-poison', split_matrix),
        ('matrix-dark', split_matrix),
        ('superweapon-nuke', split_superweapon),
        ('superweapon-mind_control', split_superweapon),
        ('superweapon-disassemble', split_superweapon),
    ]
    total_bytes = 0
    for fid, fn in jobs:
        src = os.path.join(FAC_DIR, fid + '.png')
        im = np.array(Image.open(src).convert('RGBA'))
        base, part = fn(im)
        p1, s1 = save_layer(base, fid + '-base')
        p2, s2 = save_layer(part, fid + '-part')
        part_px = int((part[:, :, 3] > 20).sum())
        total_bytes += s1 + s2
        print(f'{fid:26s} base={s1:6d}B  part={s2:6d}B  part_px={part_px}')
    print(f'TOTAL layered facility size: {total_bytes / 1024:.1f} KB (20 PNGs)')


if __name__ == '__main__':
    main()
