"""Cache course illustrations from known publisher buckets without forwarding credentials."""

import concurrent.futures
import hashlib
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote
from bs4 import BeautifulSoup
from confluence import NoRedirect, build_opener, Request


def cache(folder):
    urls = set()
    for page in json.loads((folder / "manifest.json").read_text(encoding="utf8")):
        raw = json.loads((folder / (page["id"] + ".json")).read_text(encoding="utf8"))[
            "body"
        ]["storage"]["value"]
        urls.update(
            n.get("ri:value", "")
            for n in BeautifulSoup(raw, "html.parser").find_all("ri:url")
        )

    def retrieve(url):
        u = urlsplit(url)
        if u.scheme != "https" or u.netloc not in {
            "code.s3.yandex.net",
            "pictures.s3.yandex.net",
        }:
            return url, {"error": "unapproved-host"}
        try:
            from urllib.parse import quote

            with build_opener(NoRedirect()).open(
                Request(u._replace(path=quote(unquote(u.path), safe="/")).geturl()),
                timeout=18,
            ) as res:
                data = res.read(16 * 1024 * 1024 + 1)
            if len(data) > 16 * 1024 * 1024:
                raise ValueError("size limit")
            digest = hashlib.sha256(data).hexdigest()
            (folder / "blobs" / digest).write_bytes(data)
            return url, dict(digest=digest, name=unquote(u.path.rsplit("/", 1)[-1]))
        except (ValueError, OSError) as exc:
            return url, dict(error=type(exc).__name__)

    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        result = dict(pool.map(retrieve, sorted(urls)))
    (folder / "remote.json").write_text(
        json.dumps(result, ensure_ascii=False), encoding="utf8"
    )
    print("unique", len(urls), "cached", sum("digest" in v for v in result.values()))


if __name__ == "__main__":
    cache(Path(sys.argv[1]))
