"""Collect source-labeled catalog candidates. This script makes no database or R2 writes."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import urlopen


DATASET = "wargoninnovation/clothingdatasetsecondhand"
SOURCE = "https://zenodo.org/records/13788681"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
VIEWER = f"https://huggingface.co/datasets/{DATASET}/viewer"
BRANDS = {
    name.casefold(): name
    for name in (
        "Adidas", "H&M", "Diesel", "Nike", "Zara", "Calvin Klein", "COS",
        "Massimo Dutti", "Levi's", "Mango", "Armani", "Reebok", "Ralph Lauren",
        "Balmain", "Puma", "Gucci", "Patagonia", "Louis Vuitton", "Lacoste",
        "The North Face", "Fendi", "Burberry", "Vans", "Balenciaga", "Kenzo",
    )
}
BRANDS.update({
    "boss, hugo boss": "Hugo Boss",
    "dolce & gabbana (d&g)": "Dolce & Gabbana",
    "ermenegildo zegna": "Zegna",
})
CATEGORIES = {
    "dress": "Váy liền thân", "sweater": "Áo len", "t-shirt": "Áo thun",
    "jeans": "Quần Jeans", "skirt": "Chân váy", "shirt": "Áo sơ mi",
    "hoodie": "Áo Hoodie", "shorts": "Quần Short", "blazer": "Áo Blazer",
    "denim jacket": "Áo khoác Denim",
}


def label(value):
    return str(value or "").strip().casefold()


def fetch(endpoint, split, **params):
    query = urlencode(dict(dataset=DATASET, config="default", split=split, **params))
    url = f"https://datasets-server.huggingface.co/{endpoint}?{query}"
    for attempt in range(3):
        try:
            with urlopen(url, timeout=40) as response:
                return json.load(response)
        except (URLError, TimeoutError) as error:
            if attempt == 2 or (isinstance(error, HTTPError) and error.code not in {429, 500, 502, 503, 504}):
                raise
            sleep(2 ** attempt)


def collect_brand(job):
    split, brand_id, source_brand, types = job
    brand = BRANDS[label(source_brand)]
    where = f'"brand" = {brand_id} AND "image_type" = \'front\''
    offset = 0
    candidates = []
    while True:
        page = fetch("filter", split, where=where, offset=offset, length=100)
        rows = page["rows"]
        for entry in rows:
            row = entry["row"]
            if row["brand"] != brand_id or row["image_type"] != "front":
                raise RuntimeError(f"Source filter mismatch for {split}/{brand_id}")
            category = CATEGORIES.get(label(types[row["type"]])) if row["type"] is not None else None
            image = (row.get("image") or {}).get("src")
            brand_text = label(row.get("brandtext"))
            if (
                not category or not image or row.get("brand_missing") is not False
                or (brand_text and brand_text != label(brand) and BRANDS.get(brand_text) != brand)
            ):
                continue
            asset = urlsplit(image)
            if asset.scheme != "https" or asset.hostname != "datasets-server.huggingface.co":
                continue
            index = entry["row_idx"]
            candidates.append({
                "id": f"wargon-{split}-{index}",
                "rowUrl": f"{VIEWER}/default/{split}?row={index}",
                "split": split,
                "rowIndex": index,
                "brand": brand,
                "sourceBrand": source_brand,
                "category": category,
                "sourceType": types[row["type"]],
                "filename": row["filename"],
                "sourceImagePath": asset.path,
            })
        offset += len(rows)
        if offset >= page["num_rows_total"]:
            return candidates
        if not rows:
            raise RuntimeError(f"Incomplete source results for {split}/{brand_id}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--brand", action="append", choices=sorted(set(BRANDS.values())))
    parser.add_argument("--split", action="append", choices=("train", "test"))
    args = parser.parse_args()
    jobs = []
    selected = set(args.brand or BRANDS.values())
    for split in args.split or ("train", "test"):
        features = {f["name"]: f["type"] for f in fetch("first-rows", split)["features"]}
        types = features["type"]["names"]
        jobs.extend(
            (split, index, brand, types)
            for index, brand in enumerate(features["brand"]["names"])
            if BRANDS.get(label(brand)) in selected
        )
    candidates = []
    failures = []
    with ThreadPoolExecutor(max_workers=5) as pool:
        pending = {pool.submit(collect_brand, job): job for job in jobs}
        for task in as_completed(pending):
            split, _, source_brand, _ = pending[task]
            try:
                candidates.extend(task.result())
            except (URLError, TimeoutError, RuntimeError, ValueError) as error:
                failures.append({"split": split, "sourceBrand": source_brand, "reason": str(error)})
            print(f"{split}: {source_brand} checked", flush=True)
    candidates.sort(key=lambda row: (row["split"], row["rowIndex"]))
    by_filename = Counter(row["filename"] for row in candidates)
    unique = [row for row in candidates if row["filename"] and by_filename[row["filename"]] == 1]
    manifest = {
        "source": SOURCE,
        "sourceLicense": LICENSE,
        "attribution": "Wargön Innovation / RISE, Clothing Dataset for Second-Hand Fashion",
        "status": "source_labeled_candidates",
        "sourceQueryFailures": failures,
        "excludedNonUniqueOrMissingFilenames": len(candidates) - len(unique),
        "byBrand": dict(sorted(Counter(r["brand"] for r in unique).items())),
        "byCategory": dict(sorted(Counter(r["category"] for r in unique).items())),
        "candidates": unique,
    }
    args.output.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(unique)} candidates, {len(manifest['byBrand'])} brands, {len(manifest['byCategory'])} categories")
    if failures:
        raise SystemExit(f"{len(failures)} source queries did not complete; see the manifest.")


if __name__ == "__main__":
    main()
