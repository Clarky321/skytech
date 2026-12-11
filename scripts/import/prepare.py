"""Build a portable private package, including every source file required for reading."""

import argparse
import hashlib
import json
import re
import shutil
import subprocess
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote
import mistune
from document import Converter, code, heading, para, text


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")


def link(label, href):
    return {
        "type": "paragraph",
        "content": text(label, [{"type": "link", "attrs": {"href": href}}]),
    }


class Package:
    def __init__(self, path):
        self.path = path
        self.entries = []
        self.inventory = []
        self.issues = []
        (path / "blobs").mkdir(parents=True, exist_ok=True)

    def file(self, path, name):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        dst = self.path / "blobs" / digest
        if not dst.exists():
            shutil.copyfile(path, dst)
        return dict(name=name, digest=digest)

    def entry(
        self,
        source,
        key,
        title,
        body,
        path,
        order,
        kind,
        origin,
        files=(),
        excerpt="",
        difficulty="",
        version="1",
    ):
        meta = dict(
            source=source,
            key=key,
            path=path,
            order=order,
            kind=kind,
            difficulty=difficulty,
            sourceVersion=str(version),
            files=list(files),
        )
        self.entries.append(
            dict(
                meta=meta,
                title=title,
                excerpt=excerpt,
                body=dict(type="doc", content=body),
            )
        )
        self.inventory.append(
            dict(
                source=source,
                key=key,
                origin=str(origin),
                title=title,
                kind=kind,
                path=path,
                files=files,
                target=f"/learning/{source}/{key}",
            )
        )


def file_link(asset, image=False):
    return (
        "/api/admin/library/files/"
        + asset["digest"]
        + ("/image" if image else "/download")
    )


def wiki(pkg, root):
    pages = load(root / "manifest.json")
    paths = {}
    known = {p["id"] for p in pages}
    remote = load(root / "remote.json") if (root / "remote.json").exists() else {}
    names = {
        p["title"]: p["id"]
        for p in pages
        if sum(q["title"] == p["title"] for q in pages) == 1
    }
    for idx, p in enumerate(pages):
        id = p["id"]
        raw = load(root / (id + ".json"))
        files = {
            f["name"]: pkg.file(root / "blobs" / f["sha256"], f["name"])
            for f in p["assets"]
        }

        def report(kind, value):
            pkg.issues.append(dict(source=id, kind=kind, value=value))

        def resolve(value, tag, attr):
            if attr and attr.name == "ri:attachment" and value in files:
                return file_link(files[value], tag == "ac:image")
            if value in remote and "digest" in remote[value]:
                info = remote[value]
                asset = pkg.file(root / "blobs" / info["digest"], info["name"])
                files[asset["digest"]] = asset
                return file_link(asset, True)
            if tag in ("ac:image", "img"):
                report("external-image", value)
                return value
            if attr and attr.name == "ri:page":
                dest = names.get(value)
            else:
                dest = parse_qs(urlsplit(value).query).get("pageId", [None])[0]
            if dest in known:
                return "/learning/practicum/" + dest
            return value

        items = Converter(resolve, report).convert(raw["body"]["storage"]["value"])
        parent = paths.get(p["parent"], [])
        pkg.entry(
            "practicum",
            id,
            p["title"],
            items,
            parent,
            idx,
            "page",
            id,
            list(files.values()),
            version=raw["version"]["number"],
        )
        paths[id] = parent + [p["title"]]


def academy(pkg, root, academy_origin=None):
    raw = subprocess.check_output(
        ["node", str(Path(__file__).with_name("academy-data.mjs")), str(root)],
        encoding="utf8",
    )
    data = json.loads(raw)
    modules = {m["id"]: m for m in data["modules"]}
    for idx, m in enumerate(modules.values()):
        pkg.entry(
            "academy",
            m["id"],
            m["title"],
            [para(m["detail"]), *[para(s) for s in m["topics"]]],
            ["Учебные модули"],
            idx,
            "module",
            "src/data/modules.ts",
            excerpt=m["detail"],
        )
    md = mistune.create_markdown(escape=True, plugins=["table", "strikethrough", "url"])
    assets = {}
    for f in sorted((root / "public/downloads").glob("*")):
        asset = pkg.file(f, f.name)
        assets["/downloads/" + f.name] = asset
        key = "file-" + asset["digest"][:12]
        pkg.entry(
            "academy",
            key,
            f.name,
            [
                link("Скачать " + f.name, file_link(asset)),
                code(
                    f.read_text(encoding="utf-8-sig"),
                    "powershell" if f.suffix == ".ps1" else "plaintext",
                ),
            ],
            ["Практические файлы"],
            len(assets),
            "reference",
            f.relative_to(root),
            [asset],
        )
    for f in sorted((root / "content").rglob("*.md")):
        _, head, body = f.read_text(encoding="utf-8-sig").split("---", 2)
        a = json.loads(head)
        key = a["id"]
        module = modules[a["module"]]

        def resolve(url, tag, attr):
            if url.startswith("/tools#"):
                tool = url.partition("#")[2]
                if tool in {
                    "vlsm",
                    "raid",
                    "routes",
                    "mail",
                    "headers",
                    "ndr",
                    "arp",
                    "tcp",
                    "gpo",
                    "subnet",
                    "dhcp",
                }:
                    return "/tools/" + tool
                if academy_origin:
                    return academy_origin.rstrip("/") + url
                return None
            if url in assets:
                return file_link(assets[url])
            if "/lessons/" in url:
                return "/learning/academy/" + url.rsplit("/", 1)[1]
            return url

        conv = Converter(
            resolve, lambda k, v: pkg.issues.append(dict(source=key, kind=k, value=v))
        )
        material = [
            heading("Перед началом"),
            *[para(x) for x in a["prerequisites"]],
            *conv.convert(md(body)),
            heading(a["lab"]["title"]),
            dict(
                type="taskList",
                content=[
                    dict(type="taskItem", attrs={"checked": False}, content=[para(x)])
                    for x in a["lab"]["checklist"]
                ],
            ),
            heading("Проверка знаний"),
        ]
        for q in a["questions"]:
            material.append(heading(q["prompt"], 3))
            if q.get("evidence"):
                material.append(para(q["evidence"]))
            for opt in q["options"]:
                material.append(
                    para(
                        ("✓ " if opt["correct"] else "✗ ")
                        + opt["text"]
                        + " — "
                        + opt["reason"]
                    )
                )
        if a.get("caseSolution"):
            material.extend(
                [heading("Разбор задачи"), *[para(x) for x in a["caseSolution"]]]
            )
        material.extend(
            [heading("Источники"), *[link(x["title"], x["url"]) for x in a["sources"]]]
        )
        if a["related"]:
            material.extend(
                [
                    heading("Связанные уроки"),
                    *[link(x, "/learning/academy/" + x) for x in a["related"]],
                ]
            )
        pkg.entry(
            "academy",
            key,
            a["title"],
            material,
            ["Учебные модули", module["title"]],
            a["order"],
            "lesson",
            f.relative_to(root),
            excerpt=a["summary"],
            difficulty=a["difficulty"],
        )
    for idx, c in enumerate(data["commands"]):
        blocks = [
            para(c["purpose"]),
            code(
                c["example"],
                {"PowerShell": "powershell", "Windows CMD": "dos"}.get(
                    c["category"], "plaintext"
                ),
            ),
        ]
        for field, label in [
            ("parameters", "Параметры"),
            ("output", "Результат"),
            ("where", "Среда и права"),
            ("impact", "Влияние"),
        ]:
            blocks.extend([heading(label), para(c[field])])
        blocks.extend(
            [
                link("Документация", c["url"]),
                para("См. также: " + ", ".join(c["related"])),
            ]
        )
        pkg.entry(
            "academy",
            "cmd-" + hashlib.sha256(c["name"].encode()).hexdigest()[:12],
            c["name"],
            blocks,
            ["Справочник команд", c["category"]],
            idx,
            "command",
            "src/data/reference.ts",
            excerpt=c["purpose"],
        )
    pkg.entry(
        "academy",
        "glossary",
        "Глоссарий",
        [b for k, v in data["glossary"] for b in (heading(k), para(v))],
        ["Справочник"],
        0,
        "reference",
        "src/data/reference.ts",
    )
    pkg.entry(
        "academy",
        "infrastructure",
        "Профиль учебного стенда",
        [
            code(
                json.dumps(data["initialProfile"], ensure_ascii=False, indent=2), "json"
            )
        ],
        ["Лаборатории"],
        0,
        "lab",
        "src/data/infrastructure.ts",
    )
    root_docs = {
        root / name
        for name in ("README.md", "ROADMAP.md", "CHANGELOG.md", "CONTRIBUTING.md")
        if (root / name).is_file()
    }
    for idx, f in enumerate(sorted(set((root / "docs").rglob("*")) | root_docs)):
        if not f.is_file():
            continue
        rel = f.relative_to(root)
        key = "doc-" + hashlib.sha256(rel.as_posix().encode()).hexdigest()[:12]
        asset = pkg.file(f, f.name)
        if f.suffix.lower() == ".md":
            contents = f.read_text(encoding="utf-8-sig")

            def doclink(url, tag, attr):
                target = (f.parent / unquote(url.split("#")[0])).resolve()
                if (
                    target.is_relative_to(root / "docs") or target in root_docs
                ) and target.is_file():
                    if target.suffix == ".png":
                        return file_link(pkg.file(target, target.name), True)
                    return (
                        "/learning/academy/doc-"
                        + hashlib.sha256(
                            target.relative_to(root).as_posix().encode()
                        ).hexdigest()[:12]
                    )
                return url

            doc = Converter(
                doclink,
                lambda k, v: pkg.issues.append(dict(source=key, kind=k, value=v)),
            ).convert(md(contents))
        else:
            doc = [link(f.name, file_link(asset, f.suffix == ".png"))]
        pkg.entry(
            "academy",
            key,
            f.stem,
            doc,
            ["Документация проекта", f.parent.name],
            idx,
            "reference",
            rel,
            [asset],
        )
    # Preserve editable diagram source alongside the rendered private illustration.
    diagrams = [
        (entry, block)
        for entry in pkg.entries
        for block in entry["body"]["content"]
        if block["type"] == "codeBlock" and block["attrs"]["language"] == "mermaid"
    ]
    if diagrams:
        sources = sorted({block["content"][0]["text"] for _, block in diagrams})
        command = [
            "node",
            str(Path(__file__).with_name("diagrams.mjs")),
            str(root),
            str(pkg.path),
        ]
        digests = json.loads(
            subprocess.check_output(command, input=json.dumps(sources).encode("utf-8"))
        )
        for entry, block in diagrams:
            source = block["content"][0]["text"]
            digest = digests[hashlib.sha256(source.encode()).hexdigest()]
            asset = dict(name="diagram-" + digest[:12] + ".png", digest=digest)
            entry["meta"]["files"].append(asset)
            blocks = entry["body"]["content"]
            blocks.insert(
                blocks.index(block), link("Схема урока", file_link(asset, True))
            )
    return len(modules)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("out", type=Path)
    ap.add_argument("--academy", type=Path)
    ap.add_argument("--wiki", type=Path)
    ap.add_argument(
        "--academy-origin",
        help="Optional accessible read-only origin of the original Academy simulators",
    )
    args = ap.parse_args()
    if args.academy_origin:
        origin = urlsplit(args.academy_origin)
        if (
            origin.scheme not in ("http", "https")
            or not origin.hostname
            or origin.username
            or origin.password
            or origin.query
            or origin.fragment
            or origin.path not in ("", "/")
        ):
            ap.error("Expected an HTTP(S) origin")
    if args.out.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        ap.error("Use a folder outside the repository")
    package = Package(args.out)
    if args.academy:
        academy(package, args.academy.resolve(), args.academy_origin)
    if args.wiki:
        wiki(package, args.wiki)
    save(args.out / "entries.json", package.entries)
    save(args.out / "inventory.json", package.inventory)
    save(args.out / "issues.json", package.issues)
    print(
        Counter(e["meta"]["source"] for e in package.entries),
        Counter(i["kind"] for i in package.issues),
    )
