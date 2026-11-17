# Directory Opus 13 官方手册整理

本目录保存 [Directory Opus 13 官方在线手册](https://docs.dopus.com/) 的抓取与整理结果。

- 来源：<https://docs.dopus.com/>
- 产品版本：Directory Opus 13
- 文档快照：`2026.11.11`（页数见 `VERSION.json`）
- 机器可读版本：[`VERSION.json`](VERSION.json)
- 变更记录：[`CHANGELOG.md`](CHANGELOG.md)
- 抓取工具：[`tools/dopus_docs_scraper`](../../tools/dopus_docs_scraper/)
- OpenCode Skill：[`.opencode/skills/dopus-manual/SKILL.md`](../../.opencode/skills/dopus-manual/SKILL.md)

> 版本说明：官方手册没有独立的语义版本号，因此本地使用**日期快照版本**。`VERSION.json` 中的 `scraper_version` 是抓取工具版本，不是 Opus 软件版本。

## 重要：全文只在本地

Directory Opus 手册的版权页明确写明：未经 GPSoftware 书面许可，不得复制、存储到检索系统或分发。

因此本仓库**不提交**官方全文。全文生成在本地 `manual/` 目录，并已加入 `.gitignore`。公开仓库只提交：

- 抓取工具
- 中文导读 `SCRIPTING.md`
- 官方目录索引 `INDEX.md`
- 对象/事件/函数/命令汇总表
- `VERSION.json`、`CHANGELOG.md` 和 `history/` 逐页哈希
- `pages.json`、`manifest.json` 等元数据
- `llms.txt` 轻量索引

请不要在未获得许可的情况下把 `manual/`、`INDEX.local.md`、`SCRIPTING.local.md`、`llms-full.txt` 或 `llms-local.txt` 提交到公开仓库。

## 目录结构

```text
docs/dopus13/
├── README.md                  # 本文件（提交）
├── INDEX.md                   # 总索引，链接到官方在线手册（提交）
├── INDEX.local.md             # 本地全文索引，链接到 manual/（忽略）
├── SCRIPTING.md               # 中文脚本导读，链接到官方手册（提交）
├── SCRIPTING.local.md         # 中文脚本导读，链接到本地全文（忽略）
├── manual/                    # 官方全文 Markdown，按命名空间镜像（忽略）
│   ├── basic_concepts/
│   ├── scripting/
│   └── reference/
│       ├── scripting_reference/scripting_objects/dopus.md
│       ├── scripting_reference/scripting_events/onclick.md
│       ├── command_reference/internal_commands/copy.md
│       └── evaluator/...
├── reference/
│   ├── objects.md             # 脚本对象汇总（提交）
│   ├── events.md              # 脚本事件汇总（提交）
│   ├── evaluator-functions.md # Evaluator 函数汇总（提交）
│   ├── commands.md            # 内部命令汇总（提交）
│   └── *.local.md             # 对应的本地链接版（忽略）
├── VERSION.json               # 快照版本、页数、抓取器版本（提交）
├── CHANGELOG.md               # 快照变更摘要（提交）
├── history/
│   ├── index.json             # 快照索引（提交）
│   └── 2026-11-11.json        # 逐页 source/markdown SHA-256（提交）
├── pages.json                 # 页面元数据：标题、路径、摘要、来源（提交）
├── manifest.json              # 抓取时间、页数、版本、失败列表（提交）
├── llms.txt                   # 给 AI 的轻量索引（提交）
├── llms-local.txt             # 给 AI 的本地链接索引（忽略）
├── llms-full.txt              # 合并全文，供 AI 使用（忽略）
└── .cache/                    # 原始 HTML 缓存（忽略）
```

## 本地生成全文

需要 Python 3.10+ 和以下依赖：

```bash
python -m pip install -r tools/dopus_docs_scraper/requirements.txt
```

生成完整手册（页数见 `VERSION.json`，首次约 10 分钟）：

```bash
python tools/dopus_docs_scraper/scrape.py --full
```

使用已有缓存重新生成 Markdown、索引和版本快照，不访问网络：

```bash
python tools/dopus_docs_scraper/scrape.py --full --skip-fetch
```

抓取官方最新内容并生成新快照：

```bash
python tools/dopus_docs_scraper/scrape.py --full --force
```

只生成 10 个代表页做格式检查：

```bash
python tools/dopus_docs_scraper/scrape.py --pilot
```

校验页数、内部链接、代码块、版本文件和逐页哈希（需要本地已生成 `manual/`）：

```bash
python tools/dopus_docs_scraper/scrape.py --validate
```

只校验已提交的 Markdown 链接，不需要 `manual/`（适合全新克隆或 CI）：

```bash
python tools/dopus_docs_scraper/scrape.py --validate-tracked
```

> `--only` / `--limit` 只用于局部转换，不会更新 `pages.json`、`manifest.json`、`VERSION.json`、`history/` 或索引，避免用不完整的页面集合覆盖完整快照。局部运行仍使用完整页面集合解析内部链接，输出与全量运行一致。

更多参数见 [`tools/dopus_docs_scraper/README.md`](../../tools/dopus_docs_scraper/README.md)。

## 版本与更新

本地使用日期快照版本，当前为 **`2026.11.11`**。

- `VERSION.json`：当前快照的机器可读信息，包括产品版本、快照日期、页数、抓取器版本、历史文件和 manifest 哈希。
- `CHANGELOG.md`：每次快照的变化摘要，按时间倒序排列。
- `history/index.json`：所有快照的索引。
- `history/<snapshot>.json`：逐页保存 `source_sha256`（官方 XHTML）和 `markdown_sha256`（本地 Markdown），用于精确对比。

抓取器在每次完整运行时会自动：

1. 计算每页的官方源哈希和 Markdown 哈希。
2. 与最新快照对比，得到新增、删除、内容修改、仅渲染修改四类变化。
3. 只有内容真正变化时才创建新快照；否则更新 `VERSION.json` 的 `last_checked` 和 `manifest.json` 的 `generated_at`，不创建新快照。
4. 更新 `CHANGELOG.md` 和 `history/index.json`。

`history/` 只包含哈希、路径和页面 ID，不包含官方正文，可以安全提交。

> 注意：`CHANGELOG.md` 记录的是**本地文档快照**的变化，不是 Directory Opus 软件发布说明。官方 wiki 的发布历史页只到 13.2，且该页自己标注为 outdated；更完整的版本发布说明在官方论坛。

## OpenCode Skill

仓库内提供了一个项目级 Skill：

```text
.opencode/skills/dopus-manual/SKILL.md
```

它会在处理 Directory Opus 13 脚本、命令、Evaluator、重命名宏、脚本加载项等问题时，引导代理先查本地手册快照，再引用官方链接。Skill 依赖 `manual/` 全文；如果新克隆仓库还没有生成全文，Skill 会提示先运行抓取器，或改用 `INDEX.md` 的官方链接。

## 内容说明

- 正文保持官方英文原文，不自动翻译；`SCRIPTING.md`、索引和汇总表使用中文说明。
- 图片不下载，Markdown 中保留官方图片链接。
- 每页顶部有来源注释和 `page_header` 锚点；页尾有官方来源链接。
- `manual/` 中的内部链接是相对路径，适合离线浏览。
- `INDEX.md` / `reference/*.md` 中的链接指向官方在线手册，适合在 GitHub 上阅读。
- `pages.json` 中的摘要已截断，避免在公开仓库中保存大段官方正文。

## 其他公开资料

- 官方在线手册：<https://docs.dopus.com/>
- 官方论坛的离线 PDF/CHM（非官方，个人制作）：<https://resource.dopus.com/t/directory-opus-13-offline-manual-unofficial/56060>
- 中文社区手册（MIT，偏使用说明）：<https://github.com/Chaoses-Ib/DirectoryOpus>
- 脚本类型提示：<https://github.com/cy-gh/DOpus_ScriptingHelper>

## 版权

Directory Opus 13 及其手册 Copyright © GPSoftware, Brisbane 2001-2025。所有权利归 GPSoftware 所有。

本目录中的全文仅用于个人离线参考；公开仓库中的索引、摘要和导读不构成对官方手册的再分发。使用前请阅读官方 [Copyrights](https://docs.dopus.com/doku.php?id=copyrights) 页面。
