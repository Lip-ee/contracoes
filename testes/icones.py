"""Desenha os ícones do app: python3 testes/icones.py (precisa de Pillow)."""
import math
from pathlib import Path
from PIL import Image, ImageDraw

CEU, HORIZONTE = (37, 11, 28), (87, 32, 58)
LUA, SOMBRA, CRATERA = "#ffeadb", "#f9d8c6", "#f4cdba"
LONGE, MAR = "#7d2c48", "#b13553"
PASTA = Path(__file__).resolve().parent.parent / "icones"


def icone(lado, zoom, cantos):
    e = 4
    n = lado * e
    img = Image.new("RGB", (n, n))
    d = ImageDraw.Draw(img)
    for y in range(n):
        d.line([(0, y), (n, y)], fill=tuple(round(a + (b - a) * y / n) for a, b in zip(CEU, HORIZONTE)))

    def p(x, y):  # coordenadas de 0 a 1, com folga pra máscara do Android
        return (n * (0.5 + (x - 0.5) * zoom), n * (0.5 + (y - 0.5) * zoom))

    def disco(cx, cy, r, cor, alvo=d):
        alvo.ellipse([*p(cx - r, cy - r), *p(cx + r, cy + r)], fill=cor)

    def onda(nivel, altura, passo, fase, cor):
        pts = []
        for i in range(0, n + e, e):
            x = 0.5 + (i / n - 0.5) / zoom
            pts.append((i, p(0, nivel + altura * math.sin(x * passo + fase))[1]))
        d.polygon(pts + [(n, n), (0, n)], fill=cor)

    onda(0.66, 0.035, 9, 2.4, LONGE)
    # lua com a sombra recortada
    lua = Image.new("RGB", (n, n), SOMBRA)
    dl = ImageDraw.Draw(lua)
    disco(0.43, 0.38, 0.345, LUA, dl)
    disco(0.36, 0.33, 0.045, CRATERA, dl)
    disco(0.64, 0.36, 0.03, CRATERA, dl)
    disco(0.52, 0.55, 0.035, CRATERA, dl)
    m = Image.new("L", (n, n), 0)
    disco(0.5, 0.45, 0.31, 255, ImageDraw.Draw(m))
    img.paste(lua, (0, 0), m)
    onda(0.7, 0.05, 8, 0.2, MAR)

    img = img.resize((lado, lado), Image.LANCZOS)
    if cantos:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], n * 0.23, fill=255)
        img.putalpha(m.resize((lado, lado), Image.LANCZOS))
    return img


PASTA.mkdir(exist_ok=True)
icone(192, 1, True).save(PASTA / "192.png", optimize=True)
icone(512, 1, True).save(PASTA / "512.png", optimize=True)
icone(512, 0.8, False).save(PASTA / "512-mascara.png", optimize=True)
