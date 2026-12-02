# 拼主角设定图：python tools/hero_sheet.py [取帧目录] [输出 png]
# 先跑 node tools/hero_sheet.mjs <取帧目录>；色板直接从 js/meshes.js 读，改了颜色重跑即可
import json, os, re, sys
from PIL import Image, ImageDraw, ImageFont

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'shots', 'hero')
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(root, 'shots', 'hero_sheet.png')
FONT = '/System/Library/Fonts/Hiragino Sans GB.ttc'
f = lambda s, b=True: ImageFont.truetype(FONT, s, index=2 if b else 0)
BG, INK, AMBER, DIM = (22, 24, 34), (236, 230, 214), (255, 217, 138), (150, 146, 138)

ramps = {}
src_js = open(os.path.join(root, 'js', 'meshes.js'), encoding='utf-8').read()
for m in re.finditer(r"\[('#[0-9a-f]{6}'(?:, '#[0-9a-f]{6}'){4})\], // (\w+)", src_js):
    ramps[m.group(2)] = [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in re.findall(r"#([0-9a-f]{6})", m.group(1)) for h in ['#' + h]]

C = 240  # 每格边长
rows = [
    ('转面', ['turn_front', 'turn_34', 'turn_side', 'turn_back34', 'turn_back', 'turn_drawn'], ['正面', '3/4 侧', '侧面', '3/4 背', '背面', '拔剑架势']),
    ('走 / 跑', ['walk_0', 'walk_1', 'walk_2', 'walk_3', 'run_0', 'run_1', 'run_2', 'run_3'], ['走 1', '走 3', '走 5', '走 7', '跑 1', '跑 3', '跑 5', '跑 7']),
    ('三段连斩', ['slash1_0', 'slash1_2', 'slash2_2', 'slash2_3', 'slash3_0', 'slash3_1', 'slash3_2', 'slash3_3'], ['横斩·蓄', '横斩·出', '反手·出', '反手·收', '跃起', '高举', '下劈', '落地']),
    ('回旋斩 / 举盾', ['charge_0', 'charge_1', 'spin_0', 'spin_1', 'spin_2', 'spin_3', 'guard_0', 'guard_1'], ['蓄力', '蓄满', '转 1', '转 2', '转 3', '收势', '举盾 3/4', '举盾 正']),
    ('翻滚 宝物\n收剑', ['roll_0', 'roll_1', 'roll_2', 'roll_3', 'itemget_1', 'itemget_2', 'sheathe_1', 'sheathe_3'], ['翻滚 1', '翻滚 2', '翻滚 3', '起身', '举起', '展示', '收剑', '收好']),
]
PALETTE = [('TUNIC', '靛蓝短褂'), ('CAPE', '青绿斗篷'), ('HAIR', '栗红头发'), ('SCARF', '红发绳·盾纹'), ('SKIN', '皮肤'),
           ('CLOTH', '米白腰带·绑腿'), ('LEATHER', '皮靴·护腕·剑鞘'), ('METAL', '剑身·铁箍'), ('BRASS', '护手·包角'), ('GEM', '晶石')]

LW, PAD = 230, 30
W = LW + 8 * C + PAD * 2
H = 150 + len(rows) * (C + 56) + 210
img = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(img)
d.text((PAD, 30), '阿岚 · 主角设定', font=f(56), fill=AMBER)
d.text((PAD + 470, 52), '原创角色 · 三维方块拼装 · 游戏内实时渲染截取（12 fps 跳帧，走跑 8 姿势 / 周期）', font=f(26, False), fill=DIM)
y = 140
for title, names, caps in rows:
    d.multiline_text((PAD, y + C // 2 - 20 * (title.count('\n') + 1)), title, font=f(32), fill=INK, spacing=10)
    for i, (n, cap) in enumerate(zip(names, caps)):
        p = os.path.join(src, n + '.png')
        x = PAD + LW + i * C
        if os.path.exists(p):
            im = Image.open(p).convert('RGB').resize((C - 10, C - 10), Image.NEAREST)
            img.paste(im, (x + 5, y))
        d.rectangle([x + 5, y, x + C - 6, y + C - 11], outline=(60, 62, 76), width=2)
        tw = d.textlength(cap, font=f(24, False))
        d.text((x + C // 2 - tw / 2, y + C - 4), cap, font=f(24, False), fill=DIM)
    y += C + 56
d.text((PAD, y + 10), '色板（每种材质 5 级：最暗 / 阴影 / 基色 / 亮 / 高光）', font=f(30), fill=INK)
y += 64
for i, (k, name) in enumerate(PALETTE):
    x = PAD + (i % 5) * ((W - PAD * 2) // 5)
    yy = y + (i // 5) * 66
    for j, c in enumerate(ramps.get(k, [])):
        d.rectangle([x + j * 34, yy, x + j * 34 + 32, yy + 40], fill=c)
    d.text((x + 182, yy + 6), name, font=f(24, False), fill=INK)
img.save(out)
print('wrote', out, img.size)
