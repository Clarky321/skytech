"""Convert a parsed article to the JSON node subset accepted by SkyTech."""

from bs4 import BeautifulSoup, Tag, NavigableString, Comment
from urllib.parse import urlsplit


def text(value, marks=()):
    return [
        {
            "type": "text",
            "text": value[i : i + 19000],
            **({"marks": list(marks)} if marks else {}),
        }
        for i in range(0, len(value), 19000)
    ]


def para(value):
    return {"type": "paragraph", "content": text(value)}


def heading(value, level=2):
    return {"type": "heading", "attrs": {"level": level}, "content": text(value)}


def code(value, language="plaintext"):
    return {
        "type": "codeBlock",
        "attrs": {"language": language},
        "content": [{"type": "text", "text": value}] if value else [],
    }


class Converter:
    def __init__(self, resolve, report):
        self.resolve = resolve
        self.report = report

    def inline(self, node, marks=()):
        if isinstance(node, Comment):
            return []
        if isinstance(node, NavigableString):
            return text(str(node), marks)
        tag = node.name
        if tag in ("script", "iframe", "style", "object", "embed"):
            return []
        if tag == "br":
            return [{"type": "hardBreak"}]
        if tag in ("img", "ac:image", "ac:link", "a"):
            attr = node.find(["ri:url", "ri:attachment", "ri:page"])
            raw = (
                (
                    attr.get("ri:value")
                    or attr.get("ri:filename")
                    or attr.get("ri:content-title")
                )
                if attr
                else node.get("href") or node.get("src") or node.get("ac:anchor")
            )
            label = (
                node.get("alt")
                or node.get("ac:alt")
                or node.get_text(strip=True)
                or raw
                or ""
            )
            if not raw:
                self.report("empty-link", tag)
                return text(label, marks)
            href = self.resolve(raw, tag, attr)
            if (
                href
                and (
                    href.startswith(("/", "#"))
                    or urlsplit(href).scheme in ("https", "http", "mailto")
                )
                and not href.startswith("//")
                and "\\" not in href
            ):
                return text(
                    label or "Изображение",
                    (*marks, {"type": "link", "attrs": {"href": href}}),
                )
            self.report(
                "source-tool" if raw.startswith("/tools#") else "unresolved-link", raw
            )
            return text(label, marks)
        mark = {
            "strong": "bold",
            "b": "bold",
            "em": "italic",
            "i": "italic",
            "u": "underline",
            "s": "strike",
            "del": "strike",
            "code": "code",
        }.get(tag)
        if mark and not any(m["type"] == mark for m in marks):
            marks = (*marks, {"type": mark})
        return [v for n in node.children for v in self.inline(n, marks)]

    def blocks(self, nodes):
        out = []
        inline = []

        def flush():
            if any(
                n.get("text", "").strip() or n["type"] == "hardBreak" for n in inline
            ):
                out.append({"type": "paragraph", "content": inline.copy()})
            inline.clear()

        for n in nodes:
            if not isinstance(n, Tag):
                inline.extend(self.inline(n))
                continue
            t = n.name
            if t not in (
                "p",
                "h1",
                "h2",
                "h3",
                "h4",
                "h5",
                "h6",
                "ul",
                "ol",
                "blockquote",
                "hr",
                "pre",
                "table",
                "div",
                "ac:structured-macro",
                "ac:layout",
                "ac:layout-section",
                "ac:layout-cell",
                "section",
                "details",
            ):
                inline.extend(self.inline(n))
                continue
            flush()
            if t == "p":
                out.extend(self.blocks(n.children))
            elif t.startswith("h") and t != "hr":
                out.append(
                    dict(
                        type="heading",
                        attrs={"level": min(4, int(t[1]))},
                        content=self.inline(n),
                    )
                )
            elif t == "hr":
                out.append(dict(type="horizontalRule"))
            elif t == "pre":
                cl = n.code.get("class", []) if n.code else []
                out.append(
                    code(
                        n.get_text().rstrip("\n"),
                        cl[0].removeprefix("language-") if cl else "plaintext",
                    )
                )
            elif t in ("ol", "ul"):
                items = [
                    dict(
                        type="listItem", content=self.blocks(li.children) or [para("")]
                    )
                    for li in n.find_all("li", recursive=False)
                ]
                if items:
                    out.append(
                        dict(
                            type="orderedList" if t == "ol" else "bulletList",
                            content=items,
                            **(
                                {"attrs": {"start": int(n.get("start", 1))}}
                                if t == "ol"
                                else {}
                            ),
                        )
                    )
            elif t == "blockquote":
                out.append(dict(type="blockquote", content=self.blocks(n.children)))
            elif t == "table":
                rows = []
                for tr in n.find_all("tr"):
                    if tr.find_parent("table") is not n:
                        continue
                    cells = [
                        dict(
                            type="tableHeader" if td.name == "th" else "tableCell",
                            attrs={
                                k: int(td.get(k, 1)) for k in ("colspan", "rowspan")
                            },
                            content=self.blocks(td.children) or [para("")],
                        )
                        for td in tr.find_all(["td", "th"], recursive=False)
                    ]
                    if cells:
                        rows.append(dict(type="tableRow", content=cells))
                if rows:
                    out.append(dict(type="table", content=rows))
            elif t == "ac:structured-macro":
                kind = n.get("ac:name")
                body = n.find(["ac:plain-text-body", "ac:rich-text-body"])
                if kind == "code":
                    lang = n.find("ac:parameter", attrs={"ac:name": "language"})
                    out.append(
                        code(
                            body.get_text() if body else "",
                            lang.get_text(strip=True) if lang else "plaintext",
                        )
                    )
                elif kind in ("info", "tip", "warning", "note"):
                    out.append(
                        dict(
                            type="callout",
                            attrs={
                                "variant": {
                                    "info": "info",
                                    "tip": "success",
                                    "warning": "danger",
                                    "note": "warning",
                                }[kind]
                            },
                            content=self.blocks(body.children) if body else [],
                        )
                    )
                elif kind not in ("toc", "pagetree"):
                    self.report("macro", kind)
                    out.append(para(n.get_text(" ", strip=True) or str(kind)))
            else:
                out.extend(self.blocks(n.children))
        flush()
        return out

    def convert(self, html):
        return self.blocks(BeautifulSoup(html, "html.parser").children)
