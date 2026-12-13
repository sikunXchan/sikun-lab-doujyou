# 毛筆の題字から，サイトのロゴとアイコンを作る。
#   pip install numpy pillow
#   python3 scripts/make-brand.py
# brand/logo-source.png（横書きの題字）→ public/logo.webp（透過・墨色）
# brand/icon-source.png（アイコン用の題字）→ public/ のアイコン一式（紙色の上に墨で置く）
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent
pub = root / 'public'
PAPER = np.array([0xFA, 0xF8, 0xF3], float)
INK = np.array([0x1C, 0x1B, 0x19], np.uint8)


def ink_alpha(path):
    """紙=0，墨=1 の濃さ。紙の明るさは画像ごとに測り，地紋は消す"""
    g = np.asarray(Image.open(path).convert('L')).astype(float)
    paper = np.percentile(g, 60)
    a = np.clip((paper - 16 - g) / (paper - 16 - 40), 0, 1)
    a[a < 0.04] = 0
    return a


def crop(alpha, pad=0):
    ys, xs = np.where(alpha > 0.15)
    return alpha[max(0, ys.min() - pad):ys.max() + 1 + pad, max(0, xs.min() - pad):xs.max() + 1 + pad]


# ロゴ：墨色＋透過
logo = crop(ink_alpha(root / 'brand/logo-source.png'), 8)
im = np.zeros((*logo.shape, 4), np.uint8)
im[..., :3] = INK
im[..., 3] = (logo * 255).round().astype(np.uint8)
img = Image.fromarray(im, 'RGBA')
w = min(1200, img.width)
img = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
img.save(pub / 'logo.webp', quality=88, method=6)
print('logo.webp', img.size)

# アイコン：題字を紙色の正方形の中央に置く（ratio は題字の横幅が辺に占める割合）
mark = crop(ink_alpha(root / 'brand/icon-source.png'))


def icon(size, ratio, name):
    h, w = mark.shape
    s = size * ratio / max(h, w)
    gl = Image.fromarray((mark * 255).astype(np.uint8)).resize((round(w * s), round(h * s)), Image.LANCZOS)
    canvas = Image.new('L', (size, size), 0)
    canvas.paste(gl, ((size - gl.width) // 2, (size - gl.height) // 2))
    al = np.asarray(canvas).astype(float)[..., None] / 255
    rgb = (PAPER * (1 - al) + INK * al).round().astype(np.uint8)
    Image.fromarray(rgb, 'RGB').save(pub / name, optimize=True)
    print(name)


icon(512, 0.86, 'icon-512.png')
icon(192, 0.86, 'icon-192.png')
icon(512, 0.70, 'icon-maskable-512.png')  # Androidで丸く切り抜かれても四隅が欠けない大きさ
icon(180, 0.86, 'apple-touch-icon.png')
icon(48, 0.94, 'favicon.png')


# 共有したリンクのプレビュー画像（OGP）：1200×630 の紙色に題字を置く
OG_W, OG_H = 1200, 630
og = Image.new('RGB', (OG_W, OG_H), tuple(int(c) for c in PAPER))
lw = 860
mark = img.resize((lw, round(img.height * lw / img.width)), Image.LANCZOS)
og.paste(mark, ((OG_W - mark.width) // 2, (OG_H - mark.height) // 2 - 20), mark)
# 下に墨の細い罫
rule = Image.new('RGB', (lw, 3), tuple(int(c) for c in INK))
og.paste(rule, ((OG_W - lw) // 2, (OG_H + mark.height) // 2 + 30))
og.save(pub / 'og.png', optimize=True)
print('og.png', og.size)
