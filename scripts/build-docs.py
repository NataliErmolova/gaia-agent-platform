"""Combine docs/*.md into one shareable HTML file and a PDF.

Usage (from the repo root):
    uv run --with markdown --with playwright python scripts/build-docs.py [out_dir]

Writes <out_dir>/gaia-platform-docs.html and .pdf (default out_dir: the repo's parent folder).
Mermaid diagrams are rendered in the PDF; the HTML renders them when opened with internet access.
"""
import html
import re
import sys
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
ORDER = [
    "overview.md", "architecture.md", "flows.md", "control-tower.md", "error-lifecycle.md",
    "error-prevention.md", "tbc-integration.md", "data-model.md", "api.md", "setup.md", "demo-scenarios.md", "roadmap.md",
]


def slug(name: str) -> str:
    return "doc-" + re.sub(r"[^a-z0-9]+", "-", name.lower().removesuffix(".md")).strip("-")


def convert(md_text: str) -> str:
    # Mermaid fences become <pre class="mermaid"> so mermaid.js renders them.
    md_text = re.sub(r"```mermaid\n(.*?)```", lambda m: f'<pre class="mermaid">{html.escape(m.group(1))}</pre>', md_text, flags=re.S)
    body = markdown.markdown(md_text, extensions=["tables", "fenced_code", "toc"])
    # Links between docs point at sections of this single page.
    body = re.sub(r'href="(?:\.\./)?(?:decisions/)?([\w.-]+\.md)(#[\w-]+)?"', lambda m: f'href="#{slug(m.group(1))}"', body)
    body = re.sub(r'href="decisions/"', 'href="#doc-decisions"', body)
    return body


def main() -> None:
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent
    files = [DOCS / n for n in ORDER if (DOCS / n).exists()]
    adrs = sorted((DOCS / "decisions").glob("*.md"))
    toc, sections = [], []
    for f in files:
        title = f.read_text().splitlines()[0].lstrip("# ").strip()
        toc.append(f'<li><a href="#{slug(f.name)}">{html.escape(title)}</a></li>')
        sections.append(f'<section id="{slug(f.name)}">{convert(f.read_text())}</section>')
    if adrs:
        toc.append('<li><a href="#doc-decisions">Decision records</a></li>')
        parts = "".join(f'<div id="{slug(a.name)}">{convert(a.read_text())}</div>' for a in adrs)
        sections.append(f'<section id="doc-decisions"><h1>Decision records</h1>{parts}</section>')

    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>GAIA Agent Platform: documentation</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root {{ color-scheme: light; }}
  body {{ font-family: -apple-system, "Segoe UI", Roboto, sans-serif; color:#1d2330; line-height:1.55; margin:0; }}
  main {{ max-width: 920px; margin: 0 auto; padding: 48px 32px; }}
  header.cover {{ border-bottom: 1px solid #e3e6ec; padding-bottom: 24px; margin-bottom: 24px; }}
  header.cover h1 {{ font-size: 34px; margin: 0 0 8px; }}
  header.cover p {{ color:#5b6475; margin: 0; }}
  section {{ page-break-before: always; padding-top: 8px; }}
  h1 {{ font-size: 28px; border-bottom: 2px solid #00a3e0; padding-bottom: 6px; }}
  h2 {{ font-size: 21px; margin-top: 32px; }} h3 {{ font-size: 17px; }}
  table {{ border-collapse: collapse; width: 100%; font-size: 13.5px; margin: 12px 0; }}
  th, td {{ border: 1px solid #dfe3ea; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ background: #f3f6fa; }}
  code {{ background: #f3f5f8; padding: 1px 4px; border-radius: 4px; font-size: 0.92em; }}
  pre {{ background: #f6f8fa; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12.5px; }}
  pre code {{ background: none; padding: 0; }}
  pre.mermaid {{ background: #fff; text-align: center; }}
  blockquote {{ border-left: 4px solid #00a3e0; margin: 12px 0; padding: 4px 14px; color: #3b4456; background:#f5fbfe; }}
  a {{ color: #0073b1; }}
  nav ol {{ columns: 2; }}
  @media print {{ main {{ padding: 0; }} a {{ color: inherit; text-decoration: none; }} }}
</style></head>
<body><main>
<header class="cover"><h1>GAIA Agent Platform</h1>
<p>AI agents you can trust with TBC payments: documentation. GAIA National AI Hackathon 2026.</p></header>
<nav><h2>Contents</h2><ol>{''.join(toc)}</ol></nav>
{''.join(sections)}
</main>
<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
  mermaid.initialize({{ startOnLoad: false, theme: "neutral" }});
  await mermaid.run({{ querySelector: "pre.mermaid" }});
  document.body.dataset.mermaidDone = "1";
</script>
</body></html>"""
    out_html = out_dir / "gaia-platform-docs.html"
    out_html.write_text(page)
    print(f"wrote {out_html}")

    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        pg = browser.new_page()
        pg.goto(out_html.as_uri())
        try:
            pg.wait_for_function("document.body.dataset.mermaidDone === '1'", timeout=30000)
        except Exception:
            print("warning: diagrams did not render (no internet?); PDF shows diagram source")
        out_pdf = out_dir / "gaia-platform-docs.pdf"
        pg.pdf(path=str(out_pdf), format="A4", print_background=True,
               margin={"top": "18mm", "bottom": "18mm", "left": "14mm", "right": "14mm"})
        browser.close()
    print(f"wrote {out_pdf}")


if __name__ == "__main__":
    main()
