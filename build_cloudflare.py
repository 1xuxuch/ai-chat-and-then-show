"""Stage the Cloudflare deployment from the existing Flask app and assets."""

from shutil import copyfile, rmtree

from flask import render_template

from app import ASSETS, ASSET_ROOT, ROOT, SEARCH_ASSETS, SEARCH_ROOT, app


def build():
    stage = ROOT / "cloudflare" / ".build"
    source = stage / "src"
    public = stage / "public"
    for directory in (source, public):
        if directory.resolve() != directory:
            raise ValueError(f"Unexpected deployment output path: {directory}")
        if directory.exists():
            rmtree(directory)
        directory.mkdir(parents=True)

    for module in ("app.py", "cloudflare_worker.py", "molecule_search.py", "structure_sources.py", "upstream.py"):
        copyfile(ROOT / module, source / module)

    search = public / "molecule-search"
    search.mkdir()
    for asset in ASSETS:
        copyfile(ASSET_ROOT / asset, public / asset)
    for asset in SEARCH_ASSETS:
        copyfile(SEARCH_ROOT / asset, search / asset)

    with app.test_request_context():
        index = render_template("index.html", demo=False)
        (public / "index.html").write_text(index, encoding="utf-8")
        (search / "index.html").write_text(index, encoding="utf-8")
        (search / "detail.html").write_text(render_template("detail.html", demo=False), encoding="utf-8")


if __name__ == "__main__":
    build()
