from pathlib import Path
import re
import html

root = Path(__file__).resolve().parents[1]
files = sorted([*root.glob("*.html"), *(root / "js").glob("*.js"), root / "scripts/build_pages.py"])
pattern = re.compile(r'<(p|span|div|small|li)\b[^>]*(?:form-hint|field-hint|preview-note)[^>]*>(.*?)</\1>', re.S)
out = ["# 全站提示小字清單", "", "依目前工作區程式碼盤點。包含條件式與後台提示，未查詢正式資料庫。", "",
       "編號供勾選刪改。動態內容以程式運算式表示；發布過的文案可能與預設值不同。", "",
       '<mark style="background-color:#ffe59a;color:#302300">黃色底色</mark> 表示建議保留資訊，優先保障付款、期限、個資、權限與不可逆操作。未標色項目可優先審核；標色也可以縮短或合併。', "",
       "## 固定與條件式小字", ""]
essential = {9,10,12,13,15,16,20,27,28,31,33,34,38,40,44,46,47,48,50,53,54,56,58,60,61,69,73,75}
def highlight(value):
    return '🟨 <mark style="background-color:#ffe59a;color:#302300">' + value + '</mark>'
seen = set()
n = 0
for f in files:
    s = f.read_text(encoding="utf-8-sig")
    matches = list(pattern.finditer(s))
    if not matches:
        continue
    rel = f.relative_to(root).as_posix()
    out += [f"### {rel}", ""]
    for m in matches:
        line = s.count("\n", 0, m.start()) + 1
        body = re.sub(r'<[^>]+>', '', m.group(2))
        body = html.unescape(re.sub(r'\s+', ' ', body)).strip()
        if not body:
            body = "由程式動態填入，請查看原始位置"
        n += 1
        label = f"**H{n:03}** · {body}"
        out.append("- " + (highlight(label) if n in essential else label))
        out.append(f"  [{rel}:{line}]({rel}#L{line})")
    out.append("")
out += ["## 動態提示來源", "",
        "以下為小字中使用的可編輯預設文案。實際顯示依發布內容與使用者狀態而定。", "",
        "請參閱 [js/content.js](js/content.js) 的 signup、member、home、login 欄位。", ""]
s = (root / "js/content.js").read_text(encoding="utf-8-sig")
for section in ("home", "login", "member", "signup"):
    start = re.search(r'\b' + section + r'\s*:\s*\[', s).start()
    end = s.index('    }]', start)
    block = s[start:end].split("\n", 1)[1]
    out += [f"### {section}", ""]
    for m in re.finditer(r'(\w+):\["([^"]+)","((?:[^"\\]|\\.)*)"', block):
        key, label, value = m.groups()
        entry = f"**{section}.{key}**（{label}）{value.replace(chr(92)+'n', '／')}"
        required = section == "member" and key in {"system","pending","overdue","chosen","member"} or section == "signup" and key in {"reserve","lottery","queue","pay","review","change"} or section == "login" and key == "note" or section == "home" and key == "noAlbumDetail"
        out.append("- " + (highlight(entry) if required else entry))
    out.append("")
out += ["## 其他可能被視為提示的文字", "",
        "狀態框、錯誤訊息、欄位驗證、對話框與按鈕旁說明並非全部使用小字樣式。以下提供位置，供一起檢查。", ""]
terms = re.compile(r'notice-box|\.textContent\s*=|\b(?:alert|confirm)\(|setCustomValidity|\bhint\s*:')
for f in sorted((root / "js").glob("*.js")):
    lines = f.read_text(encoding="utf-8-sig").splitlines()
    hits = [(i, line.strip()) for i, line in enumerate(lines, 1) if terms.search(line)]
    if not hits:
        continue
    rel = f.relative_to(root).as_posix()
    out += [f"### {rel}", ""]
    for i, line in hits:
        out.append(f"- [{rel}:{i}]({rel}#L{i}) `{line.replace(chr(96), chr(39))}`")
    out.append("")
(root / "提示文字清單.md").write_text("\n".join(out), encoding="utf-8")
print(f"Collected {n} hint elements")
