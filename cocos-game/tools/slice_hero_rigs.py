"""Slice 3x3 magenta-keyed hero rig sheets into transparent 9-part PNGs."""

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

ARTIFACT_DIR = Path(
    r"C:\Users\Administrator\.gemini\antigravity\brain\e4a0cfef-9218-4387-b34a-c4e8d08cdb53"
)
SCRATCH_DIR = ARTIFACT_DIR / "scratch" / "rigs"
HEROES_DIR = Path(r"E:\Study\MLQ\塔防\cocos-game\assets\resources\heroes")

HERO_SHEETS = {
    "claude": ARTIFACT_DIR / "claude_sheet_v3_1796967797960.jpg",
    "chatgpt": ARTIFACT_DIR / "chatgpt_sheet_v2_1796967767085.jpg",
    "gemini": ARTIFACT_DIR / "gemini_sheet_v2_1796967751479.jpg",
    "doubao": ARTIFACT_DIR / "doubao_sheet_v2_1796967743336.jpg",
}

GRID_PARTS = [
    ["head", "torso", "weapon"],
    ["thigh", "shin", "boot"],
    ["skirt", "hair-tip", "cloth-tab"],
]


def is_bg_pixel(r: int, g: int, b: int, bg: tuple[int, int, int]) -> bool:
    """Detect outer magenta/flat chroma-key background pixels."""
    br, bg_c, bb = bg
    dist = abs(r - br) + abs(g - bg_c) + abs(b - bb)
    if dist < 115:
        return True
    if r > 155 and b > 155 and g < min(r, b) * 0.62:
        return True
    return False


def is_enclosed_magenta(r: int, g: int, b: int) -> bool:
    """Detect enclosed pure-magenta holes (between hair curls / under sleeves) without touching violet/pink art."""
    return r > 165 and b > 165 and abs(r - b) < 70 and g < min(r, b) * 0.50


def find_grid_splits(sheet: Image.Image) -> tuple[list[int], list[int]]:
    """Find cleanest 3x3 split lines near 1/3 and 2/3 with minimal foreground pixels."""
    rgb = sheet.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    bg = px[0, 0]

    def best_split_y(target: int, radius: int = 45) -> int:
        best_y = target
        best_score = 10**9
        for y in range(max(0, target - radius), min(h, target + radius + 1)):
            fg = sum(1 for x in range(0, w, 2) if not is_bg_pixel(*px[x, y], bg))
            score = fg * 100 + abs(y - target)
            if score < best_score:
                best_score = score
                best_y = y
        return best_y

    def best_split_x(target: int, radius: int = 45) -> int:
        best_x = target
        best_score = 10**9
        for x in range(max(0, target - radius), min(w, target + radius + 1)):
            fg = sum(1 for y in range(0, h, 2) if not is_bg_pixel(*px[x, y], bg))
            score = fg * 100 + abs(x - target)
            if score < best_score:
                best_score = score
                best_x = x
        return best_x

    xs = [0, best_split_x(w // 3), best_split_x((2 * w) // 3), w]
    ys = [0, best_split_y(h // 3), best_split_y((2 * h) // 3), h]
    return xs, ys


def remove_bg_and_holes(cell: Image.Image) -> Image.Image:
    """Flood-fill outer background, clear enclosed magenta pockets, and de-fringe borders."""
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    bg = px[0, 0][:3]
    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))

    while q:
        x, y = q.popleft()
        if x < 0 or x >= w or y < 0 or y >= h:
            continue
        idx = y * w + x
        if visited[idx]:
            continue
        visited[idx] = 1
        r, g, b, a = px[x, y]
        if a == 0 or is_bg_pixel(r, g, b, bg):
            px[x, y] = (0, 0, 0, 0)
            q.append((x + 1, y))
            q.append((x - 1, y))
            q.append((x, y + 1))
            q.append((x, y - 1))

    # Clear enclosed magenta holes (e.g. inside hair loops or under arms)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and is_enclosed_magenta(r, g, b):
                px[x, y] = (0, 0, 0, 0)

    # Suppress magenta anti-alias fringe adjacent to transparent pixels
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            has_empty_nb = any(
                px[nx, ny][3] == 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))
            )
            if has_empty_nb and r > 130 and b > 130 and g < min(r, b) * 0.72:
                px[x, y] = (int(r * 0.35), int(g * 0.7), int(b * 0.35), 165)

    return rgba


def keep_main_components(img: Image.Image) -> Image.Image:
    """Remove tiny stray edge specks (<3% of largest component) left over from adjacent cells."""
    w, h = img.size
    px = img.load()
    visited = bytearray(w * h)
    components: list[list[tuple[int, int]]] = []

    for sy in range(h):
        for sx in range(w):
            if visited[sy * w + sx] or px[sx, sy][3] == 0:
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(sx, sy)])
            visited[sy * w + sx] = 1
            while q:
                x, y = q.popleft()
                comp.append((x, y))
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not visited[nidx] and px[nx, ny][3] > 0:
                            visited[nidx] = 1
                            q.append((nx, ny))
            components.append(comp)

    if not components:
        return img
    max_len = max(len(c) for c in components)
    for comp in components:
        if len(comp) < max_len * 0.04:
            for x, y in comp:
                px[x, y] = (0, 0, 0, 0)
    return img


def crop_tight(img: Image.Image, pad: int = 2) -> Image.Image:
    bbox = img.getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(img.width, x1 + pad)
    y1 = min(img.height, y1 + pad)
    return img.crop((x0, y0, x1, y1))


def slice_hero(hero_id: str) -> None:
    sheet_path = HERO_SHEETS[hero_id]
    if not sheet_path.exists():
        raise FileNotFoundError(f"Missing sheet: {sheet_path}")

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(sheet_path).convert("RGBA")
    xs, ys = find_grid_splits(sheet)

    out_dir = HEROES_DIR / hero_id / "rig"
    out_dir.mkdir(parents=True, exist_ok=True)

    for row in range(3):
        for col in range(3):
            part = GRID_PARTS[row][col]
            cell = sheet.crop((xs[col], ys[row], xs[col + 1], ys[row + 1]))
            clean = crop_tight(keep_main_components(remove_bg_and_holes(cell)), pad=2)
            out_path = out_dir / f"{part}.png"
            clean.save(out_path)
            print(f"Saved {hero_id}/rig/{part}.png ({clean.width}x{clean.height})")


def build_contact_sheet(hero_ids: list[str]) -> Path:
    tile = 128
    cols = 9
    rows = len(hero_ids)
    board = Image.new("RGBA", (cols * tile, rows * tile), (32, 38, 54, 255))
    draw = ImageDraw.Draw(board)
    for r, hero_id in enumerate(hero_ids):
        for c, part in enumerate(
            ["head", "torso", "weapon", "thigh", "shin", "boot", "skirt", "hair-tip", "cloth-tab"]
        ):
            p = HEROES_DIR / hero_id / "rig" / f"{part}.png"
            if not p.exists():
                continue
            im = Image.open(p).convert("RGBA")
            im.thumbnail((tile - 16, tile - 24), Image.Resampling.LANCZOS)
            ox = c * tile + (tile - im.width) // 2
            oy = r * tile + (tile - im.height) // 2 + 6
            board.alpha_composite(im, (ox, oy))
            draw.rectangle([c * tile, r * tile, (c + 1) * tile - 1, (r + 1) * tile - 1], outline=(70, 85, 110, 255))
            draw.text((c * tile + 4, r * tile + 2), f"{hero_id[:3]}:{part[:5]}", fill=(220, 230, 255, 255))
    out = SCRATCH_DIR / "rig-contact-sheet.png"
    board.save(out)
    return out


if __name__ == "__main__":
    heroes = ["claude", "chatgpt", "gemini", "doubao"]
    for hid in heroes:
        slice_hero(hid)
    cs = build_contact_sheet(heroes)
    print(f"Contact sheet written to: {cs}")
