#!/usr/bin/env python3
"""Scrape the official Directory Opus 13 manual into Markdown.

The full manual text is generated locally only. Committed files are indexes,
short summaries, version metadata and this scraper; see docs/dopus13/README.md.
Full runs also maintain VERSION.json, CHANGELOG.md and history/ with per-page
hashes so changes between snapshots can be tracked.

Usage:
    python scrape.py --pilot
    python scrape.py --full
    python scrape.py --full --only reference:scripting_reference --limit 20
    python scrape.py --validate
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import posixpath
import re
import sys
import time
import urllib.parse
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable, Optional

try:
    import requests
    from bs4 import BeautifulSoup, Comment, NavigableString, Tag
except ImportError as exc:  # pragma: no cover
    sys.exit(
        "Missing dependency: %s\n"
        "Install with: python -m pip install -r requirements.txt\n"
        "If your Python is externally managed, use a virtual environment." % exc
    )

BASE = "https://docs.dopus.com"
DOKU = BASE + "/doku.php"
USER_AGENT = (
    "DirectoryOpusDocsScraper/1.0 "
    "(personal offline reference; +https://github.com/nyable/DirectoryOpus-Config)"
)

REPO_ROOT = Path(__file__).resolve().parents[2]
DOCS_ROOT = REPO_ROOT / "docs" / "dopus13"
MANUAL_DIR = DOCS_ROOT / "manual"
CACHE_DIR = DOCS_ROOT / ".cache"
PILOT_DIR = DOCS_ROOT / "_pilot"
HISTORY_DIR = DOCS_ROOT / "history"

SCRAPER_VERSION = "1.0.0"
HISTORY_SCHEMA = 1

META_PAGES = {
    "start",
    "sidebar",
    "toc",
    "tocbase",
    "toccfg",
    "tocprog",
    "tocref",
    "deleted_pages",
    "playground:playground",
    "wiki:dokuwiki",
    "wiki:syntax",
    "wiki:welcome",
}

TOC_FILES = [
    ("tocbase", "前情与版本历史", "Front Matter & Release History"),
    ("toc", "使用说明", "Using Directory Opus"),
    ("toccfg", "配置", "Configuration"),
    ("tocprog", "编程", "Programming"),
    ("tocref", "参考", "Reference"),
]

PILOT_PAGES = [
    "reference:scripting_reference:scripting_objects:dopus",
    "reference:scripting_reference:scripting_objects:lister",
    "reference:scripting_reference:scripting_objects:tab",
    "reference:scripting_reference:scripting_events:onclick",
    "reference:command_reference:internal_commands:copy",
    "reference:command_reference:command_modifier_reference",
    "reference:evaluator:delay",
    "reference:rename_macro_language",
    "scripting:script_functions",
    "basic_concepts:the_lister:tabs",
]


# ---------------------------------------------------------------------------
# HTTP client and discovery
# ---------------------------------------------------------------------------


class Client:
    def __init__(self, delay: float = 0.25, force: bool = False, offline: bool = False):
        self.delay = delay
        self.force = force
        self.offline = offline
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT})
        self.last_request = 0.0
        self.failures: list[dict] = []

    def _wait(self) -> None:
        elapsed = time.time() - self.last_request
        if elapsed < self.delay:
            time.sleep(self.delay - elapsed)
        self.last_request = time.time()

    def _cache_path(self, kind: str, key: str, suffix: str) -> Path:
        digest = hashlib.sha1(key.encode("utf-8")).hexdigest()
        return CACHE_DIR / kind / f"{digest}{suffix}"

    def get(
        self,
        params: dict[str, str],
        kind: str,
        key: str,
        suffix: str = ".html",
    ) -> str:
        cache = self._cache_path(kind, key, suffix)
        cache.parent.mkdir(parents=True, exist_ok=True)

        if cache.exists() and not self.force:
            return cache.read_text(encoding="utf-8")

        if self.offline:
            raise RuntimeError(f"cache miss in offline mode: {key}")

        url = DOKU
        last_error: Optional[Exception] = None
        for attempt in range(4):
            self._wait()
            try:
                response = self.session.get(url, params=params, timeout=45)
                if response.status_code == 200:
                    response.encoding = "utf-8"
                    text = response.text
                    cache.write_text(text, encoding="utf-8", newline="\n")
                    return text
                if response.status_code in (429, 500, 502, 503, 504):
                    last_error = RuntimeError(f"HTTP {response.status_code}")
                else:
                    raise RuntimeError(
                        f"HTTP {response.status_code} for {response.url}"
                    )
            except requests.RequestException as exc:
                last_error = exc
            time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"failed to fetch {key}: {last_error}")


def extract_index_tree(html: str) -> str:
    start = html.find('id="index__tree"')
    if start < 0:
        return ""
    end = html.find("<!-- wikipage stop -->", start)
    return html[start:end] if end > start else html[start:]


def enumerate_pages(client: Client) -> tuple[set[str], set[str]]:
    """Walk the DokuWiki sitemap and return page IDs and namespaces."""
    seen_namespaces: set[str] = set()
    queue = [""]
    pages: set[str] = set()

    while queue:
        namespace = queue.pop(0)
        if namespace in seen_namespaces:
            continue
        seen_namespaces.add(namespace)

        if namespace:
            params = {"id": "start", "idx": namespace}
        else:
            params = {"id": "start", "do": "index"}

        html = client.get(
            params,
            kind="sitemap",
            key=namespace or "__root__",
            suffix=".html",
        )
        tree = extract_index_tree(html)

        for raw in re.findall(
            r'href="/doku\.php\?id=start&amp;idx=([^"&]+)"[^>]*class="idx_dir"',
            tree,
        ):
            child = urllib.parse.unquote(raw)
            if child not in seen_namespaces:
                queue.append(child)

        for raw in re.findall(
            r'href="/doku\.php\?id=([^"&]+)"[^>]*class="wikilink1"',
            tree,
        ):
            pages.add(urllib.parse.unquote(raw))

    return pages, seen_namespaces


@dataclass
class TocNode:
    page: Optional[str]
    label: str
    children: list["TocNode"] = field(default_factory=list)


def parse_toc_entries(raw: str) -> list[tuple[int, str, str]]:
    entries: list[tuple[int, str, str]] = []
    for line in raw.splitlines():
        match = re.match(
            r"^(\s*)\*+\s*\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]",
            line,
        )
        if not match:
            continue
        indent = len(match.group(1)) // 2
        page = urllib.parse.unquote(match.group(2)).strip().lstrip(":")
        label = (match.group(3) or page.split(":")[-1]).strip()
        label = re.sub(r"[*_/]{2,}", "", label).strip()
        if not page or "://" in page or page.startswith(("wp>", "doku>", "forum>")):
            continue
        entries.append((indent, page, label))
    return entries


def build_toc_tree(entries: Iterable[tuple[int, str, str]]) -> list[TocNode]:
    roots: list[TocNode] = []
    stack: list[tuple[int, list[TocNode]]] = [(0, roots)]
    for level, page, label in entries:
        # 目录从 level 0 开始时不能把根哨兵弹掉，否则 stack[-1] 越界。
        while len(stack) > 1 and stack[-1][0] >= level:
            stack.pop()
        children: list[TocNode] = []
        node = TocNode(page=page, label=label, children=children)
        stack[-1][1].append(node)
        stack.append((level, children))
    return roots


def fetch_tocs(client: Client) -> tuple[dict[str, list[TocNode]], list[str], dict[str, str]]:
    trees: dict[str, list[TocNode]] = {}
    order: list[str] = []
    labels: dict[str, str] = {}

    for toc_id, _, _ in TOC_FILES:
        raw = client.get(
            {"id": toc_id, "do": "export_raw"},
            kind="toc",
            key=toc_id,
            suffix=".txt",
        )
        entries = parse_toc_entries(raw)
        trees[toc_id] = build_toc_tree(entries)
        for _, page, label in entries:
            if page not in labels:
                order.append(page)
                labels[page] = label

    return trees, order, labels


def flatten_tree(nodes: Iterable[TocNode]) -> Iterable[TocNode]:
    for node in nodes:
        yield node
        yield from flatten_tree(node.children)


# ---------------------------------------------------------------------------
# HTML to Markdown
# ---------------------------------------------------------------------------


def squash(text: str) -> str:
    text = text.replace("\xa0", " ").replace("\ufeff", "").replace("\u200b", "")
    return re.sub(r"\s+", " ", text).strip()


def node_text(node: Tag) -> str:
    return squash(node.get_text(" ", strip=True))


def escape_inline(text: str) -> str:
    text = text.replace("\ufeff", "").replace("\u200b", "")
    text = text.replace("\\", "\\\\")
    for char in ("`", "*", "[", "]"):
        text = text.replace(char, "\\" + char)
    return text.replace("<", "&lt;").replace(">", "&gt;")


def code_span(text: str) -> str:
    text = squash(text)
    runs = [len(run) for run in re.findall(r"`+", text)]
    fence = "`" * (max(runs) + 1 if runs else 1)
    if text.startswith("`") or text.endswith("`") or text.startswith(" ") or text.endswith(" "):
        return f"{fence} {text} {fence}"
    return f"{fence}{text}{fence}"


def fenced_code(text: str, language: str = "text") -> str:
    text = text.replace("\r\n", "\n").rstrip("\n")
    runs = [len(run) for run in re.findall(r"`+", text)]
    fence = "`" * max(3, (max(runs) + 1) if runs else 3)
    return f"{fence}{language}\n{text}\n{fence}"


def direct_rows(table: Tag) -> list[Tag]:
    rows: list[Tag] = []
    for child in table.children:
        if not isinstance(child, Tag):
            continue
        if child.name == "tr":
            rows.append(child)
        elif child.name in ("thead", "tbody", "tfoot"):
            rows.extend(child.find_all("tr", recursive=False))
    return rows


def direct_cells(row: Tag) -> list[Tag]:
    return [
        child
        for child in row.children
        if isinstance(child, Tag) and child.name in ("td", "th")
    ]


def sign(value: str) -> str:
    return urllib.parse.quote(value, safe=":-._~")


def official_link(page: str, anchor: Optional[str] = None) -> str:
    url = f"{DOKU}?id={sign(page)}"
    if anchor:
        url += "#" + anchor
    return url


class Converter:
    def __init__(
        self,
        page_id: str,
        page_set: set[str],
        page_paths: dict[str, str],
        titles: dict[str, str],
        output_path: str,
        link_mode: str = "local",
    ):
        self.page_id = page_id
        self.page_set = page_set
        self.page_paths = page_paths
        self.titles = titles
        self.output_path = output_path
        self.link_mode = link_mode
        self.title = ""
        self.title_seen = False
        self.headings: list[str] = []
        self.in_table = False
        self.min_heading_level = 3

    # -- links ---------------------------------------------------------

    def page_link(self, page: str, anchor: Optional[str] = None) -> str:
        page = page.strip().lstrip(":")
        anchor = anchor.lstrip("#") if anchor else None
        if self.link_mode == "official" or page not in self.page_paths:
            return official_link(page, anchor)
        target = self.page_paths[page]
        relative = posixpath.relpath(
            target, start=posixpath.dirname(self.output_path) or "."
        )
        if anchor:
            relative += "#" + anchor
        return relative

    def parse_internal_href(self, href: str) -> Optional[tuple[str, Optional[str]]]:
        if not href:
            return None
        if href.startswith("#"):
            return self.page_id, href[1:]
        parsed = urllib.parse.urlparse(href)
        if parsed.path.endswith("doku.php") or parsed.path == "":
            query = urllib.parse.parse_qs(parsed.query)
            if "id" in query:
                return query["id"][0], parsed.fragment or None
        if href.startswith("doku.php?"):
            query = urllib.parse.parse_qs(href.split("?", 1)[1])
            if "id" in query:
                return query["id"][0], None
        return None

    # -- inline --------------------------------------------------------

    def inline_children(self, node: Tag) -> str:
        return "".join(self.inline(child) for child in node.children)

    def inline(self, node) -> str:
        if isinstance(node, Comment):
            return ""
        if isinstance(node, NavigableString):
            text = str(node)
            if not text.strip():
                return " " if "\n" in text else text
            return escape_inline(text)

        if not isinstance(node, Tag):
            return ""

        name = node.name.lower()
        if name in ("script", "style", "noscript"):
            return ""
        if name == "pageheader":
            return ""
        if name == "br":
            return "<br>" if self.in_table else "  \n"
        if name in ("strong", "b"):
            return "**" + self.inline_children(node).strip() + "**"
        if name in ("em", "i"):
            return "*" + self.inline_children(node).strip() + "*"
        if name in ("code", "tt") or (
            name == "span" and "inlinecode" in (node.get("class") or [])
        ):
            return code_span(node_text(node))
        if name == "kbd":
            return f"<kbd>{self.inline_children(node).strip()}</kbd>"
        if name == "img":
            return self.image(node)
        if name == "a":
            if not node.get("href") and node.get("id") and node.get("id") != "(#)":
                text = self.inline_children(node).strip()
                if not text:
                    return ""
                return f'<a id="{node.get("id")}"></a>' + text
            return self.link(node)
        if name in ("sup", "sub", "u", "mark"):
            return f"<{name}>{self.inline_children(node).strip()}</{name}>"
        if name in ("del", "s", "strike"):
            return "~~" + self.inline_children(node).strip() + "~~"
        if name == "q":
            return '"' + self.inline_children(node).strip() + '"'
        if name in ("span", "abbr", "acronym", "bdi", "bdo", "small", "big", "font"):
            return self.inline_children(node)
        return self.inline_children(node)

    def image(self, node: Tag) -> str:
        src = node.get("src", "")
        if src and not src.startswith(("http://", "https://", "data:")):
            src = urllib.parse.urljoin(BASE, src)
        alt = node.get("alt") or node.get("title") or ""
        return f"![{escape_inline(alt)}]({src})"

    def link(self, node: Tag) -> str:
        href = node.get("href", "")
        text = self.inline_children(node).strip()
        internal = self.parse_internal_href(href)

        if internal:
            page, anchor = internal
            page = page.strip().lstrip(":")
            if not text:
                text = self.titles.get(page) or page.split(":")[-1]
            url = self.page_link(page, anchor)
            return f"[{text}]({url})"

        if not href:
            return text
        if href.startswith("mailto:") or href.startswith("http://") or href.startswith("https://"):
            if not text:
                text = href
            return f"[{text}]({href})"
        if href.startswith("#"):
            return text
        absolute = urllib.parse.urljoin(BASE, href)
        if not text:
            text = absolute
        return f"[{text}]({absolute})"

    # -- block ---------------------------------------------------------

    def heading(self, node: Tag) -> str:
        text = self.inline_children(node).strip()
        if not text:
            return ""
        level = int(node.name[1])
        md_level = min(6, max(2, 2 + level - self.min_heading_level))
        anchor_id = node.get("id", "")
        self.headings.append(text)
        anchor = ""
        if anchor_id and anchor_id not in ("page_header", "(#)"):
            anchor = f'<a id="{anchor_id}"></a>\n'
        return f"{anchor}{'#' * md_level} {text}"

    def block(self, node) -> str:
        if isinstance(node, Comment):
            return ""
        if isinstance(node, NavigableString):
            text = str(node)
            return escape_inline(text) if text.strip() else ""

        if not isinstance(node, Tag):
            return ""

        name = node.name.lower()
        if name in ("script", "style", "noscript", "pageheader"):
            return ""
        if name in ("h1", "h2", "h3", "h4", "h5", "h6"):
            return self.heading(node)
        if name == "p":
            if any(
                isinstance(child, Tag)
                and child.name
                in {
                    "table",
                    "div",
                    "ul",
                    "ol",
                    "pre",
                    "h1",
                    "h2",
                    "h3",
                    "h4",
                    "h5",
                    "h6",
                    "blockquote",
                    "dl",
                    "details",
                    "hr",
                }
                for child in node.children
            ):
                return self.blocks(node)
            return self.inline_children(node).strip()
        if name == "div":
            classes = node.get("class") or []
            if "evalcmd" in classes:
                return self.evalcmd(node)
            if "table" in classes and node.find("table"):
                return self.table(node.find("table"))
            if any(c in classes for c in ("box", "wrap", "note", "tip", "warning")):
                inner = self.blocks(node)
                return "\n".join(
                    "> " + line if line else ">" for line in inner.splitlines()
                )
            return self.blocks(node)
        if name == "table":
            return self.table(node)
        if name in ("ul", "ol"):
            return self.list_block(node, ordered=(name == "ol"))
        if name == "pre":
            return fenced_code(node.get_text(), "text")
        if name == "blockquote":
            inner = self.blocks(node)
            return "\n".join(
                "> " + line if line else ">" for line in inner.splitlines()
            )
        if name == "hr":
            return "---"
        if name == "dl":
            return self.definition_list(node)
        if name == "details":
            return self.details(node)
        if name == "br":
            return ""
        return self.inline(node)

    def blocks(self, node: Tag) -> str:
        parts: list[str] = []
        for child in node.children:
            value = self.block(child)
            if value.strip():
                parts.append(value.strip())
        return "\n\n".join(parts)

    def list_block(self, node: Tag, ordered: bool = False) -> str:
        lines: list[str] = []
        for index, item in enumerate(node.find_all("li", recursive=False), start=1):
            marker = f"{index}." if ordered else "-"
            text_parts: list[str] = []
            nested: list[str] = []
            for child in item.children:
                if isinstance(child, Tag) and child.name in ("ul", "ol"):
                    nested.append(self.list_block(child, child.name == "ol"))
                elif isinstance(child, Tag) and child.name == "p":
                    text = self.inline_children(child).strip()
                    if text:
                        text_parts.append(text)
                elif isinstance(child, Tag) and child.name == "pre":
                    text_parts.append("\n" + fenced_code(child.get_text(), "text"))
                elif isinstance(child, Tag) and child.name == "table":
                    text_parts.append("\n" + self.table(child))
                else:
                    text = self.inline(child).strip()
                    if text:
                        text_parts.append(text)
            text = " ".join(text_parts).strip()
            lines.append(f"{marker} {text}".rstrip())
            for nested_block in nested:
                lines.extend("  " + line for line in nested_block.splitlines())
        return "\n".join(lines)

    def definition_list(self, node: Tag) -> str:
        lines: list[str] = []
        for child in node.children:
            if not isinstance(child, Tag):
                continue
            text = self.inline_children(child).strip()
            if not text:
                continue
            if child.name == "dt":
                lines.append(f"- **{text}**")
            elif child.name == "dd":
                lines.append(f"  {text}")
        return "\n".join(lines)

    def details(self, node: Tag) -> str:
        summary = node.find("summary")
        summary_text = self.inline_children(summary).strip() if summary else "Details"
        body_parts: list[str] = []
        for child in node.children:
            if isinstance(child, Tag) and child.name == "summary":
                continue
            value = self.block(child)
            if value.strip():
                body_parts.append(value.strip())
        return (
            "<details>\n"
            f"<summary>{summary_text}</summary>\n\n"
            + "\n\n".join(body_parts)
            + "\n\n</details>"
        )

    # -- tables --------------------------------------------------------

    def cell_md(self, cell: Tag) -> str:
        parts: list[tuple[str, bool]] = []
        inline_buffer: list[str] = []

        def flush_inline() -> None:
            if not inline_buffer:
                return
            text = re.sub(r"\s+", " ", "".join(inline_buffer)).strip()
            if text:
                parts.append((text, False))
            inline_buffer.clear()

        for child in cell.children:
            if isinstance(child, Comment):
                continue
            if isinstance(child, NavigableString):
                inline_buffer.append(escape_inline(str(child)))
                continue
            if not isinstance(child, Tag):
                continue
            name = child.name.lower()
            if name == "br":
                inline_buffer.append("<br>")
            elif name in ("p", "div"):
                flush_inline()
                nested_table = child.find("table") if name == "div" else None
                if nested_table is not None:
                    table_md = self.table(nested_table).replace("\n", "<br>")
                    if table_md.strip():
                        parts.append((table_md.strip(), True))
                else:
                    text = re.sub(r"\s+", " ", self.inline_children(child)).strip()
                    if text:
                        parts.append((text, True))
            elif name in ("ul", "ol"):
                flush_inline()
                items = []
                for item in child.find_all("li", recursive=False):
                    text = self.inline_children(item).strip()
                    if text:
                        items.append("• " + text)
                if items:
                    parts.append(("<br>".join(items), True))
            elif name == "table":
                flush_inline()
                rows = []
                for row in direct_rows(child):
                    cells = [self.cell_md(c) for c in direct_cells(row)]
                    values = [value for value in cells if value]
                    if values:
                        rows.append(" / ".join(values))
                if rows:
                    parts.append(("<br>".join(rows), True))
            elif name == "pre":
                flush_inline()
                parts.append(("<code>" + escape_inline(node_text(child)) + "</code>", True))
            elif name in ("strong", "b"):
                inline_buffer.append("**" + self.inline_children(child).strip() + "**")
            elif name in ("em", "i"):
                inline_buffer.append("*" + self.inline_children(child).strip() + "*")
            elif name in ("code", "tt") or (
                name == "span" and "inlinecode" in (child.get("class") or [])
            ):
                inline_buffer.append(code_span(node_text(child)))
            else:
                text = self.inline(child).strip()
                if text:
                    inline_buffer.append(text)
        flush_inline()

        value = ""
        previous_block = False
        for text, is_block in parts:
            text = re.sub(r"\s+", " ", text).strip()
            if not text:
                continue
            if value:
                value += "<br>" if (is_block or previous_block) else " "
            value += text
            previous_block = is_block
        return value.replace("|", "\\|")

    def is_kv_table(self, table: Tag) -> bool:
        rows = direct_rows(table)
        if not rows:
            return False
        labels: list[str] = []
        for row in rows:
            cells = direct_cells(row)
            if len(cells) != 2:
                return False
            labels.append(node_text(cells[0]))
        known = {
            "Method Name",
            "Argument Type",
            "Return Type",
            "Description",
        }
        first = labels[0].rstrip(":") if labels else ""
        if first in known:
            return True
        return bool(labels) and all(label.endswith(":") for label in labels if label)

    def table(self, table: Tag) -> str:
        classes = table.get("class") or []
        self.in_table = True
        try:
            if "commandtable2" in classes:
                result = self.commandtable2(table)
                if result:
                    return result
            if "commandtable" in classes:
                if self.is_kv_table(table):
                    return self.kv_table(table)
                return self.normal_table(table)
            if "inline" in classes:
                return self.inline_table(table)
            return self.normal_table(table)
        finally:
            self.in_table = False

    def normal_table(self, table: Tag) -> str:
        rows = direct_rows(table)
        if not rows:
            return ""
        first_cells = direct_cells(rows[0])
        has_header = any(cell.name == "th" for cell in first_cells)
        headers = (
            [self.cell_md(cell) for cell in first_cells]
            if has_header
            else ["" for _ in first_cells]
        )
        data_rows = rows[1:] if has_header else rows
        if not data_rows and not has_header:
            return ""
        column_count = max(
            [len(headers)] + [len(direct_cells(row)) for row in data_rows] or [0]
        )
        if column_count <= 0:
            return ""
        headers += [""] * (column_count - len(headers))
        lines = [
            "| " + " | ".join(headers) + " |",
            "|" + "---|" * column_count,
        ]
        for row in data_rows:
            cells = direct_cells(row)
            if not cells:
                continue
            values: list[str] = []
            for cell in cells:
                value = self.cell_md(cell)
                span = int(cell.get("colspan", 1) or 1)
                values.append(value)
                values.extend([""] * (span - 1))
            values += [""] * (column_count - len(values))
            lines.append("| " + " | ".join(values[:column_count]) + " |")
        return "\n".join(lines)

    def kv_table(self, table: Tag) -> str:
        lines: list[str] = []
        for row in direct_rows(table):
            cells = direct_cells(row)
            if len(cells) < 2:
                continue
            key = self.cell_md(cells[0]).strip()
            key = re.sub(r"^\*\*|\*\*$", "", key).rstrip(":").strip()
            value = self.cell_md(cells[1])
            if key:
                lines.append(f"- **{key}:** {value}")
            elif value:
                lines.append(f"- {value}")
        return "\n".join(lines)

    def inline_table(self, table: Tag) -> str:
        rows = direct_rows(table)
        if not rows:
            return ""
        two_columns = all(len(direct_cells(row)) == 2 for row in rows)
        has_header = any(cell.name == "th" for cell in direct_cells(rows[0]))
        if two_columns and not has_header:
            lines: list[str] = []
            for row in rows:
                cells = direct_cells(row)
                key = self.cell_md(cells[0]).strip()
                key = re.sub(r"^\*\*|\*\*$", "", key).strip()
                value = self.cell_md(cells[1])
                lines.append(f"- **{key}**: {value}" if key else f"- {value}")
            return "\n".join(lines)
        return self.normal_table(table)

    def commandtable2(self, table: Tag) -> str:
        rows = direct_rows(table)
        column_count = max(
            (len(direct_cells(row)) for row in rows),
            default=0,
        )
        header = ["Description"] if column_count <= 1 else ["Possible values", "Description"]
        sections: list[dict] = []
        current: Optional[dict] = None

        for row in rows:
            classes = row.get("class") or []
            if "commandtable2-section" in classes:
                cell = row.find(["td", "th"])
                if cell is None:
                    continue
                text = node_text(cell)
                anchor_tag = cell.find("a", id=True)
                anchor = anchor_tag.get("id") if anchor_tag else ""
                match = re.match(r"(\S+)\s*(.*)", text)
                argument = match.group(1) if match else text
                modifiers = match.group(2) if match else ""
                current = {
                    "argument": argument,
                    "modifiers": modifiers,
                    "anchor": anchor,
                    "rows": [],
                }
                sections.append(current)
                continue

            cells = direct_cells(row)
            if any(cell.name == "th" for cell in cells):
                header_cells = [self.cell_md(cell) for cell in cells if cell.name == "th"]
                if header_cells:
                    header = header_cells
                continue

            if current is None or not cells:
                continue
            if len(header) == 1:
                current["rows"].append(self.cell_md(cells[0]))
            elif len(cells) >= 2:
                current["rows"].append((self.cell_md(cells[0]), self.cell_md(cells[1])))

        if not sections:
            return ""

        parts: list[str] = []
        for section in sections:
            if section["anchor"]:
                parts.append(f'<a id="{section["anchor"]}"></a>')
            heading = f'### `{section["argument"]}`'
            if section["modifiers"]:
                heading += f' `{section["modifiers"]}`'
            parts.append(heading)
            if section["rows"]:
                if len(header) == 1:
                    values = [str(value) for value in section["rows"] if value]
                    if values:
                        parts.append("<br><br>".join(values))
                else:
                    parts.append(f"| {header[0]} | {header[1]} |")
                    parts.append("|---|---|")
                    for key, value in section["rows"]:
                        parts.append(f"| {key} | {value} |")
            parts.append("")
        return "\n".join(parts).strip()

    # -- evaluator -----------------------------------------------------

    def signature_text(self, node: Tag) -> str:
        chunks: list[str] = []
        for descendant in node.descendants:
            if isinstance(descendant, NavigableString):
                chunks.append(str(descendant))
            elif isinstance(descendant, Tag) and descendant.name == "br":
                chunks.append("\n")
        text = "".join(chunks).replace("\xa0", " ")
        text = re.sub(r"[ \t]+", " ", text)
        text = re.sub(r"\n[ \t]*", "\n", text)
        text = re.sub(r"\n{2,}", "\n", text)
        return text.strip()

    def evalcmd(self, node: Tag) -> str:
        definition = node.find("evalcmd-defn")
        parts: list[str] = []
        if definition:
            signature = self.signature_text(definition)
            if signature:
                parts.append(fenced_code(signature, "text"))

        for child in node.children:
            if isinstance(child, Tag) and child.name == "evalcmd-defn":
                continue
            if isinstance(child, Tag) and child.name == "h4":
                parts.append("#### " + self.inline_children(child).strip())
            elif isinstance(child, Tag) and child.name == "h3":
                parts.append("**" + self.inline_children(child).strip() + "**")
            else:
                value = self.block(child)
                if value.strip():
                    parts.append(value.strip())
        return "\n\n".join(parts)

    # -- page ----------------------------------------------------------

    def convert(self, soup: BeautifulSoup, fallback_title: str) -> tuple[str, dict]:
        content = soup.select_one("div.dokuwiki.export") or soup.body or soup

        for tag in content.find_all(["script", "style", "noscript"]):
            tag.decompose()
        for tag in content.find_all(class_=re.compile(r"(^|\s)(secedit|docInfo)(\s|$)")):
            tag.decompose()

        title_node = None
        for selector in ("h2#page_header", "h1", "h2"):
            title_node = content.select_one(selector)
            if title_node:
                break
        heading_levels = [
            int(tag.name[1])
            for tag in content.find_all(re.compile(r"^h[1-6]$"))
            if tag is not title_node
        ]
        if heading_levels:
            self.min_heading_level = min(heading_levels)

        if title_node:
            self.title = node_text(title_node)
            title_node.decompose()
        else:
            definition = content.find("evalcmd-defn")
            if definition:
                first_bold = definition.find("b")
                self.title = (
                    node_text(first_bold)
                    if first_bold
                    else node_text(definition).split("(", 1)[0]
                )
            else:
                self.title = fallback_title
        if not self.title:
            self.title = fallback_title or self.page_id.split(":")[-1]

        body = self.blocks(content).strip()
        if not body:
            body = "_No content extracted._"

        markdown = (
            f"<!-- source: {official_link(self.page_id)} -->\n"
            f'<a id="page_header"></a>\n'
            f"# {escape_inline(self.title)}\n\n"
            f"{body}\n\n"
            f"---\n"
            f"*Source: [Directory Opus Manual]({official_link(self.page_id)})*\n"
        )

        summary = ""
        for paragraph in content.find_all("p"):
            if paragraph.find_parent(["table", "evalcmd-defn"]):
                continue
            text = node_text(paragraph)
            if text and "This topic does not exist yet" not in text:
                summary = text
                break
        if not summary:
            summary = self.title

        metadata = {
            "title": self.title,
            "summary": summary[:240],
            "headings": self.headings[:40],
        }

        if self.page_id.startswith("reference:scripting_reference:scripting_objects:"):
            properties = 0
            methods = 0
            for table in content.find_all("table", class_="commandtable"):
                rows = direct_rows(table)
                if not rows:
                    continue
                header = " ".join(node_text(cell) for cell in direct_cells(rows[0]))
                count = max(0, len(rows) - 1)
                if "Property" in header:
                    properties = count
                elif "Method" in header:
                    methods = count
            metadata["properties"] = properties
            metadata["methods"] = methods

        if self.page_id.startswith("reference:scripting_reference:scripting_events:"):
            for table in content.find_all("table", class_="commandtable"):
                if not self.is_kv_table(table):
                    continue
                for row in direct_rows(table):
                    cells = direct_cells(row)
                    if len(cells) < 2:
                        continue
                    key = node_text(cells[0]).rstrip(":")
                    value = self.cell_md(cells[1])
                    if key == "Argument Type":
                        metadata["argument"] = value
                    elif key == "Return Type":
                        metadata["return"] = value

        if self.page_id.startswith("reference:evaluator:"):
            definition = content.find("evalcmd-defn")
            if definition:
                metadata["signature"] = squash(self.signature_text(definition))[:240]

        if self.page_id.startswith("reference:command_reference:internal_commands:"):
            metadata["argument_count"] = len(
                content.find_all("tr", class_="commandtable2-section")
            )

        return markdown, metadata


# ---------------------------------------------------------------------------
# Output generation
# ---------------------------------------------------------------------------


SAFE_PAGE_ID = re.compile(r"^[A-Za-z0-9_.:-]+$")


def validate_page_id(page_id: str) -> None:
    """Reject IDs that could escape docs/dopus13/manual when converted to a path."""
    if not page_id or not SAFE_PAGE_ID.fullmatch(page_id):
        raise ValueError(f"unsafe page id: {page_id!r}")
    if any(part in ("", ".", "..") for part in page_id.split(":")):
        raise ValueError(f"unsafe page id: {page_id!r}")


def page_output_path(page_id: str) -> str:
    validate_page_id(page_id)
    relative = "manual/" + page_id.replace(":", "/") + ".md"
    target = (DOCS_ROOT / relative).resolve()
    try:
        target.relative_to(MANUAL_DIR.resolve())
    except ValueError as exc:
        raise ValueError(f"page id escapes manual directory: {page_id!r}") from exc
    return relative


def write_text(path: Path, text: str) -> None:
    """Write UTF-8 text using the CRLF convention of this repository."""
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    path.write_text(normalized, encoding="utf-8", newline="\r\n")


def load_pages() -> list[dict]:
    path = DOCS_ROOT / "pages.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def load_version_info() -> dict:
    path = DOCS_ROOT / "VERSION.json"
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def normalize_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def sha256_text(text: str) -> str:
    return hashlib.sha256(normalize_newlines(text).encode("utf-8")).hexdigest()


def pages_digest(page_hashes: dict[str, dict]) -> str:
    payload = {
        page_id: page_hashes[page_id].get("source_sha256", "")
        for page_id in sorted(page_hashes)
    }
    canonical = json.dumps(
        payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return sha256_text(canonical)


def history_index_path() -> Path:
    return HISTORY_DIR / "index.json"


def load_history_file(file_name: str) -> dict:
    path = HISTORY_DIR / file_name
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def load_history_index() -> list[dict]:
    path = history_index_path()
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                entries = [
                    entry
                    for entry in data
                    if isinstance(entry, dict) and entry.get("file")
                ]
                if entries:
                    return entries
        except (json.JSONDecodeError, OSError):
            pass

    entries: list[dict] = []
    if not HISTORY_DIR.exists():
        return entries
    for file in sorted(HISTORY_DIR.glob("*.json")):
        if file.name == "index.json":
            continue
        data = load_history_file(file.name)
        if not data:
            continue
        changes = data.get("changes", {})
        entries.append(
            {
                "version": data.get("version", file.stem),
                "snapshot": data.get("snapshot", file.stem),
                "generated_at": data.get("generated_at", ""),
                "pages": len(data.get("pages", {})),
                "added": len(changes.get("added", [])),
                "removed": len(changes.get("removed", [])),
                "content_changed": len(changes.get("content_changed", [])),
                "render_changed": len(changes.get("render_changed", [])),
                "initial": bool(changes.get("initial")),
                "file": file.name,
            }
        )
    entries.sort(key=lambda entry: entry.get("generated_at", ""), reverse=True)
    return entries


def load_latest_history() -> tuple[Optional[dict], list[dict]]:
    index = load_history_index()
    if not index:
        return None, []
    return load_history_file(index[0]["file"]) or None, index


def choose_snapshot(history_index: list[dict]) -> tuple[str, str]:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    used = {entry.get("snapshot", "") for entry in history_index}
    if today not in used:
        return today, today.replace("-", ".")
    suffix = 2
    while f"{today}.{suffix}" in used:
        suffix += 1
    snapshot = f"{today}.{suffix}"
    return snapshot, snapshot.replace("-", ".")


def generate_changelog(history_index: list[dict]) -> str:
    lines = [
        "# Directory Opus 13 文档快照变更记录",
        "",
        "> 记录本地抓取快照之间的变化，不是 Opus 软件发布说明。",
        "> 完整逐页哈希见 `history/`。",
        "",
    ]
    for entry in history_index:
        version = entry.get("version") or entry.get("snapshot") or "unknown"
        lines.append(f"## {version}")
        lines.append("")
        if entry.get("initial"):
            lines.append(f"- 初始快照：{entry.get('pages', 0)} 页。")
        else:
            lines.append(
                f"- 页面：{entry.get('pages', 0)}"
                f"（新增 {entry.get('added', 0)} / 内容修改 {entry.get('content_changed', 0)}"
                f" / 仅渲染修改 {entry.get('render_changed', 0)} / 删除 {entry.get('removed', 0)}）"
            )

        data = load_history_file(entry["file"])
        changes = data.get("changes", {})
        if not entry.get("initial"):
            for key, label in (
                ("added", "新增"),
                ("removed", "删除"),
                ("content_changed", "内容修改"),
                ("render_changed", "仅渲染修改"),
            ):
                ids = changes.get(key, [])
                if not ids:
                    continue
                shown = ids[:20]
                suffix = f" 等 {len(ids)} 个" if len(ids) > 20 else ""
                lines.append(
                    f"- {label}：{', '.join(f'`{page_id}`' for page_id in shown)}{suffix}"
                )
        lines.append(f"- 详情：`history/{entry['file']}`")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def write_version_info(version_info: dict) -> None:
    write_text(
        DOCS_ROOT / "VERSION.json",
        json.dumps(version_info, ensure_ascii=False, indent=2) + "\n",
    )


def write_snapshot(
    page_hashes: dict[str, dict],
    history_index: list[dict],
    *,
    snapshot: str,
    version: str,
    generated_at: str,
    changes: dict[str, list[str]],
    initial: bool,
) -> dict:
    HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    history_name = f"{snapshot}.json"
    history_data = {
        "schema": HISTORY_SCHEMA,
        "version": version,
        "snapshot": snapshot,
        "generated_at": generated_at,
        "source": BASE,
        "pages": {
            page_id: page_hashes[page_id] for page_id in sorted(page_hashes)
        },
        "changes": {
            "initial": initial,
            "added": changes["added"],
            "removed": changes["removed"],
            "content_changed": changes["content_changed"],
            "render_changed": changes["render_changed"],
        },
    }
    write_text(
        HISTORY_DIR / history_name,
        json.dumps(history_data, ensure_ascii=False, indent=2) + "\n",
    )

    entry = {
        "version": version,
        "snapshot": snapshot,
        "generated_at": generated_at,
        "pages": len(page_hashes),
        "added": len(changes["added"]),
        "removed": len(changes["removed"]),
        "content_changed": len(changes["content_changed"]),
        "render_changed": len(changes["render_changed"]),
        "initial": initial,
        "file": history_name,
    }
    new_index = [entry] + [
        existing for existing in history_index if existing.get("file") != history_name
    ]
    write_text(
        history_index_path(),
        json.dumps(new_index, ensure_ascii=False, indent=2) + "\n",
    )

    version_info = {
        "schema": 1,
        "product": "Directory Opus",
        "edition": "13",
        "version": version,
        "snapshot": snapshot,
        "source": BASE,
        "generated_at": generated_at,
        "last_checked": generated_at,
        "pages": len(page_hashes),
        "failed": 0,
        "scraper_version": SCRAPER_VERSION,
        "history": f"history/{history_name}",
        "manifest_sha256": pages_digest(page_hashes),
    }
    write_version_info(version_info)
    write_text(DOCS_ROOT / "CHANGELOG.md", generate_changelog(new_index))
    return version_info


def link_for(page: str, mode: str, pages_by_id: dict[str, dict]) -> str:
    if mode == "official" or page not in pages_by_id:
        return official_link(page)
    return pages_by_id[page]["path"]


def render_toc_nodes(
    nodes: Iterable[TocNode],
    link_fn: Callable[[str], str],
    pages_by_id: dict[str, dict],
    depth: int = 0,
    rendered: Optional[set[str]] = None,
) -> list[str]:
    if rendered is None:
        rendered = set()
    lines: list[str] = []
    for node in nodes:
        link = None
        if node.page and node.page in pages_by_id and node.page not in rendered:
            link = link_fn(node.page)
            rendered.add(node.page)
        if link:
            line = f"{'  ' * depth}- [{node.label}]({link})"
        else:
            line = f"{'  ' * depth}- **{node.label}**"
        if link and depth == 0:
            summary = pages_by_id[node.page].get("summary", "")
            if summary:
                line += f" — {summary[:120]}"
        lines.append(line)
        lines.extend(
            render_toc_nodes(
                node.children,
                link_fn,
                pages_by_id,
                depth + 1,
                rendered,
            )
        )
    return lines


def generate_index(mode: str) -> str:
    pages = load_pages()
    pages_by_id = {page["id"]: page for page in pages}
    if mode == "official":
        link_fn = lambda page: official_link(page)
    else:
        link_fn = lambda page: page_output_path(page)

    trees, _, _ = load_toc_trees()
    rendered: set[str] = set()
    version_info = load_version_info()
    version = version_info.get("version") or datetime.now(timezone.utc).strftime("%Y.%m.%d")
    snapshot = version_info.get("snapshot") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if mode == "official":
        intro = (
            "本索引按官方目录顺序整理，链接指向官方在线手册。"
            "本地全文版请使用 `INDEX.local.md`。"
        )
    else:
        intro = "本索引按官方目录顺序整理，链接指向本地 Markdown 全文。"
    lines = [
        "# Directory Opus 13 手册索引",
        "",
        f"> 来源：[Directory Opus Manual]({BASE}/doku.php) · "
        f"快照：{version} · 抓取日期：{snapshot} · "
        f"页面数：{len(pages)}",
        "",
        intro,
        "",
        "## 快速入口",
        "",
        f"- [脚本入口 SCRIPTING.md]({'SCRIPTING.md' if mode == 'official' else 'SCRIPTING.local.md'})",
        f"- [对象汇总]({'reference/objects.md' if mode == 'official' else 'reference/objects.local.md'})",
        f"- [事件汇总]({'reference/events.md' if mode == 'official' else 'reference/events.local.md'})",
        f"- [Evaluator 函数汇总]({'reference/evaluator-functions.md' if mode == 'official' else 'reference/evaluator-functions.local.md'})",
        f"- [命令汇总]({'reference/commands.md' if mode == 'official' else 'reference/commands.local.md'})",
        "- [变更记录 CHANGELOG.md](CHANGELOG.md)",
        "",
    ]

    for toc_id, zh_title, en_title in TOC_FILES:
        lines.append(f"## {zh_title}（{en_title}）")
        lines.append("")
        lines.extend(
            render_toc_nodes(
                trees.get(toc_id, []),
                link_fn,
                pages_by_id,
                rendered=rendered,
            )
        )
        lines.append("")

    remaining = [page for page in pages if page["id"] not in rendered]
    if remaining:
        lines.append("## 未列入目录的页面")
        lines.append("")
        grouped: dict[str, list[dict]] = {}
        for page in remaining:
            grouped.setdefault(page["id"].split(":")[0], []).append(page)
        for namespace in sorted(grouped):
            lines.append(f"### {namespace}")
            lines.append("")
            for page in sorted(grouped[namespace], key=lambda item: item["id"]):
                lines.append(f"- [{page['title']}]({link_fn(page['id'])})")
            lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def load_toc_trees() -> tuple[dict[str, list[TocNode]], list[str], dict[str, str]]:
    trees: dict[str, list[TocNode]] = {}
    order: list[str] = []
    labels: dict[str, str] = {}
    for toc_id, _, _ in TOC_FILES:
        cache = CACHE_DIR / "toc" / (
            hashlib.sha1(toc_id.encode()).hexdigest() + ".txt"
        )
        if not cache.exists():
            continue
        raw = cache.read_text(encoding="utf-8")
        entries = parse_toc_entries(raw)
        trees[toc_id] = build_toc_tree(entries)
        for _, page, label in entries:
            if page not in labels:
                order.append(page)
                labels[page] = label
    return trees, order, labels


def table_cell(value) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ").strip()


SUMMARY_OBJECT_LINK = re.compile(r"\]\((\.\./scripting_objects/[^)]+)\)")


def rewrite_summary_links(text: str) -> str:
    """Point argument/return links at the generated manual from reference/*.md."""
    def replace(match: re.Match[str]) -> str:
        target = match.group(1)
        path, separator, anchor = target.partition("#")
        name = path.rsplit("/", 1)[-1]
        rewritten = "../manual/reference/scripting_reference/scripting_objects/" + name
        if separator:
            rewritten += "#" + anchor
        return "](" + rewritten + ")"

    return SUMMARY_OBJECT_LINK.sub(replace, str(text))


def generate_summary_table(kind: str, mode: str) -> str:
    pages = load_pages()
    if mode == "official":
        link_fn = lambda page: official_link(page)
    else:
        link_fn = lambda page: posixpath.relpath(
            page_output_path(page), start="reference"
        )

    if kind == "objects":
        items = [
            page
            for page in pages
            if page["id"].startswith(
                "reference:scripting_reference:scripting_objects:"
            )
        ]
        rows = ["| 对象 | 说明 | 属性 | 方法 |", "|---|---|---:|---:|"]
        for page in sorted(items, key=lambda item: item["title"].lower()):
            rows.append(
                f"| [{page['title']}]({link_fn(page['id'])}) | "
                f"{table_cell(page.get('summary', '')[:160])} | "
                f"{page.get('properties', '')} | {page.get('methods', '')} |"
            )
        title = "# 脚本对象汇总"
        intro = "共 %d 个对象。属性/方法数量由官方页面表格自动统计。" % len(items)
    elif kind == "events":
        items = [
            page
            for page in pages
            if page["id"].startswith(
                "reference:scripting_reference:scripting_events:"
            )
        ]
        rows = ["| 事件 | 参数对象 | 返回 | 说明 |", "|---|---|---|---|"]
        for page in sorted(items, key=lambda item: item["title"].lower()):
            rows.append(
                f"| [{page['title']}]({link_fn(page['id'])}) | "
                f"{table_cell(rewrite_summary_links(page.get('argument', '')))} | "
                f"{table_cell(rewrite_summary_links(page.get('return', '')))} | "
                f"{table_cell(page.get('summary', '')[:160])} |"
            )
        title = "# 脚本事件汇总"
        intro = "共 %d 个事件。参数和返回值由官方页面表格自动提取。" % len(items)
    elif kind == "evaluator-functions":
        items = [
            page
            for page in pages
            if page["id"].startswith("reference:evaluator:") and page.get("signature")
        ]
        rows = ["| 函数 | 签名 | 说明 |", "|---|---|---|"]
        for page in sorted(items, key=lambda item: item["title"].lower()):
            signature = page.get("signature", "").replace("|", "\\|")
            rows.append(
                f"| [{page['title']}]({link_fn(page['id'])}) | "
                f"`{signature[:180]}` | {table_cell(page.get('summary', '')[:160])} |"
            )
        title = "# Evaluator 函数汇总"
        intro = "共 %d 个 Evaluator 函数。" % len(items)
    elif kind == "commands":
        items = [
            page
            for page in pages
            if page["id"].startswith(
                "reference:command_reference:internal_commands:"
            )
        ]
        rows = ["| 命令 | 参数数 | 说明 |", "|---|---:|---|"]
        for page in sorted(items, key=lambda item: item["title"].lower()):
            rows.append(
                f"| [{page['title']}]({link_fn(page['id'])}) | "
                f"{page.get('argument_count', '')} | "
                f"{table_cell(page.get('summary', '')[:180])} |"
            )
        title = "# 内部命令汇总"
        intro = "共 %d 个内部命令。" % len(items)
    else:
        return ""

    return (
        f"{title}\n\n"
        f"> {intro} 来源：[Directory Opus Manual]({BASE}/doku.php)\n\n"
        + "\n".join(rows)
        + "\n"
    )


def scripting_guide(mode: str) -> str:
    pages = load_pages()
    pages_by_id = {page["id"]: page for page in pages}

    specials = {
        "INDEX.md": ("INDEX.md", "INDEX.local.md"),
        "reference/objects.md": ("reference/objects.md", "reference/objects.local.md"),
        "reference/events.md": ("reference/events.md", "reference/events.local.md"),
        "reference/evaluator-functions.md": (
            "reference/evaluator-functions.md",
            "reference/evaluator-functions.local.md",
        ),
        "reference/commands.md": ("reference/commands.md", "reference/commands.local.md"),
    }

    def link(page: str, label: Optional[str] = None) -> str:
        if page in specials:
            url = specials[page][0 if mode == "official" else 1]
        else:
            url = (
                official_link(page)
                if mode == "official" or page not in pages_by_id
                else pages_by_id[page]["path"]
            )
        return f"[{label or page.split(':')[-1]}]({url})"

    version_info = load_version_info()
    version_line = ""
    if version_info.get("version"):
        version_line = (
            f"> 文档快照：{version_info['version']} · "
            f"页面数：{len(pages)}\n\n"
        )

    return f"""# Directory Opus 脚本入口

{version_line}> 本文是中文导读，不是官方文档的替代品。完整 API 请查看
> {link('reference:scripting_reference:scripting_objects', '脚本对象')}、
> {link('reference:scripting_reference:scripting_events', '脚本事件')}、
> {link('reference:evaluator', 'Evaluator 函数')} 和
> {link('reference:command_reference', '命令参考')}。

## 三种脚本形式

Directory Opus 的脚本接口基于 ActiveX，常用 JScript 和 VBScript。脚本有三种使用方式：

1. **重命名脚本（Rename Scripts）**：写在高级重命名对话框中，实现 `OnGetNewName`，完全控制文件重命名。见 {link('scripting:rename_scripts')}。
2. **脚本函数（Script Functions）**：直接写在按钮、菜单或快捷键里，入口通常是 `OnClick`。见 {link('scripting:script_functions')}。
3. **脚本加载项（Script Add-ins）**：安装到 Script Addins 目录，由事件驱动；可实现自定义命令、列、FAYT、配置页等。见 {link('scripting:script_add-ins')}。

## 全局对象

- **DOpus**：所有脚本都能访问。提供 `DOpus.Output`、`DOpus.Create()`、`DOpus.Dlg()`、`DOpus.FSUtil()`、`DOpus.Listers` 等。见 {link('reference:scripting_reference:scripting_objects:dopus')}。
- **Script**：脚本加载项的事件处理函数会收到，提供脚本自身的信息。见 {link('reference:scripting_reference:scripting_objects:script')}。

## 对象模型（常用）

```text
DOpus
├── Listers ── Lister ── Tab ── Item / Items
├── Create() ── DOpusFactory ── Vector / Map / Blob / Date / Path ...
├── FSUtil()
├── Dlg() ── Dialog ── Control / Msg
└── Toolbars / Vars / Aliases / Favorites ...

ClickData / ScriptCommandData
└── Func ── Command / Args / Tab / Item ...

脚本加载项初始化
└── ScriptInitData ── ScriptCommand / ScriptColumn / ScriptFAYTCommand
```

常用对象：

- {link('reference:scripting_reference:scripting_objects:lister', 'Lister')}：文件窗口，包含标签页、工具栏、树等。
- {link('reference:scripting_reference:scripting_objects:tab', 'Tab')}：文件夹标签页，包含 `files`、`selected`、`all`、`dir` 等集合。
- {link('reference:scripting_reference:scripting_objects:item', 'Item')}：文件或文件夹，提供名称、大小、时间、元数据等。
- {link('reference:scripting_reference:scripting_objects:func', 'Func')}：命令执行环境，包含 `command`、`sourcetab`、`desttab`、`args`、`qualifiers`。
- {link('reference:scripting_reference:scripting_objects:command', 'Command')}：内部命令构造器，用 `RunCommand()` 执行命令。
- {link('reference:scripting_reference:scripting_objects:dialog', 'Dialog')}：脚本对话框和弹出菜单。
- {link('reference:scripting_reference:scripting_objects:vector', 'Vector')} / {link('reference:scripting_reference:scripting_objects:map', 'Map')}：轻量容器。
- {link('reference:scripting_reference:scripting_objects:path', 'Path')}：路径操作。

## 常用代码片段（JScript）

### 遍历当前标签页选中的文件

```js
function OnClick(clickData) {{
    var tab = clickData.func.sourcetab;
    var files = new Enumerator(tab.selected);
    for (; !files.atEnd(); files.moveNext()) {{
        var item = files.item();
        DOpus.Output(item.name + "  " + item.size);
    }}
}}
```

### 运行内部命令

```js
function OnClick(clickData) {{
    var cmd = clickData.func.command;
    cmd.ClearFiles();
    cmd.AddFile(clickData.func.sourcetab.selected(0));
    cmd.RunCommand('Copy MOVE TO "D:\\\\Backup"');
}}
```

### 增加自定义命令（脚本加载项）

```js
function OnInit(initData) {{
    initData.name = "MyScript";
    initData.desc = "Example script add-in";
    initData.default_enable = true;

    var cmd = initData.AddCommand();
    cmd.name = "MyCommand";
    cmd.method = "OnMyCommand";
    cmd.label = "My Command";
    cmd.desc = "Example command";
    cmd.template = "PATH/K";
}}

function OnMyCommand(scriptCmdData) {{
    var cmd = scriptCmdData.func.command;
    var path = scriptCmdData.func.args.got_arg.path
        ? scriptCmdData.func.args.path
        : "C:\\\\";
    cmd.RunCommand('Go PATH="' + path + '" NEWTAB=findexisting');
}}
```

### 显示一个简单对话框

```js
function OnClick(clickData) {{
    var dlg = clickData.func.Dlg();
    dlg.title = "Hello";
    dlg.message = "Hello from Directory Opus!";
    dlg.buttons = "OK";
    dlg.icon = "info";
    dlg.Show();
}}
```

### 读取文件元数据

```js
function OnClick(clickData) {{
    var item = clickData.func.sourcetab.selected(0);
    if (!item) return;
    DOpus.Output("Description: " + item.metadata.other.usercomment);
}}
```

> 元数据字段因文件类型而异，完整列表见 {link('reference:metadata_keywords', 'Metadata Keywords')}。
> 写入元数据请使用 `SetAttr META` 命令，例如 `SetAttr META "comment:New description"`，详见
> {link('file_operations:editing_metadata:programmatic_setting_of_metadata', 'Programmatic setting of Metadata')}。

## 事件

脚本加载项通过实现事件函数来响应 Opus 的行为。常用事件：

- {link('reference:scripting_reference:scripting_events:onclick', 'OnClick')}：按钮/快捷键脚本函数入口。
- {link('reference:scripting_reference:scripting_events:oninit', 'OnInit')}：脚本加载项初始化。
- {link('reference:scripting_reference:scripting_events:onaddcommands', 'OnAddCommands')}：添加自定义命令。
- {link('reference:scripting_reference:scripting_events:onaddcolumns', 'OnAddColumns')}：添加自定义列。
- {link('reference:scripting_reference:scripting_events:ongetnewname', 'OnGetNewName')}：重命名脚本入口。
- {link('reference:scripting_reference:scripting_events:onbeforefolderchange', 'OnBeforeFolderChange')} / {link('reference:scripting_reference:scripting_events:onafterfolderchange', 'OnAfterFolderChange')}：文件夹切换。
- {link('reference:scripting_reference:scripting_events:ondoubleclick', 'OnDoubleClick')}：双击文件。
- {link('reference:scripting_reference:scripting_events:onfilesystemchange', 'OnFilesystemChange')}：文件系统变化。

完整列表见 {link('reference:scripting_reference:scripting_events', '脚本事件汇总')}。

## Evaluator

Evaluator 是 Opus 的表达式语言，可用于列、状态栏、按钮标签、重命名等。它和 JScript/VBScript 脚本是两套不同的机制：

- 指南：{link('evaluator')}
- 函数参考：{link('reference:evaluator', 'Evaluator Functions')}

## 命令

按钮、菜单和快捷键由内部命令或外部程序组成。常用内部命令：

- {link('reference:command_reference:internal_commands:copy', 'Copy')}
- {link('reference:command_reference:internal_commands:go', 'Go')}
- {link('reference:command_reference:internal_commands:select', 'Select')}
- {link('reference:command_reference:internal_commands:rename', 'Rename')}
- {link('reference:command_reference:internal_commands:set', 'Set')}
- {link('reference:command_reference:internal_commands:toolbar', 'Toolbar')}

命令参数、修饰符和外部控制码见 {link('reference:command_reference', '命令参考')}。

## 继续阅读

- {link('INDEX.md', '总索引')}
- {link('reference/objects.md', '对象汇总')}
- {link('reference/events.md', '事件汇总')}
- {link('reference/evaluator-functions.md', 'Evaluator 函数汇总')}
- {link('reference/commands.md', '命令汇总')}
- {link('reference:rename_macro_language', '重命名宏语言')}
- {link('reference:wildcard_reference', '通配符与正则')}
- {link('reference:textual_filters', '文本过滤器')}
- {link('reference:dopusrt_reference', 'DOpusRT')}
"""


def generate_llms(mode: str) -> str:
    pages = load_pages()
    pages_by_id = {page["id"]: page for page in pages}
    link_fn = (
        (lambda page: official_link(page))
        if mode == "official"
        else (lambda page: page_output_path(page))
    )

    def entry(page_id: str, label: Optional[str] = None) -> str:
        page = pages_by_id.get(page_id)
        title = label or (page["title"] if page else page_id.split(":")[-1])
        summary = page.get("summary", "") if page else ""
        line = f"- [{title}]({link_fn(page_id)})"
        if summary:
            line += f": {summary[:180]}"
        return line

    sections = [
        (
            "使用说明",
            [
                "basic_concepts",
                "file_operations",
                "ftp",
                "additional_functionality",
            ],
        ),
        ("配置", ["preferences", "customize", "file_types"]),
        (
            "编程",
            [
                "scripting",
                "scripting:script_functions",
                "scripting:script_add-ins",
                "scripting:rename_scripts",
                "scripting:script_dialogs",
                "evaluator",
            ],
        ),
        (
            "脚本参考",
            [
                "reference:scripting_reference:scripting_objects",
                "reference:scripting_reference:scripting_events",
                "reference:evaluator",
                "reference:command_reference",
            ],
        ),
        (
            "常用对象",
            [
                "reference:scripting_reference:scripting_objects:dopus",
                "reference:scripting_reference:scripting_objects:script",
                "reference:scripting_reference:scripting_objects:lister",
                "reference:scripting_reference:scripting_objects:tab",
                "reference:scripting_reference:scripting_objects:item",
                "reference:scripting_reference:scripting_objects:func",
                "reference:scripting_reference:scripting_objects:command",
                "reference:scripting_reference:scripting_objects:dialog",
                "reference:scripting_reference:scripting_objects:vector",
                "reference:scripting_reference:scripting_objects:map",
                "reference:scripting_reference:scripting_objects:path",
            ],
        ),
        (
            "常用事件",
            [
                "reference:scripting_reference:scripting_events:onclick",
                "reference:scripting_reference:scripting_events:oninit",
                "reference:scripting_reference:scripting_events:onaddcommands",
                "reference:scripting_reference:scripting_events:onaddcolumns",
                "reference:scripting_reference:scripting_events:ongetnewname",
                "reference:scripting_reference:scripting_events:onbeforefolderchange",
                "reference:scripting_reference:scripting_events:ondoubleclick",
            ],
        ),
        (
            "其他参考",
            [
                "reference:rename_macro_language",
                "reference:wildcard_reference",
                "reference:textual_filters",
                "reference:dopusrt_reference",
                "reference:status_bar_codes",
                "reference:metadata_keywords",
                "reference:icon_sets",
            ],
        ),
    ]

    version_info = load_version_info()
    version = version_info.get("version", "unknown")
    lines = [
        "# Directory Opus 13 Manual",
        "",
        f"> 文档快照：{version} · 页面数：{len(pages)}",
        "> 官方手册的本地整理版索引。来源：https://docs.dopus.com/ 。",
        "> 提交版链接指向官方在线手册；本地全文见 `llms-full.txt`。",
        "",
    ]
    for heading, page_ids in sections:
        lines.append(f"## {heading}")
        lines.append("")
        for page_id in page_ids:
            if page_id in pages_by_id:
                lines.append(entry(page_id))
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def generate_llms_full() -> str:
    pages = load_pages()
    version_info = load_version_info()
    version = version_info.get("version", "unknown")
    parts = [
        "# Directory Opus 13 Manual — Full Text",
        "",
        "> Generated from https://docs.dopus.com/ for personal offline use.",
        f"> Snapshot: {version}. Pages: {len(pages)}. Generated: {datetime.now(timezone.utc).isoformat()}",
        "",
        "---",
        "",
    ]
    for page in pages:
        path = DOCS_ROOT / page["path"]
        if not path.exists():
            continue
        content = path.read_text(encoding="utf-8")
        content = re.sub(r"<!-- source: .*? -->\n", "", content)
        content = re.sub(r"\n---\n\*Source:.*?\*\n?$", "\n", content, flags=re.S)
        parts.append(f"# {page['title']}\n")
        parts.append(f"Source: {page['source']}\n")
        parts.append(content.strip())
        parts.append("\n\n---\n")
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# Main workflow
# ---------------------------------------------------------------------------


def render_page(
    client: Client,
    page_id: str,
    page_set: set[str],
    page_paths: dict[str, str],
    titles: dict[str, str],
    output_path: str,
    link_mode: str,
) -> tuple[str, dict, dict]:
    html = client.get(
        {"id": page_id, "do": "export_xhtml"},
        kind="pages",
        key=page_id,
        suffix=".html",
    )
    if "This topic does not exist yet" in html:
        raise RuntimeError("page does not exist")
    soup = BeautifulSoup(html, "html5lib")
    converter = Converter(
        page_id=page_id,
        page_set=page_set,
        page_paths=page_paths,
        titles=titles,
        output_path=output_path,
        link_mode=link_mode,
    )
    fallback = titles.get(page_id, page_id.split(":")[-1])
    markdown, metadata = converter.convert(soup, fallback)
    metadata.update(
        {
            "id": page_id,
            "namespace": page_id.rsplit(":", 1)[0] if ":" in page_id else "",
            "path": output_path,
            "source": official_link(page_id),
        }
    )
    hashes = {
        "source_sha256": sha256_text(html),
        "markdown_sha256": sha256_text(markdown),
    }
    return markdown, metadata, hashes


def run(args: argparse.Namespace) -> int:
    DOCS_ROOT.mkdir(parents=True, exist_ok=True)
    MANUAL_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    PILOT_DIR.mkdir(parents=True, exist_ok=True)

    client = Client(delay=args.delay, force=args.force, offline=args.skip_fetch)

    print("Discovering pages from sitemap...", flush=True)
    all_pages, namespaces = enumerate_pages(client)
    all_pages = {
        page
        for page in all_pages
        if page not in META_PAGES
        and not page.startswith("playground:")
        and not page.startswith("wiki:")
    }
    print(f"  namespaces: {len(namespaces)}, pages: {len(all_pages)}", flush=True)

    print("Reading official table of contents...", flush=True)
    trees, toc_order, toc_labels = fetch_tocs(client)
    toc_position = {page: index for index, page in enumerate(toc_order)}

    pages = sorted(
        all_pages,
        key=lambda page: (toc_position.get(page, 10**9), page),
    )
    if args.only:
        pages = [
            page
            for page in pages
            if any(page.startswith(prefix) for prefix in args.only)
        ]
    if args.pilot:
        pages = [page for page in PILOT_PAGES if page in all_pages]
    if args.limit:
        pages = pages[: args.limit]
    if not pages:
        print("No pages selected.", file=sys.stderr)
        return 1

    if args.pilot:
        page_paths = {
            page: page.replace(":", "__") + ".md" for page in pages
        }
    else:
        # Use the full page set for link resolution even during partial runs,
        # so a subset conversion produces the same local links as a full run.
        page_paths = {page: page_output_path(page) for page in all_pages}

    print(f"Fetching and converting {len(pages)} pages...", flush=True)
    metadata_list: list[dict] = []
    page_hashes: dict[str, dict] = {}
    failed: list[dict] = []
    partial = bool(args.only or args.limit)

    for index, page_id in enumerate(pages, start=1):
        output_path = page_paths[page_id]
        if args.pilot:
            target = PILOT_DIR / output_path
            link_mode = "official"
        else:
            target = MANUAL_DIR / Path(output_path).relative_to("manual")
            link_mode = "local"

        try:
            markdown, metadata, hashes = render_page(
                client,
                page_id,
                all_pages,
                page_paths,
                toc_labels,
                output_path,
                link_mode,
            )
            write_text(target, markdown)
            metadata_list.append(metadata)
            page_hashes[page_id] = {
                "path": output_path,
                "source_sha256": hashes["source_sha256"],
                "markdown_sha256": hashes["markdown_sha256"],
            }
        except Exception as exc:  # noqa: BLE001
            failed.append({"id": page_id, "error": str(exc)})
            print(f"  FAILED {page_id}: {exc}", flush=True)

        if index % 25 == 0 or index == len(pages):
            print(f"  {index}/{len(pages)}", flush=True)

    metadata_list.sort(key=lambda item: (toc_position.get(item["id"], 10**9), item["id"]))

    if args.pilot:
        pilot_lines = [
            "# Pilot conversion report",
            "",
            f"- Pages: {len(metadata_list)}",
            f"- Failed: {len(failed)}",
            f"- Generated: {datetime.now(timezone.utc).isoformat(timespec='seconds')}",
            "",
            "| Page | Source | Markdown | Summary |",
            "|---|---|---|---|",
        ]
        for item in metadata_list:
            pilot_lines.append(
                f"| `{item['id']}` | [source]({item['source']}) | "
                f"`_pilot/{item['path']}` | {item.get('summary', '')[:120]} |"
            )
        for failure in failed:
            pilot_lines.append(f"\n- FAILED `{failure['id']}`: {failure['error']}")
        write_text(PILOT_DIR / "PILOT.md", "\n".join(pilot_lines) + "\n")
        print(f"Pilot written to {PILOT_DIR}", flush=True)
        return 0 if not failed else 2

    if failed:
        print(
            "Failures detected; skipping pages.json, manifest and history updates.",
            file=sys.stderr,
        )
        return 2

    if partial:
        print(
            "Partial run: skipping pages.json, manifest, history and index generation.",
            flush=True,
        )
        return 0

    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    previous, history_index = load_latest_history()
    previous_pages = (previous or {}).get("pages", {})
    current_ids = set(page_hashes)
    previous_ids = set(previous_pages)
    added = sorted(current_ids - previous_ids)
    removed = sorted(previous_ids - current_ids)
    content_changed = sorted(
        page_id
        for page_id in current_ids & previous_ids
        if page_hashes[page_id].get("source_sha256")
        != previous_pages[page_id].get("source_sha256")
    )
    render_changed = sorted(
        page_id
        for page_id in current_ids & previous_ids
        if page_hashes[page_id].get("source_sha256")
        == previous_pages[page_id].get("source_sha256")
        and page_hashes[page_id].get("markdown_sha256")
        != previous_pages[page_id].get("markdown_sha256")
    )
    changes = {
        "added": added,
        "removed": removed,
        "content_changed": content_changed,
        "render_changed": render_changed,
    }
    has_changes = bool(added or removed or content_changed or render_changed)
    initial = previous is None

    if initial or has_changes:
        snapshot, version = choose_snapshot(history_index)
        version_info = write_snapshot(
            page_hashes,
            history_index,
            snapshot=snapshot,
            version=version,
            generated_at=now,
            changes=changes,
            initial=initial,
        )
        if initial:
            print(f"Created initial snapshot {version} ({len(page_hashes)} pages).", flush=True)
        else:
            print(
                f"Created snapshot {version}: +{len(added)} / -{len(removed)} / "
                f"~{len(content_changed)} content / ~{len(render_changed)} render.",
                flush=True,
            )
    else:
        version_info = load_version_info()
        entry = history_index[0] if history_index else {}
        version = (
            version_info.get("version")
            or entry.get("version")
            or now[:10].replace("-", ".")
        )
        snapshot = (
            version_info.get("snapshot")
            or entry.get("snapshot")
            or now[:10]
        )
        generated_at = (
            version_info.get("generated_at")
            or entry.get("generated_at")
            or now
        )
        history_rel = version_info.get("history") or (
            f"history/{entry.get('file', snapshot + '.json')}"
        )
        version_info.update(
            {
                "schema": 1,
                "product": "Directory Opus",
                "edition": "13",
                "version": version,
                "snapshot": snapshot,
                "source": BASE,
                "generated_at": generated_at,
                "last_checked": now,
                "pages": len(page_hashes),
                "failed": 0,
                "scraper_version": SCRAPER_VERSION,
                "history": history_rel,
                "manifest_sha256": pages_digest(page_hashes),
            }
        )
        write_version_info(version_info)
        write_text(DOCS_ROOT / "CHANGELOG.md", generate_changelog(history_index))
        print("No content changes; snapshot version unchanged.", flush=True)

    write_text(
        DOCS_ROOT / "pages.json",
        json.dumps(metadata_list, ensure_ascii=False, indent=2) + "\n",
    )
    write_text(
        DOCS_ROOT / "manifest.json",
        json.dumps(
            {
                "source": BASE,
                "generated_at": now,
                "version": version_info.get("version"),
                "snapshot": version_info.get("snapshot"),
                "scraper_version": SCRAPER_VERSION,
                "pages": len(metadata_list),
                "failed": failed,
                "history": version_info.get("history"),
                "namespaces": sorted(namespaces),
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
    )

    if not args.no_index:
        print("Generating indexes and summaries...", flush=True)
        write_text(DOCS_ROOT / "INDEX.md", generate_index("official"))
        write_text(DOCS_ROOT / "INDEX.local.md", generate_index("local"))
        write_text(DOCS_ROOT / "SCRIPTING.md", scripting_guide("official"))
        write_text(DOCS_ROOT / "SCRIPTING.local.md", scripting_guide("local"))
        (DOCS_ROOT / "reference").mkdir(parents=True, exist_ok=True)
        for kind in ("objects", "events", "evaluator-functions", "commands"):
            write_text(
                DOCS_ROOT / "reference" / f"{kind}.md",
                generate_summary_table(kind, "official"),
            )
            write_text(
                DOCS_ROOT / "reference" / f"{kind}.local.md",
                generate_summary_table(kind, "local"),
            )
        write_text(DOCS_ROOT / "llms.txt", generate_llms("official"))
        write_text(DOCS_ROOT / "llms-local.txt", generate_llms("local"))
        write_text(DOCS_ROOT / "llms-full.txt", generate_llms_full())

    print(
        f"Done: {len(metadata_list)} pages, {len(failed)} failed, "
        f"docs root: {DOCS_ROOT}",
        flush=True,
    )
    return 0 if not failed else 2


def validate_tracked() -> int:
    """Validate links in committed Markdown without requiring the generated manual/."""
    pages = load_pages()
    expected_manual = {
        str(page["path"]).replace("\\", "/")
        for page in pages
        if page.get("path")
    }
    skip_names = {"manual", "_pilot", ".cache"}
    files = []
    for dirpath, dirnames, filenames in os.walk(DOCS_ROOT):
        dirnames[:] = [name for name in dirnames if name not in skip_names]
        for filename in filenames:
            if filename.endswith(".md"):
                files.append(Path(dirpath) / filename)
    files.sort()

    bad_links = 0
    issues: list[str] = []
    for path in files:
        text = path.read_text(encoding="utf-8")
        for match in re.finditer(r"\]\(([^)]+)\)", text):
            target = urllib.parse.unquote(match.group(1).strip())
            if target.startswith("#") or re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I):
                continue
            target = target.split("#", 1)[0]
            if not target:
                continue
            resolved = Path(os.path.normpath(str(path.parent / target)))
            relative = None
            try:
                relative = str(resolved.relative_to(DOCS_ROOT)).replace("\\", "/")
            except ValueError:
                relative = None
            if relative in expected_manual or resolved.exists():
                continue
            bad_links += 1
            if len(issues) < 80:
                issues.append(f"LINK {path.relative_to(DOCS_ROOT)} -> {target}")

    print(
        f"Tracked docs: files={len(files)} bad_links={bad_links}",
        flush=True,
    )
    for issue in issues:
        print("  " + issue)
    return 0 if bad_links == 0 else 2


def validate() -> int:
    pages = load_pages()
    if not pages:
        print("pages.json is missing or empty.", file=sys.stderr)
        return 1
    if not MANUAL_DIR.exists():
        print(
            "manual/ is missing. Run --full first, or use --validate-tracked "
            "to validate committed Markdown only.",
            file=sys.stderr,
        )
        return 1

    print(f"Validating {len(pages)} pages...", flush=True)
    missing = 0
    empty = 0
    bad_links = 0
    odd_fences = 0
    hash_mismatch = 0
    version_ok = True
    history_ok = True
    issues: list[str] = []

    for page in pages:
        path = DOCS_ROOT / page["path"]
        if not path.exists():
            missing += 1
            issues.append(f"MISSING {page['path']}")
            continue
        text = path.read_text(encoding="utf-8")
        if len(text) < 200:
            empty += 1
            issues.append(f"SHORT {page['path']} ({len(text)} bytes)")
        fence_lines = sum(1 for line in text.splitlines() if line.startswith("```"))
        if fence_lines % 2:
            odd_fences += 1
            issues.append(f"ODD FENCES {page['path']} ({fence_lines})")
        for match in re.finditer(r"\]\(([^)]+)\)", text):
            target = match.group(1)
            if target.startswith("#") or re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I):
                continue
            target = target.split("#", 1)[0]
            if not target:
                continue
            resolved = (path.parent / target).resolve()
            if not resolved.exists():
                bad_links += 1
                if len(issues) < 80:
                    issues.append(f"LINK {page['path']} -> {target}")

    version_info = load_version_info()
    if not version_info:
        version_ok = False
        history_ok = False
        issues.append("MISSING VERSION.json")
    else:
        if version_info.get("pages") != len(pages):
            version_ok = False
            issues.append(
                f"VERSION pages {version_info.get('pages')} != {len(pages)}"
            )

        history_rel = version_info.get("history")
        if not history_rel:
            history_ok = False
            issues.append("VERSION.json missing history path")
        else:
            history_data = load_history_file(Path(history_rel).name)
            if not history_data:
                history_ok = False
                issues.append(f"MISSING {history_rel}")
            else:
                hist_pages = history_data.get("pages", {})
                page_ids = {page["id"] for page in pages}
                if set(hist_pages) != page_ids:
                    history_ok = False
                    issues.append("history page set does not match pages.json")
                else:
                    for page in pages:
                        path = DOCS_ROOT / page["path"]
                        if not path.exists():
                            continue
                        actual = sha256_text(path.read_text(encoding="utf-8"))
                        expected = hist_pages[page["id"]].get("markdown_sha256")
                        if actual != expected:
                            hash_mismatch += 1
                            if len(issues) < 80:
                                issues.append(
                                    f"HASH {page['path']} expected {expected} got {actual}"
                                )
                    if hash_mismatch:
                        history_ok = False
                    if version_info.get("manifest_sha256") != pages_digest(hist_pages):
                        version_ok = False
                        issues.append("VERSION manifest_sha256 mismatch")

    print(
        f"  missing={missing} short={empty} bad_links={bad_links} "
        f"odd_fences={odd_fences} hash_mismatch={hash_mismatch} "
        f"version={'ok' if version_ok else 'FAIL'} "
        f"history={'ok' if history_ok else 'FAIL'}",
        flush=True,
    )
    for issue in issues[:40]:
        print("  " + issue)
    if len(issues) > 40:
        print(f"  ... {len(issues) - 40} more")
    return (
        0
        if not (
            missing
            or empty
            or bad_links
            or odd_fences
            or hash_mismatch
            or not version_ok
            or not history_ok
        )
        else 2
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pilot", action="store_true", help="convert 10 representative pages")
    parser.add_argument("--full", action="store_true", help="convert all pages")
    parser.add_argument("--only", action="append", default=[], help="page ID prefix")
    parser.add_argument("--limit", type=int, help="limit number of pages")
    parser.add_argument("--force", action="store_true", help="ignore cache")
    parser.add_argument("--skip-fetch", action="store_true", help="use cache only")
    parser.add_argument("--delay", type=float, default=0.25, help="seconds between requests")
    parser.add_argument("--no-index", action="store_true", help="skip index generation")
    parser.add_argument("--validate", action="store_true", help="validate generated pages")
    parser.add_argument(
        "--validate-tracked",
        action="store_true",
        help="validate links in committed Markdown without manual/",
    )
    args = parser.parse_args()

    if args.validate_tracked:
        tracked = validate_tracked()
        if args.validate:
            generated = validate()
            return generated or tracked
        return tracked
    if args.validate:
        return validate()
    if not args.pilot and not args.full:
        args.pilot = True
    return run(args)


if __name__ == "__main__":
    raise SystemExit(main())
