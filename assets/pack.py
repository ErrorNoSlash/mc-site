"""Makes the built site small, only the deploy runs it: python3 assets/pack.py FOLDER

A page's own scripts become one file and so do its stylesheets, then minify (github.com/tdewolff/minify)
takes out the spaces and comments. The files in the repo stay as they are.
The same file in the portfolio, Contact, mc-site, blog and docs repos."""

import hashlib
import pathlib
import re
import subprocess
import sys
from urllib.parse import urlparse

SCRIPT = re.compile(r'<script src="([^"]+)"( defer)?></script>')
STYLE = re.compile(r'<link rel="stylesheet" href="([^"]+)"()>')
BETWEEN = re.compile(r"(\s|<!--.*?-->)*", re.S)


def kind(found):
    """Only tags of one kind go together: the same words and folder, or all somewhere in scripts/."""
    folder = found[1].rpartition("/")[0]
    return re.sub(r"(^|/)scripts/.*", r"\1scripts", folder), found[2]


def runs(page, tag):
    """The tags of one kind that stand right behind each other."""
    group = []
    for found in tag.finditer(page):
        if group and kind(group[-1]) == kind(found) and BETWEEN.fullmatch(page, group[-1].end(), found.start()):
            group.append(found)
            continue
        yield group
        group = [found]
    yield group


def file_of(address, path, root):
    """The file behind an address in a page."""
    place = urlparse(address).path
    return root / place.lstrip("/") if place.startswith("/") else path.parent / place


def join(page, path, root, tag, glue):
    """Puts one file in the place of every run of tags, in the folder of the first one."""
    for group in reversed(list(runs(page, tag))):
        files = [file_of(found[1], path, root) for found in group]
        if len(files) < 2 or not all(file.is_file() for file in files):
            continue
        text = glue.join(file.read_text(encoding="utf-8") for file in files)
        name = "pack-" + hashlib.sha256(text.encode()).hexdigest()[:10] + files[0].suffix
        (files[0].parent / name).write_text(text, encoding="utf-8")
        address = group[0][1].rpartition("/")[0] + "/" + name
        page = page[: group[0].start()] + group[0][0].replace(group[0][1], address) + page[group[-1].end() :]
    return page


def main(root):
    pages = sorted(root.rglob("*.html"))
    if not pages:
        sys.exit(f"no pages in {root}")
    for path in pages:
        page = path.read_text(encoding="utf-8")
        page = join(page, path, root, SCRIPT, "\n;\n")
        page = join(page, path, root, STYLE, "\n")
        path.write_text(page, encoding="utf-8")
    files = [str(file) for kind in ("*.js", "*.css") for file in sorted(root.rglob(kind)) if ".min." not in file.name]
    subprocess.run(["minify", "--quiet", "--inplace", *files], check=True)
    print(f"{len(pages)} pages, {len(files)} files made smaller")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
