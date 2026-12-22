"""Desenha os ícones do app: python3 testes/icones.py (precisa de Pillow)."""
import math
from pathlib import Path
from PIL import Image, ImageDraw

FUNDO, GRADE, ONDA = "#0f3a42", "#24555d", "#f47f70"
PASTA = Path(__file__).resolve().parent.parent / "icones"


def icone(lado, folga, cantos):
    e = 4
    n = lado * e
    img = Image.new("RGBA", (n, n), FUNDO)
    d = ImageDraw.Draw(img)
    for i in range(1, 6):
        p = n * i / 6
        d.line([(p, 0), (p, n)], fill=GRADE, width=max(1, n // 110))
        d.line([(0, p), (n, p)], fill=GRADE, width=max(1, n // 110))
    base, topo = n * (0.76 - folga * 0.4), n * (0.2 + folga)
    pts = []
    for x in range(0, n + 1, e):
        z = (x / n - 0.5) / (0.135 - folga * 0.2)
        pts.append((x, base - (base - topo) * math.exp(-z * z / 2)))
    d.polygon(pts + [(n, n), (0, n)], fill=ONDA)
    img = img.resize((lado, lado), Image.LANCZOS)
    if cantos:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], n * 0.22, fill=255)
        img.putalpha(m.resize((lado, lado), Image.LANCZOS))
    return img


PASTA.mkdir(exist_ok=True)
icone(192, 0, True).save(PASTA / "192.png", optimize=True)
icone(512, 0, True).save(PASTA / "512.png", optimize=True)
icone(512, 0.08, False).convert("RGB").save(PASTA / "512-mascara.png", optimize=True)
