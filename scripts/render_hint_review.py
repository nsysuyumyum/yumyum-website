from pathlib import Path
import html
import re

root = Path(__file__).resolve().parents[1]
source = (root / "提示文字清單.md").read_text(encoding="utf-8")
source = source.split("## 其他可能被視為提示的文字")[0]
parts = []
for line in source.splitlines():
    if line.startswith("### "):
        parts.append("<h2>" + html.escape(line[4:]) + "</h2>")
    elif line.startswith("- "):
        marked = "🟨" in line
        clean = re.sub(r'</?mark[^>]*>', '', line[2:]).replace("🟨 ", "")
        match = re.search(r'\*\*([^*]+)\*\*', clean)
        if not match:
            continue
        key = match.group(1)
        body = clean[match.end():].strip()
        parts.append('<article class="' + ("keep" if marked else "") + '"><strong>' +
                     html.escape(key) + '</strong> ' + ('<b>建議保留</b>' if marked else '') +
                     '<p>' + html.escape(body.lstrip(" ·")) + '</p></article>')
page = '''<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>提示文字審核</title><style>
body{font-family:system-ui,sans-serif;max-width:850px;margin:24px auto;padding:0 16px;color:#242424;background:#fff}
article{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin:8px 0;overflow-wrap:anywhere}
article.keep{background:#ffe59a;border-color:#d4a830;color:#302300}
article p{margin:6px 0;white-space:pre-wrap} article b{font-size:.8rem}
h2{margin-top:28px;font-size:1.1rem}header{position:sticky;top:0;background:white;padding:12px 0;border-bottom:1px solid #ddd}
</style><header><h1>提示文字審核</h1><p>黃色底色表示建議保留。白底可優先審核。動態文字保留程式來源表示。</p></header>''' + "".join(parts) + "</html>"
review = root / "docs" / "提示文字審核.html"
review.parent.mkdir(exist_ok=True)
review.write_text(page, encoding="utf-8")
