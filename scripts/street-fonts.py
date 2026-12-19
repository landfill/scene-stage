# 거리용 부분 글꼴 한 벌을 만든다(scripts/street-fonts.mjs가 부른다, #102).
# @fontsource의 한 굵기 CSS에서 필요한 글자를 담은 조각들만 골라 합친 뒤, 그 글자만 남겨 woff2로 쓴다.
# 표준 출력: 실제로 담긴 코드포인트 목록(JSON)
#   python street-fonts.py <fontsource CSS> <글자 파일> <출력 woff2> [--hangul]
import json
import os
import re
import sys
import tempfile

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

css_path, text_path, out_path = sys.argv[1:4]
text = open(text_path, encoding="utf8").read()
# 자막용 글꼴은 한글만 합친다. 영문과 기호는 기존 라틴 글꼴의 힌팅을 유지한다.
if sys.argv[4:] == ["--hangul"]:
    text = "".join(c for c in text if "가" <= c <= "힣")
need = {ord(c) for c in text}
base = os.path.dirname(css_path)
css = open(css_path, encoding="utf8").read()

files = []
for m in re.finditer(r"src: url\((\./files/[^)]+?\.woff2)\)[^}]*?unicode-range: ([^;]+);", css, re.S):
    cps = set()
    for part in m.group(2).split(","):
        lo, _, hi = part.strip()[2:].partition("-")
        cps.update(range(int(lo, 16), int(hi or lo, 16) + 1))
    if cps & need:
        files.append(os.path.join(base, m.group(1)))

with tempfile.TemporaryDirectory() as tmp:
    ttfs = []
    for i, f in enumerate(files):
        font = TTFont(f)
        font.flavor = None
        p = os.path.join(tmp, f"{i}.ttf")
        font.save(p)
        ttfs.append(p)
    merged = Merger().merge(ttfs) if len(ttfs) > 1 else TTFont(ttfs[0])
    opts = subset.Options()
    opts.layout_features = ["*"]
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(merged)
    merged.flavor = "woff2"
    merged.save(out_path)
    print(json.dumps(sorted(c for c in merged.getBestCmap().keys() if c in need)))
