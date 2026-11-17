# Directory Opus 文档抓取工具

把 [docs.dopus.com](https://docs.dopus.com/) 的 Directory Opus 13 官方手册抓取为 Markdown，并生成索引和脚本 API 汇总表。

## 安装

```bash
python -m pip install -r requirements.txt
```

依赖：

- `requests`
- `beautifulsoup4`
- `html5lib`（官方页面有大量不规范嵌套，`html5lib` 能正确保留表格）

如果系统 Python 受 PEP 668 管理，请使用虚拟环境：

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

## 用法

```bash
# 先转换 10 个代表页，输出到 docs/dopus13/_pilot/
python scrape.py --pilot

# 全量转换，输出到 docs/dopus13/manual/ 并生成索引
python scrape.py --full

# 只抓某个命名空间，限制页数（局部运行，不更新完整快照）
python scrape.py --full --only reference:scripting_reference --limit 20

# 使用已有缓存重新生成，不访问网络
python scrape.py --full --skip-fetch

# 忽略缓存，重新抓取并生成新快照
python scrape.py --full --force

# 校验页数、内部链接、代码块、版本文件和逐页哈希（需要 manual/）
python scrape.py --validate

# 只校验已提交 Markdown 的本地链接（不需要 manual/，适合全新克隆/CI）
python scrape.py --validate-tracked
```

## 参数

| 参数 | 说明 |
|---|---|
| `--pilot` | 转换 10 个代表页到 `_pilot/`，用于检查格式 |
| `--full` | 转换全部页面 |
| `--only PREFIX` | 只处理指定页面 ID 前缀，可重复 |
| `--limit N` | 最多处理 N 页 |
| `--delay SECONDS` | 请求间隔，默认 0.25 秒 |
| `--force` | 忽略缓存，重新请求 |
| `--skip-fetch` | 只使用缓存，不访问网络 |
| `--no-index` | 跳过索引和汇总表生成 |
| `--validate` | 校验已生成的页面、版本文件和逐页哈希（需要 `manual/`） |
| `--validate-tracked` | 只校验已提交 Markdown 的本地链接，不需要 `manual/` |

> `--only` / `--limit` 是局部转换模式：只写入选中的 Markdown 页面，不更新 `pages.json`、`manifest.json`、`VERSION.json`、`history/` 或索引，避免用不完整的页面集合覆盖完整快照。局部运行仍使用完整页面集合解析内部链接，因此输出与全量运行一致。

## 工作方式

1. **枚举页面**：从 DokuWiki sitemap (`?id=start&do=index`) 递归遍历命名空间和页面，得到约 975 个内容页；同时读取官方 `toc` / `tocbase` / `toccfg` / `tocprog` / `tocref` 获取目录顺序。
2. **抓取正文**：使用 `?do=export_xhtml` 获取干净 HTML，缓存到 `docs/dopus13/.cache/`。
3. **转换 Markdown**：
   - `table.commandtable` → Markdown 表格或键值列表
   - `table.commandtable2` → 按参数分节的表格（保留 `ADDTOARCHIVE` 等锚点）
   - `table.inline` → 小表转项目符号，避免嵌套表格破坏外层表格
   - `div.evalcmd` → 签名代码块 + 参数/说明
   - 标题锚点、代码块、列表、图片、内部链接
4. **生成索引与版本快照**：
   - `INDEX.md` / `INDEX.local.md`
   - `SCRIPTING.md` / `SCRIPTING.local.md`
   - `reference/objects.md`、`events.md`、`evaluator-functions.md`、`commands.md`
   - `llms.txt`、`llms-local.txt`、`llms-full.txt`
   - `pages.json`、`manifest.json`
   - `VERSION.json`、`CHANGELOG.md`
   - `history/index.json`、`history/<snapshot>.json`

## 输出与版权

完整正文输出在 `docs/dopus13/manual/`，该目录默认被 `.gitignore` 忽略。`VERSION.json`、`CHANGELOG.md` 和 `history/` 只包含版本信息、页面 ID、路径和哈希，可以提交。

官方手册版权归 GPSoftware 所有，未经书面许可不得复制或分发。这个工具用于个人离线参考；不要把生成的全文提交到公开仓库。详见 [`docs/dopus13/README.md`](../../docs/dopus13/README.md)。

## 缓存与增量更新

- 原始 HTML 按页面 ID 的 SHA-1 缓存在 `docs/dopus13/.cache/pages/`。
- 默认优先读缓存；要获取官方最新内容，使用 `--force`。
- 页面转换是幂等的，重复运行会覆盖输出文件。
- 完整运行会比较 `source_sha256` 和 `markdown_sha256`：
  - 官方页面内容变化 → `content_changed`
  - 只有本地转换结果变化（例如转换规则调整）→ `render_changed`
  - 页面新增/删除 → `added` / `removed`
- 没有实际变化时不会创建新快照，但会更新 `VERSION.json` 的 `last_checked` 和 `manifest.json` 的 `generated_at`。
- `--validate` 会检查 `pages.json` 中每个页面是否存在、内部链接是否可解析、代码围栏是否成对，以及 `VERSION.json` / `history/` 中的页面集合和 Markdown 哈希是否一致；`manual/` 不存在时会直接提示改用 `--validate-tracked`。
- `--validate-tracked` 只扫描已提交的 Markdown，链接到 `manual/` 的目标按 `pages.json` 的页面路径校验，因此不需要本地全文。
