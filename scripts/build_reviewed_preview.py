from pathlib import Path
import re
import shutil
import html

root = Path(__file__).resolve().parents[1]
dest = root / "hint-preview-reviewed"
if dest.exists():
    raise SystemExit("審核副本已存在，請先保留或重新命名現有副本。")
remove = {
    19: "下方已有幹部工具，重複指引。",
    22: "社員制度及活動報名入口已有說明。",
    25: "欄位已帶入資料，可直接查看。",
    32: "編輯表單已有活動需要報名選項。",
    43: "跨頁操作說明可由選單與頁面入口取代。",
    49: "匯出按鈕已清楚標示操作。",
    63: "預覽圖可直接確認封面效果。",
    66: "Google 登入按鈕已表明登入方式。",
    68: "首次登入標題已說明需要補資料。",
    72: "與登入頁說明重複的建置模板。",
    74: "與首次登入說明重複的建置模板。",
}
files = sorted([*root.glob("*.html"), *(root / "js").glob("*.js"), root / "scripts/build_pages.py"])
pattern = re.compile(r'<(p|span|div|small|li)\b[^>]*(?:form-hint|field-hint|preview-note)[^>]*>(.*?)</\1>', re.S)
for folder in ("js", "css", "assets"):
    shutil.copytree(root / folder, dest / folder)
for f in root.glob("*.html"):
    if f.name != "提示文字審核.html":
        shutil.copy2(f, dest / f.name)
n = 0
backup = ["# 已隱藏提示備份", "", "僅套用於 hint-preview-reviewed 本機副本。原始網站檔案保留原文。", ""]
for f in files:
    s = f.read_text(encoding="utf-8-sig")
    def replace(m):
        global n
        n += 1
        if n not in remove:
            return m.group()
        opening = m.group().split(">", 1)[0]
        if re.search(r'\b(id|role|aria-live)\s*=', opening) or re.search(r'<(?:button|input|select|a)\b', m.group(2)):
            return m.group()
        line = s.count("\n", 0, m.start()) + 1
        body = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', m.group(2)))).strip()
        rel = f.relative_to(root).as_posix()
        if n == 22:
            body += "（預設文案：還不是社員也可以先用 Google 登入，在活動開放非社員報名時報名。）"
        backup.extend([f"## H{n:03} · {rel}:{line}", "", f"原文：{body}", "", f"取捨：{remove[n]}", "", "原始標記", "", "```", m.group(), "```", ""])
        return m.group().replace(opening, opening + ' hidden data-preview-removed', 1)
    s = pattern.sub(replace, s)
    if f.name != "build_pages.py":
        (dest / f.relative_to(root)).write_text(s, encoding="utf-8")
backend = dest / "js/backend.js"
backend.write_text(re.sub(r'const live = .*?;', 'const live = false;', backend.read_text(encoding="utf-8"), count=1), encoding="utf-8")
with (dest / "css/style.css").open("a", encoding="utf-8") as out:
    out.write('\n[data-preview-removed]{display:none !important}\n')
(root / "剔除提示備份.md").write_text("\n".join(backup), encoding="utf-8")
print("Reviewed preview and backup created.")
