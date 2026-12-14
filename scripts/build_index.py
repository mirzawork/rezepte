#!/usr/bin/env python3
"""Build data/recipes.json and fast Pinterest thumbnails from rezepte/*.md and Bilder/*.jpg."""

import glob
import json
import os
import re
from PIL import Image

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REZEPTE_DIR = os.path.join(REPO_ROOT, "rezepte")
BILDER_DIR = os.path.join(REPO_ROOT, "Bilder")
THUMBS_DIR = os.path.join(BILDER_DIR, "thumbs")
OUT_JSON = os.path.join(REPO_ROOT, "data", "recipes.json")

os.makedirs(THUMBS_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)


def parse_recipe(md_path: str) -> dict:
    txt = open(md_path, encoding="utf-8").read()
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", txt, re.S)
    if not m:
        raise ValueError(f"Missing YAML frontmatter in {md_path}")
    fm, body = m.group(1), m.group(2)

    def get_s(key: str) -> str:
        mm = re.search(rf'^{key}:\s*"?(.*?)"?$', fm, re.M)
        v = mm.group(1).strip() if mm else ""
        return "" if v in ("null", "None") else v

    tags = [t.strip().strip('"').strip("'") for t in re.findall(r"^\s*-\s+(.+)$", fm, re.M)]

    intro, zutaten, schritte, tipps, naehrwerte = "", [], [], [], []
    cur = "intro"
    for raw in body.splitlines():
        l = raw.strip()
        if re.match(r"^##\s+Zutaten", l, re.I):
            cur = "zutaten"
            continue
        if re.match(r"^##\s+Zubereitung", l, re.I):
            cur = "zubereitung"
            continue
        if re.match(r"^##\s+Nährwerte", l, re.I):
            cur = "nutr"
            continue
        if re.match(r"^##\s+Serviervorschläge|^##\s+Tipps", l, re.I):
            cur = "tipps"
            continue
        if cur == "intro" and l.startswith("*") and l.endswith("*") and not l.startswith("**"):
            intro = l[1:-1]
        elif cur == "zutaten":
            if l.startswith("### "):
                zutaten.append(l)
            elif l.startswith("- "):
                zutaten.append(l[2:])
        elif cur == "zubereitung":
            sm = re.match(r"^\d+\.\s+(.+)$", l)
            if sm:
                schritte.append(sm.group(1))
            elif l.startswith("### "):
                schritte.append(l)
        elif cur == "nutr" and l.startswith("|") and not l.startswith("| Nährwert") and not l.startswith("| :---"):
            cols = [c.strip() for c in l.strip("|").split("|")]
            if len(cols) >= 2 and cols[0]:
                naehrwerte.append({"label": cols[0], "value": cols[1]})
        elif cur == "tipps" and l.startswith("- "):
            tipps.append(l[2:])

    slug = get_s("slug") or os.path.basename(md_path)[:-3]
    img_path = os.path.join(BILDER_DIR, f"{slug}.jpg")
    thumb_path = os.path.join(THUMBS_DIR, f"{slug}.jpg")

    tw, th = 520, 520
    if os.path.exists(img_path):
        im = Image.open(img_path)
        if im.mode != "RGB":
            im = im.convert("RGB")
        w, h = im.size
        # Optimize full image if oversized (>1400px)
        if max(w, h) > 1400:
            im_full = im.copy()
            im_full.thumbnail((1400, 1400), Image.LANCZOS)
            im_full.save(img_path, format="JPEG", quality=86, optimize=True)
        # Generate crisp thumbnail keeping exact natural aspect ratio
        scale = min(520 / w, 780 / h, 1.0)
        tw, th = max(1, int(w * scale)), max(1, int(h * scale))
        im_thumb = im.resize((tw, th), Image.LANCZOS) if scale < 1.0 else im
        im_thumb.save(thumb_path, format="JPEG", quality=80, optimize=True)

    return {
        "slug": slug,
        "titel": get_s("titel") or slug,
        "kategorie": get_s("kategorie") or "Hauptspeise",
        "tags": tags,
        "portionen": get_s("portionen"),
        "prep": int(get_s("vorbereitungszeit_min") or 0),
        "cook": int(get_s("kochzeit_min") or 0),
        "total": int(get_s("gesamtzeit_min") or 0),
        "kcal": get_s("kalorien_pro_portion"),
        "quelle": get_s("quelle_url"),
        "plattform": get_s("quelle_plattform"),
        "hinzugefuegt": get_s("hinzugefuegt"),
        "anpassungen": get_s("anpassungen"),
        "intro": intro,
        "zutaten": zutaten,
        "schritte": schritte,
        "naehrwerte": naehrwerte,
        "tipps": tipps,
        "thumb": f"Bilder/thumbs/{slug}.jpg",
        "img": f"Bilder/{slug}.jpg",
        "w": tw,
        "h": th,
    }


def write_bring_recipe_page(r: dict, out_dir: str):
    """Generate a minimal Schema.org Recipe JSON-LD page so Bring! official deeplink can import any recipe."""
    import html as html_mod

    site_base = "https://mirzawork.github.io/rezepte"
    clean_ings = [
        re.sub(r"\*\*|\*", "", z).strip()
        for z in (r.get("zutaten") or [])
        if z and not z.startswith("### ")
    ]
    clean_steps = [
        {"@type": "HowToStep", "text": re.sub(r"\*\*|\*", "", s).strip()}
        for s in (r.get("schritte") or [])
        if s and not s.startswith("### ")
    ]
    ld = {
        "@context": "https://schema.org",
        "@type": "Recipe",
        "name": r["titel"],
        "author": {"@type": "Person", "name": "Mahlzeit!"},
        "image": [f"{site_base}/{r['img']}"],
        "recipeYield": r.get("portionen") or "4 Portionen",
        "recipeCategory": r.get("kategorie") or "Hauptspeise",
        "recipeIngredient": clean_ings,
        "recipeInstructions": clean_steps,
    }
    ld_json = json.dumps(ld, ensure_ascii=False).replace("</", "<\\/")
    title_esc = html_mod.escape(r["titel"])
    slug_esc = html_mod.escape(r["slug"])
    page = f"""<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link rel="icon" type="image/svg+xml" href="../favicon.svg" />
<title>{title_esc} – Mahlzeit!</title>
<script type="application/ld+json">{ld_json}</script>
<meta http-equiv="refresh" content="0; url=../#{slug_esc}" />
</head>
<body>
<h1>{title_esc}</h1>
<p><a href="../#{slug_esc}">Zum Rezept öffnen</a></p>
</body>
</html>
"""
    with open(os.path.join(out_dir, f"{r['slug']}.html"), "w", encoding="utf-8") as f:
        f.write(page)


def main():
    md_files = sorted(
        p for p in glob.glob(os.path.join(REZEPTE_DIR, "*.md"))
        if os.path.basename(p).upper() != "INDEX.MD"
    )
    recipes = [parse_recipe(p) for p in md_files]
    recipes.sort(key=lambda r: r["titel"].lower())

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(recipes, f, ensure_ascii=False, separators=(",", ":"))

    bring_dir = os.path.join(REPO_ROOT, "r")
    os.makedirs(bring_dir, exist_ok=True)
    for r in recipes:
        write_bring_recipe_page(r, bring_dir)

    print(f"Built {OUT_JSON} with {len(recipes)} recipes, thumbnails, and Bring! JSON-LD pages.")


if __name__ == "__main__":
    main()
