from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parents[1]
dest = root / "hint-preview"
if dest.exists():
    raise SystemExit("hint-preview 已存在。請先保留或重新命名現有副本。")
essential = {9,10,12,13,15,16,20,27,28,31,33,34,38,40,44,46,47,48,50,53,54,56,58,60,61,69,73,75}
pattern = re.compile(r'<(p|span|div|small|li)\b[^>]*(?:form-hint|field-hint|preview-note)[^>]*>(.*?)</\1>', re.S)
files = sorted([*root.glob("*.html"), *(root / "js").glob("*.js"), root / "scripts/build_pages.py"])
shutil.copytree(root / "js", dest / "js")
shutil.copytree(root / "css", dest / "css")
shutil.copytree(root / "assets", dest / "assets")
for f in root.glob("*.html"):
    if f.name != "提示文字審核.html":
        shutil.copy2(f, dest / f.name)
n = 0
for f in files:
    s = f.read_text(encoding="utf-8-sig")
    def replace(m):
        global n
        n += 1
        if n in essential:
            return m.group()
        tag = m.group()
        # 保留操作元件及由程式更新的狀態區。
        opening = tag.split(">", 1)[0]
        if re.search(r'\b(id|role|aria-live)\s*=', opening):
            return tag
        if re.search(r'<(?:button|input|select|a)\b', m.group(2)):
            return tag
        return tag.replace(opening, opening + ' hidden data-preview-removed', 1)
    s = pattern.sub(replace, s)
    target = dest / f.relative_to(root)
    if f.name == "build_pages.py":
        continue
    target.write_text(s, encoding="utf-8")
backend = dest / "js/backend.js"
s = backend.read_text(encoding="utf-8")
s = re.sub(r'const live = .*?;', 'const live = false;', s, count=1)
backend.write_text(s, encoding="utf-8")
content = dest / "js/content.js"
s = content.read_text(encoding="utf-8")
# 被隱藏的登入提示仍可由內容管理更新。避免選到其他段落。
content.write_text(s, encoding="utf-8")
with (dest / "css/style.css").open("a", encoding="utf-8") as out:
    out.write('\n[data-preview-removed]{display:none !important}\n')
print(f"本機副本已建立，處理 {n} 處提示。")
