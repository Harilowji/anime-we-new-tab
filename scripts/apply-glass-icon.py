import argparse
import os
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    import subprocess
    subprocess.check_call([sys.executable, "-m", "pip", "install", "Pillow"])
    from PIL import Image


ICON_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
DEFAULT_OUT = Path(r"C:\Icons\chrome-glass.ico")
SILVER_RGB = (245, 247, 250)  # #F5F7FA


def find_default_input(repo_root: Path) -> Path | None:
    assets_dir = repo_root / "assets"
    for ext in (".png", ".jpg", ".jpeg", ".webp", ".bmp"):
        candidate = assets_dir / f"chrome-logo-raw{ext}"
        if candidate.is_file():
            return candidate
    return None


def luminance_to_glass_rgba(img: Image.Image) -> Image.Image:
    gray = img.convert("L")
    w, h = gray.size

    # Trim dark outer padding based on luminance threshold
    mask = gray.point(lambda p: 255 if p > 12 else 0)
    bbox = mask.getbbox()
    if bbox:
        gray = gray.crop(bbox)
        w, h = gray.size

    # Pad to a balanced square canvas (~8% margin)
    side = int(max(w, h) * 1.16)
    square = Image.new("L", (side, side), 0)
    square.paste(gray, ((side - w) // 2, (side - h) // 2))

    # Build alpha channel via contrast/gamma curve on luminance
    def map_alpha(p: int) -> int:
        if p <= 10:
            return 0
        norm = (p - 10) / 245.0
        # Gentle contrast boost (~1.25) keeping translucent glass midtones
        boosted = min(1.0, (norm ** 0.85) * 1.12)
        return int(round(boosted * 255))

    alpha = square.point(map_alpha)
    rgba = Image.new("RGBA", (side, side), (*SILVER_RGB, 0))
    rgba.putalpha(alpha)
    return rgba


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert dark-background Chrome logo into transparent glass .ico")
    parser.add_argument("-i", "--input", help="Path to source image (default: assets/chrome-logo-raw.*)")
    parser.add_argument("-o", "--output", default=str(DEFAULT_OUT), help="Output .ico path")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    src_path = Path(args.input) if args.input else find_default_input(repo_root)

    if not src_path or not src_path.is_file():
        print("No input image found (place assets/chrome-logo-raw.png or pass -i).", file=sys.stderr)
        return 2

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    with Image.open(src_path) as im:
        glass_rgba = luminance_to_glass_rgba(im)
        base_256 = glass_rgba.resize((256, 256), Image.Resampling.LANCZOS)
        base_256.save(out_path, format="ICO", sizes=ICON_SIZES)

    print(f"[OK] Saved glass Chrome icon -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
