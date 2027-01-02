"""Gives a built site its second language, only the deploy runs it: python3 assets/languages.py FOLDER

The pages in the repo are in one language. assets/words.txt has every text with its translation under it.
The first language comes at the normal address, English under /en/. The pictures, fonts and styles are shared.
The same file in the portfolio, Contact and mc-site repos."""

import pathlib
import posixpath
import re
import sys

WORDS = pathlib.Path(__file__).with_name("words.txt")
NAMES = {"nl": "Nederlands", "en": "English"}
# what people read or hear in a tag
SPOKEN = r"(?:alt|aria-label|title|placeholder|content|data-(?:title|warn|words|command|ticker|default|copied|copy-failed|name|qr-text|qr-close)[a-z-]*)"
TEXT = re.compile(rf'(?<=>)[^<>]+(?=<)|(?<=\s){SPOKEN}="[^"]*"')
SKIP = re.compile(r"<!--.*?-->|<(script|style)\b.*?</\1>", re.S)
FILES = re.compile(r'(?<=\s)(src|href|srcset|data-picture|data-tall|data-card)="([^"]*)"')
TOGGLE = re.compile(r'<a class="([^"]*\blang-toggle)"[^>]*>[^<]*</a>')
HERE = re.compile(r'(<link rel="canonical" href="|<meta property="og:url" content=")(https://[^/"]+/)')


def read_words():
    """The parts of words.txt: settings, pages, scripts, links and same."""
    parts = {}
    for block in re.split(r"^## ", WORDS.read_text(encoding="utf-8"), flags=re.M)[1:]:
        title, _, body = block.partition("\n")
        name = title.partition(":")[0].strip()
        groups = [group.splitlines() for group in re.split(r"\n\s*\n", body.strip("\n")) if group.strip()]
        for group in groups:
            if name in ("pages", "scripts", "links") and len(group) != 2:
                sys.exit(f"words.txt: not two lines: {group}")
        parts[name] = [line for group in groups for line in group] if name in ("settings", "same") else dict(groups)
    return parts


def translate_page(page, words, missing, used):
    """Every text and every spoken attribute, but nothing in scripts or comments."""

    def swap(found):
        whole = found[0]
        name, text = re.match(rf'({SPOKEN}="|)(.*)', whole, re.S).groups()
        key = " ".join(text.strip('"').split())
        if key in words:
            used.add(key)
            # only the text, the name of an attribute can hold the same word
            return name + text.replace(text.strip('"').strip(), words[key])
        if len(key.split()) > 3 and not key.startswith(("http", "default-src", "width=", "0;")):
            missing.add(key)
        return whole

    kept = []
    page = SKIP.sub(lambda found: kept.append(found[0]) or f"<!--{len(kept) - 1}-->", page)
    page = TEXT.sub(swap, page)
    return re.sub(r"<!--(\d+)-->", lambda found: kept[int(found[1])], page)


def move_files(page):
    """A page one folder deeper: shared files are one step further, pages and scripts come along."""

    def one(address):
        place = address.partition("#")[0].partition("?")[0]
        stays = not place or re.match(r"[a-z]+:|/", place) or place.endswith((".html", "/")) or "scripts/" in place
        return address if stays else "../" + address

    return FILES.sub(lambda found: '%s="%s"' % (found[1], ", ".join(one(part) for part in found[2].split(", ")) if found[1] == "srcset" else one(found[2])), page)


def main(root):
    parts = read_words()
    source, first = parts["settings"][0].split()
    other = "en" if source == "nl" else "nl"
    pages = {path.relative_to(root): path.read_text(encoding="utf-8") for path in root.rglob("*.html")}
    scripts = {path.relative_to(root): path.read_text(encoding="utf-8") for path in root.rglob("*.js")}
    missing, used, unused = set(), set(), set(parts["scripts"])

    for language in ("nl", "en"):
        folder = "" if language == first else language
        target = "en" if language == "nl" else "nl"
        for name, text in scripts.items():
            if language == other:
                for before, after in parts["scripts"].items():
                    if before in text:
                        unused.discard(before)
                        text = text.replace(before, after)
            path = root / folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        for name, page in pages.items():
            # github shows one 404 page for the whole site
            if folder and name.name == "404.html":
                continue
            page = re.sub(r'<html lang="[a-z]+"', f'<html lang="{language}"', page, count=1)
            if language == other:
                page = translate_page(page, parts["pages"], missing, used)
            for start, end in parts["links"].items():
                if end.endswith(language):
                    page = re.sub(rf'href="{re.escape(start)}(?=[/"])', f'href="{end}', page)
            if folder:
                page = HERE.sub(rf"\1\2{folder}/", move_files(page))
            found = re.search(r'<link rel="canonical" href="(https://[^/"]+/)([^"]*)">', page)
            if found:
                place = found[2].removeprefix(folder + "/") if folder else found[2]
                links = "".join(f'\n    <link rel="alternate" hreflang="{code}" href="{found[1]}{"" if code == first else code + "/"}{place}">' for code in NAMES)
                page = page.replace(found[0], found[0] + links)
            here = posixpath.join(folder, str(name.parent))
            there = posixpath.join("" if target == first else target, "index.html" if name.name == "404.html" else str(name))
            address = "/" + there if name.name == "404.html" else posixpath.relpath(there, here or ".")
            address = address.removesuffix("index.html") or "./"
            link = f'href="{address}" hreflang="{target}" lang="{target}" title="{NAMES[target]}" aria-label="{target}, {NAMES[target]}"'
            page = TOGGLE.sub(rf'<a class="\1" {link}>{target}</a>', page)
            path = root / folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(page, encoding="utf-8")

    sitemap = root / "sitemap.xml"
    if sitemap.is_file():
        text = sitemap.read_text(encoding="utf-8")
        second = re.sub(r"(<loc>https://[^/]+/)", rf"\1{'en' if first == 'nl' else 'nl'}/", "".join(re.findall(r"  <url>.*?</url>\n", text, re.S)))
        sitemap.write_text(text.replace("</urlset>", second + "</urlset>"), encoding="utf-8")
    for text in sorted(missing - set(parts["same"])):
        print(f"::warning::not in words.txt: {text}")
    for text in sorted(unused | set(parts["pages"]) - used):
        print(f"::warning::in words.txt, but not on the site any more: {text}")
    print(f"{len(pages)} pages in two languages, {len(missing - set(parts['same']))} texts not translated")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
