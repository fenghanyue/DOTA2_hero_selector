"""Bundle the local draft picker and its statistics into a standalone HTML file."""
import argparse
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"


def bundle(web):
    page = (web / "index.html").read_text(encoding="utf8")
    style = (web / "style.css").read_text(encoding="utf8")
    page = page.replace('<link href="style.css" rel="stylesheet">', f"<style>{style}</style>")
    scripts = []
    for name in ("heroes.js", "model.js", "recommend.js", "app.js"):
        tag = f'<script defer src="{name}"></script>'
        if page.count(tag) != 1:
            raise ValueError(f"Expected a single script tag for {name}")
        page = page.replace(tag, "")
        code = (web / name).read_text(encoding="utf8")
        if "</script" in code.lower():
            raise ValueError(f"Cannot inline {name}")
        scripts.append(f"<script>\n{code}\n</script>")
    # Inline scripts execute immediately, so wait for all DOM nodes.
    return page.replace("</body>", "\n".join([*scripts, "</body>"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.suffix.lower() != ".html" or args.output.resolve().is_relative_to(WEB):
        parser.error("Choose an .html file outside web/")
    args.output.write_text(bundle(WEB), encoding="utf8")
