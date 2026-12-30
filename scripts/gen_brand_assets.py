#!/usr/bin/env python3
"""
v78 — C-1 (auditoria 28-12): favicon.ico + icon.svg + opengraph-image.png.
Marca PreuReal: pine #0f2e21, ember #e8673c, sand #f0ede8, mist #c9d4cc,
mint #7fd6a4, green #1e7a41 (globals.css).
Sortides: src/app/icon.svg · src/app/favicon.ico (16/32/48) ·
          src/app/opengraph-image.png (1200x630).
"""

from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

ROOT = Path("/home/z/my-project")
APP = ROOT / "src" / "app"

PINE = (15, 46, 33)       # #0f2e21
PINE2 = (22, 64, 46)      # #16402e
EMBER = (232, 103, 60)    # #e8673c
SAND = (240, 237, 232)    # #f0ede8
MIST = (201, 212, 204)    # #c9d4cc
MINT = (127, 214, 164)    # #7fd6a4
GREEN = (30, 122, 65)     # #1e7a41
LINE = (229, 225, 218)    # #e5e1da

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def icon_svg() -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        '<rect width="64" height="64" rx="14" fill="#0f2e21"/>'
        '<path d="M15 27 L32 13 L49 27" fill="none" stroke="#e8673c" '
        'stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
        '<text x="32" y="52" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" '
        'font-weight="700" font-size="26" fill="#f0ede8" text-anchor="middle">PR</text>'
        "</svg>\n"
    )


def draw_app_icon(px: int) -> Image.Image:
    """Icono app: pine redondeado + techo ember + PR sand. Dibuja a px y retorna."""
    S = 4  # supersample
    size = px * S
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = size * 14 // 64
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=PINE + (255,))
    # Techo (chevron) ember
    w = max(3, size * 5 // 64)
    roof = [(size * 15 // 64, size * 27 // 64), (size * 32 // 64, size * 13 // 64),
            (size * 49 // 64, size * 27 // 64)]
    d.line(roof, fill=EMBER + (255,), width=w, joint="curve")
    # PR sand
    fs = size * 26 // 64
    font = ImageFont.truetype(FONT_BOLD, fs)
    tb = d.textbbox((0, 0), "PR", font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    d.text((size / 2 - tw / 2 - tb[0], size * 38 // 64 - th / 2 - tb[1]), "PR",
           font=font, fill=SAND + (255,))
    return img.resize((px, px), Image.LANCZOS)


def favicon_ico() -> None:
    imgs = [draw_app_icon(s) for s in (48, 32, 16)]
    imgs[0].save(APP / "favicon.ico", format="ICO",
                 sizes=[(48, 48), (32, 32), (16, 16)],
                 append_images=imgs[1:])
    print("favicon.ico:", (APP / "favicon.ico").stat().st_size, "bytes")


def og_image() -> None:
    W, H = 2400, 1260  # 2x de 1200x630
    img = Image.new("RGB", (W, H), PINE)
    d = ImageDraw.Draw(img)
    # Textura sutil: franja inferior pine2
    d.rectangle([0, H - 220, W, H], fill=PINE2)

    # Motivo mini barras (arriba derecha)
    bars = [(300, MIST), (430, EMBER), (360, MINT), (500, GREEN)]
    bx = W - 560
    base = 430
    for bh, col in bars:
        d.rounded_rectangle([bx, base - bh, bx + 90, base], radius=30, fill=col)
        bx += 130

    # Barra acento ember
    d.rounded_rectangle([180, 300, 420, 330], radius=15, fill=EMBER)

    # Wordmark
    f_big = ImageFont.truetype(FONT_BOLD, 260)
    d.text((180, 400), "PreuReal", font=f_big, fill=SAND)
    # Tagline
    f_mid = ImageFont.truetype(FONT_BOLD, 88)
    d.text((180, 740), "El preu real del lloguer a Catalunya", font=f_mid, fill=MIST)
    # Sub línea
    f_small = ImageFont.truetype(FONT_BOLD, 64)
    d.text((180, 900), "947 municipis  ·  Fiances Incasòl  ·  illa a illa",
           font=f_small, fill=(154, 160, 152))

    img = img.resize((1200, 630), Image.LANCZOS)
    img.save(APP / "opengraph-image.png", format="PNG", optimize=True)
    print("opengraph-image.png:", (APP / "opengraph-image.png").stat().st_size, "bytes")


def main() -> None:
    APP.mkdir(parents=True, exist_ok=True)
    (APP / "icon.svg").write_text(icon_svg(), encoding="utf-8")
    print("icon.svg:", (APP / "icon.svg").stat().st_size, "bytes")
    favicon_ico()
    og_image()
    # Verificación visual básica: no vacío, no blanco
    ico = Image.open(APP / "favicon.ico")
    print("ICO sizes:", ico.info.get("sizes"))
    og = Image.open(APP / "opengraph-image.png")
    ex = og.convert("L").getextrema()
    print("OG extrema:", ex, "— OK" if ex[0] < 50 and ex[1] > 200 else "— SOSPECHOSO")


if __name__ == "__main__":
    main()
