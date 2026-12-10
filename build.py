"""Assemble the single-file app (index.html) from src/.

The page runs as one self-contained HTML file. Source stays split by concern in src/:
  model.js      plasma/CSF/deposit PK/PD model, observation model, fitting, value of information
  spread.js     spatial spread-and-treat engine, counterfactual failure attribution, fixes
  data.js       evidence corpus, claims, regions, hypotheses, coverage
  content.js    drug mechanisms, failure modes, simulator presets
  spread_ui.js  Spread and treat, How drugs work, Why they fail views
  app.js        every other view, 3D atlas, assistant, routing
  shell.html    markup and styles, with placeholders for the scripts

Usage: python3 build.py
"""
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "src"
NODE_EXPORT = "if (typeof module !== 'undefined') module.exports"


def read(name: str) -> str:
    text = (SRC / name).read_text(encoding="utf-8")
    # Node test exports are disabled in the browser bundle.
    return text.replace(NODE_EXPORT, "if (false) module.exports")


def main() -> None:
    html = (SRC / "shell.html").read_text(encoding="utf-8")
    for marker, name in [
        ("/*@MODEL@*/", "model.js"),
        ("/*@DATA@*/", "data.js"),
        ("/*@SPREAD@*/", "spread.js"),
        ("/*@CONTENT@*/", "content.js"),
        ("/*@SPUI@*/", "spread_ui.js"),
        ("/*@APP@*/", "app.js"),
    ]:
        if marker not in html:
            raise SystemExit(f"missing placeholder {marker} in shell.html")
        html = html.replace(marker, read(name))
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out.name}: {len(html):,} bytes, {html.count(chr(10)):,} lines")


if __name__ == "__main__":
    main()
