# 毛筆の題字（brand/logo-source.png）から，サイトのロゴとアイコンを作る。
#   pip install numpy pillow scipy
#   python3 scripts/make-brand.py
# 出力：public/logo.webp（透過・墨色），public/ のアイコン一式（「道」の字を紙色の上に置く）
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

root = Path(__file__).resolve().parent.parent
src, pub = root / 'brand/logo-source.png', root / 'public'
PAPER = np.array([0xFA, 0xF8, 0xF3], float)
INK = np.array([0x1C, 0x1B, 0x19], np.uint8)

g = np.asarray(Image.open(src).convert('L')).astype(float)
a = np.clip((232 - g) / (232 - 40), 0, 1)  # 紙=0，墨=1（紙の地紋は消す）
a[a < 0.04] = 0


def crop(alpha, pad=0):
    ys, xs = np.where(alpha > 0.15)
    return alpha[max(0, ys.min() - pad):ys.max() + 1 + pad, max(0, xs.min() - pad):xs.max() + 1 + pad]


# ロゴ：墨色＋透過
logo = crop(a, 8)
im = np.zeros((*logo.shape, 4), np.uint8)
im[..., :3] = INK
im[..., 3] = (logo * 255).round().astype(np.uint8)
img = Image.fromarray(im, 'RGBA')
img = img.resize((1200, round(img.height * 1200 / img.width)), Image.LANCZOS)
img.save(pub / 'logo.webp', quality=88, method=6)
print('logo.webp', img.size)

# 「道」：つながった墨のかたまりのうち，横位置が「道」の範囲にあるものを集める
lab, _ = ndimage.label(a > 0.3)
keep = np.zeros(lab.max() + 1, bool)
W = a.shape[1]
for i, o in enumerate(ndimage.find_objects(lab)):
    cx = (o[1].start + o[1].stop) / 2 / W
    if 0.53 <= cx <= 0.737 and (o[0].stop - o[0].start) * (o[1].stop - o[1].start) > 2000:
        keep[i + 1] = True
d = crop(np.where(ndimage.binary_dilation(keep[lab], iterations=6), a, 0))


def icon(size, ratio, name):
    h, w = d.shape
    s = size * ratio / max(h, w)
    gl = Image.fromarray((d * 255).astype(np.uint8)).resize((round(w * s), round(h * s)), Image.LANCZOS)
    canvas = Image.new('L', (size, size), 0)
    canvas.paste(gl, ((size - gl.width) // 2, (size - gl.height) // 2))
    al = np.asarray(canvas).astype(float)[..., None] / 255
    rgb = (PAPER * (1 - al) + INK * al).round().astype(np.uint8)
    Image.fromarray(rgb, 'RGB').save(pub / name, optimize=True)
    print(name)


icon(512, 0.80, 'icon-512.png')
icon(192, 0.80, 'icon-192.png')
icon(512, 0.58, 'icon-maskable-512.png')  # Androidで丸く切り抜かれても収まる大きさ
icon(180, 0.78, 'apple-touch-icon.png')
icon(48, 0.92, 'favicon.png')
