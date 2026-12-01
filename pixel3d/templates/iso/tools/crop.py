# 裁剪 + 放大截图局部：python tools/crop.py in.png out.png x y w h [scale]
# 需要 Pillow：pip install pillow
import sys
from PIL import Image
a = sys.argv
im = Image.open(a[1]); x, y, w, h = map(int, a[3:7]); s = float(a[7]) if len(a) > 7 else 2
im.crop((x, y, x + w, y + h)).resize((int(w * s), int(h * s)), Image.NEAREST).save(a[2])
