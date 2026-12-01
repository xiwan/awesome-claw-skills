#!/bin/bash
# 新建 t3ssel8r 风格像素项目：scripts/new_project.sh <iso|side> <目标目录> ["标题"]
#   iso  = 30° 俯视等距（可转 45°），岛屿示例场景
#   side = 横版平视 2D 效果（底层 3D，带视差层和镜像倒影），横版关卡示例
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
mode="${1:?用法: new_project.sh <iso|side> <目标目录> [标题]}"
dest="${2:?用法: new_project.sh <iso|side> <目标目录> [标题]}"
title="${3:-}"
src="$here/templates/$mode"
[ -d "$src" ] || { echo "未知模式：$mode（可选 iso / side）" >&2; exit 1; }
if [ -e "$dest" ] && [ -n "$(ls -A "$dest" 2>/dev/null)" ]; then echo "目标目录已存在且非空：$dest" >&2; exit 1; fi
mkdir -p "$dest/shots"
cp -R "$src/." "$dest/"
if [ -n "$title" ]; then
python3 - "$dest/index.html" "$title" <<'PY'
import re, sys
p, t = sys.argv[1], sys.argv[2]
s = open(p, encoding='utf-8').read()
s = re.sub(r'<title>.*?</title>', f'<title>{t}</title>', s, count=1)
s = re.sub(r'<div class="t">.*?</div>', f'<div class="t">{t}</div>', s, count=1)
open(p, 'w', encoding='utf-8').write(s)
PY
fi
echo "已创建 ${dest}（${mode}）"
echo "  打开:   open \"$dest/index.html\""
echo "  截图:   (cd \"$dest\" && node tools/shot.mjs shots/a.png \"t=9.5\" 1440 900 2 --steps 40)"
