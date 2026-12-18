"""Read one Confluence Server/DC subtree to a private, versioned local snapshot."""

import argparse
import base64
import hashlib
import json
import os
import re
from collections import deque
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def export_tree(base, root, folder):
    base = base.rstrip("/") + "/"
    origin = urlsplit(base)
    if origin.scheme not in ("http", "https") or origin.username:
        raise ValueError("Invalid source URL")
    auth = None
    if os.getenv("CONFLUENCE_TOKEN"):
        auth = "Bearer " + os.environ["CONFLUENCE_TOKEN"]
    elif os.getenv("CONFLUENCE_PASSWORD"):
        pair = (
            os.environ["CONFLUENCE_USERNAME"] + ":" + os.environ["CONFLUENCE_PASSWORD"]
        )
        auth = "Basic " + base64.b64encode(pair.encode()).decode()
    opener = build_opener(NoRedirect())

    def request(url):
        url = urljoin(base, url)
        target = urlsplit(url)
        if (target.scheme, target.netloc) != (origin.scheme, origin.netloc):
            raise ValueError("Cross-origin source link refused")
        return opener.open(
            Request(url, headers={"Authorization": auth} if auth else {}), timeout=45
        )

    def obj(path):
        with request(path) as response:
            return json.load(response)

    def children(page_id, kind):
        start = 0
        while True:
            result = obj(
                f"rest/api/content/{page_id}/child/{kind}?start={start}&limit=50"
            )
            yield from result["results"]
            if not result["_links"].get("next"):
                break
            if not result["results"]:
                raise ValueError("Empty intermediate page")
            start += len(result["results"])

    if not root.isdecimal():
        raise ValueError("Invalid root page ID")
    queue = deque([(root, None, 0)])
    seen = set()
    pages = []
    folder.mkdir(parents=True, exist_ok=False)
    (folder / "blobs").mkdir()
    while queue:
        page_id, parent, depth = queue.popleft()
        if page_id in seen or not re.fullmatch(r"[0-9]+", page_id):
            raise ValueError("Invalid source hierarchy")
        seen.add(page_id)
        page = obj(
            f"rest/api/content/{page_id}?expand=body.storage,version,space,ancestors,history"
        )
        if not parent and (
            page["title"] != "Яндекс Практикум"
            or page["space"]["name"] != "Инструкции ИТ"
        ):
            raise ValueError("Root title or space mismatch")
        if parent and (
            page["ancestors"][-1]["id"] != parent
            or root not in [a["id"] for a in page["ancestors"]]
        ):
            raise ValueError("Page moved during export")
        assets = []
        for asset in children(page_id, "attachment"):
            digest = hashlib.sha256()
            tmp = folder / "download.part"
            size = 0
            with (
                request(asset["_links"]["download"]) as response,
                tmp.open("wb") as file,
            ):
                while chunk := response.read(1024 * 1024):
                    size += len(chunk)
                    if size > 200 * 1024 * 1024:
                        raise ValueError("Attachment exceeds 200 MiB")
                    digest.update(chunk)
                    file.write(chunk)
            key = digest.hexdigest()
            tmp.replace(folder / "blobs" / key)
            assets.append(
                dict(
                    id=asset["id"],
                    name=asset["title"],
                    sha256=key,
                    size=size,
                    mime=asset["metadata"].get("mediaType"),
                    link=asset["_links"]["download"],
                )
            )
        (folder / f"{page_id}.json").write_text(
            json.dumps(page, ensure_ascii=False), encoding="utf-8"
        )
        pages.append(
            dict(
                id=page_id,
                parent=parent,
                depth=depth,
                title=page["title"],
                assets=assets,
            )
        )
        queue.extend(
            (child["id"], page_id, depth + 1) for child in children(page_id, "page")
        )
    (folder / "manifest.json").write_text(
        json.dumps(pages, ensure_ascii=False), encoding="utf-8"
    )
    print(
        json.dumps(
            dict(
                pages=len(pages),
                attachments=sum(len(p["assets"]) for p in pages),
                depth=max(p["depth"] for p in pages),
                blobs=len(list((folder / "blobs").iterdir())),
            )
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    output = args.folder.resolve()
    if output.is_relative_to(Path(__file__).resolve().parents[2]):
        parser.error("Choose a private destination outside the checkout")
    export_tree(
        os.environ["CONFLUENCE_BASE_URL"], os.environ["CONFLUENCE_ROOT_PAGE_ID"], output
    )
