---
name: dopus-manual
description: Directory Opus 13 official manual and scripting reference. Use when writing or reviewing DOpus JScript/VBScript, script add-ins, rename scripts, Evaluator expressions, toolbar commands, command modifiers, FAYT, file types, or when looking up Opus objects, events, commands, and metadata. Also use for 目录 Opus / DOpus 脚本、命令、Evaluator、重命名宏相关问题.
metadata:
  version: "2026.11.11"
  source: "https://docs.dopus.com/"
  snapshot: "2026-11-11"
---

# Directory Opus 13 Manual

This skill gives you a local snapshot of the official Directory Opus 13 manual and a reliable lookup workflow. Prefer the local manual over guessing, and cite the official URL in your answer.

All paths below are relative to the repository root (the directory containing `docs/dopus13/VERSION.json`). If your working directory is not the repository root, locate that directory first. Do not resolve these paths relative to the skill directory.

## 1. Check the snapshot first

Read `docs/dopus13/VERSION.json` before answering version-sensitive questions.

- `version` is the local **date snapshot** (for example `2026.11.11`), not an Opus software version.
- `edition` should be `13`.
- `history` points to the per-page hash file for that snapshot.

If `docs/dopus13/manual/` is missing, the full text has not been generated on this machine. In that case:

1. Use `docs/dopus13/INDEX.md` and `docs/dopus13/reference/*.md` for official links and summaries.
2. Or run the scraper to generate the local full text:

```bash
python -m pip install -r tools/dopus_docs_scraper/requirements.txt
python tools/dopus_docs_scraper/scrape.py --full
```

The full text is gitignored for copyright reasons. Do not commit `docs/dopus13/manual/`, `INDEX.local.md`, `SCRIPTING.local.md`, `llms-full.txt`, or `reference/*.local.md`.

## 2. Where to look

| Need | Path | Notes |
|---|---|---|
| Snapshot/version | `docs/dopus13/VERSION.json` | Read this first |
| Change history | `docs/dopus13/CHANGELOG.md` | Snapshot changes, not app releases |
| Navigation | `docs/dopus13/INDEX.local.md` | Local links, official TOC order |
| Chinese scripting guide | `docs/dopus13/SCRIPTING.local.md` | Object model and examples |
| Object list | `docs/dopus13/reference/objects.local.md` | 162 objects |
| Event list | `docs/dopus13/reference/events.local.md` | 49 events |
| Evaluator functions | `docs/dopus13/reference/evaluator-functions.local.md` | 112 functions |
| Internal commands | `docs/dopus13/reference/commands.local.md` | 29 commands |
| Full manual | `docs/dopus13/manual/` | One Markdown page per topic |
| One-file corpus | `docs/dopus13/llms-full.txt` | Best for broad `rg` searches |
| Official links | `docs/dopus13/INDEX.md` | Use when local text is absent |
| Type definitions | `types/_DOpusDefinitions.d.ts` | Optional cross-check; may be incomplete |

`*.local.md` files exist only after a full local scrape. If they are absent, fall back to `INDEX.md`, `reference/*.md`, and the official manual.

## 3. Search workflow

Start with the summary table, then read the full page.

Prefer the agent's `grep` tool. In a shell, use `grep -R -n` (or `rg` if it is installed).

```bash
# Find an object page
grep -R -n -E "^# (DOpus|Lister|Tab)" docs/dopus13/manual/reference/scripting_reference/scripting_objects

# Find an event page
grep -R -n -E "^# (OnClick|OnGetNewName|OnInit)" docs/dopus13/manual/reference/scripting_reference/scripting_events

# Find a command argument
grep -n -E "ADDTOARCHIVE|CREATEFOLDER" docs/dopus13/manual/reference/command_reference/internal_commands/copy.md

# Find an Evaluator function
grep -R -n -E "Delay|Left|Right" docs/dopus13/manual/reference/evaluator

# Find rename macro syntax
grep -n -E "Anchor|Offset|Operation" docs/dopus13/manual/reference/rename_macro_language.md

# Broad search across the whole corpus
grep -n -C 3 "OnGetNewName" docs/dopus13/llms-full.txt
```

Reading order:

1. `reference/*.local.md` to locate the exact page or command.
2. `manual/...` to read the full description, argument table, and examples.
3. `types/_DOpusDefinitions.d.ts` only as a secondary cross-check.
4. Cite the `Source:` line or the official `https://docs.dopus.com/doku.php?id=...` URL.

## 4. Common tasks

### Button script function (OnClick)

```js
function OnClick(clickData) {
    var tab = clickData.func.sourcetab;
    var cmd = clickData.func.command;
    cmd.ClearFiles();

    var selected = new Enumerator(tab.selected);
    for (; !selected.atEnd(); selected.moveNext()) {
        cmd.AddFile(selected.item());
    }

    cmd.RunCommand('Copy MOVE TO "D:\\Backup"');
}
```

- Use `OnClick` for a script function stored in a button, menu, or hotkey.
- `clickData.func` is a `Func` object; `sourcetab` is the source `Tab`.
- In JScript, iterate Opus collections with `new Enumerator(collection)`.
- Verify command arguments on the command page before adding flags.

### Script add-in command (OnInit + AddCommand)

```js
function OnInit(initData) {
    initData.name = "MyScript";
    initData.desc = "Example script add-in";
    initData.default_enable = true;

    var cmd = initData.AddCommand();
    cmd.name = "MyCommand";
    cmd.method = "OnMyCommand";
    cmd.label = "My Command";
    cmd.desc = "Example command";
    cmd.template = "PATH/K";
}

function OnMyCommand(scriptCmdData) {
    var cmd = scriptCmdData.func.command;
    var path = scriptCmdData.func.args.got_arg.path
        ? scriptCmdData.func.args.path
        : "C:\\";
    cmd.RunCommand('Go PATH="' + path + '" NEWTAB=findexisting');
}
```

- `OnInit` is the script add-in entry point.
- `ScriptInitData.AddCommand()` returns a `ScriptCommand`.
- `template` defines command-line arguments; `got_arg` tests whether an argument was supplied.
- The command method receives a `ScriptCommandData` object.

### Rename script (OnGetNewName)

```js
function OnGetNewName(getNewNameData) {
    var item = getNewNameData.item;
    return getNewNameData.newname_stem + "_backup" + getNewNameData.newname_ext;
}
```

- Rename scripts are called once per item.
- Return the new name as a string.
- Return `true` to skip the item without renaming it.
- For simple transformations, prefer the Advanced Rename macro language; use a script when you need conditional logic.

### Evaluator expressions

The Evaluator is a separate expression language, not JScript/VBScript.

- Use it for Evaluator columns, status-bar fields, button labels, and other places that accept expressions.
- It has no `var`, no user-defined functions, and no `DOpus` object.
- See `docs/dopus13/manual/evaluator.md` and `docs/dopus13/reference/evaluator-functions.local.md`.

### Internal commands and modifiers

- Internal commands are the verbs in a button function: `Copy`, `Go`, `Rename`, `SetAttr`, etc.
- Arguments are documented per command in `docs/dopus13/manual/reference/command_reference/internal_commands/`.
- Modifiers start with `@`: `@admin`, `@async`, `@confirm`, `@disableif`, `@filesonly`, etc.
- Read the command page and the modifier reference before combining flags.

### Metadata

- Read metadata through `item.metadata` or `FSUtil.GetMetadata`.
- Write metadata with the `SetAttr META` command, for example:

```text
SetAttr META "comment:New description"
```

- Do not assume assigning to `item.metadata.*` persists. See `docs/dopus13/manual/file_operations/editing_metadata/programmatic_setting_of_metadata.md`.

### Dialogs

- `clickData.func.Dlg()` creates a `Dialog` tied to the source tab.
- Use `Dialog.Show()` for a message or custom dialog.
- For popup menus, use the `Dialog` object's menu properties and methods; verify on the `Dialog` page.

## 5. Pitfalls

- Verify each property and method on its own object page. Do not infer APIs from a similarly named object.
- Check return types and argument types; Opus collections are not JScript arrays.
- Do not mix up script functions, script add-ins, and rename scripts. They have different entry points.
- Do not use Evaluator syntax inside a JScript function, or JScript syntax inside an Evaluator expression.
- Opus 13 only: do not apply Opus 12 examples blindly.
- Use `DOpus.Output()` for debugging; output appears in the Other Logs window.
- The full manual is local-only. Keep quoted excerpts short and link to the official page.

## 6. Updating the snapshot

```bash
python -m pip install -r tools/dopus_docs_scraper/requirements.txt
python tools/dopus_docs_scraper/scrape.py --full --force
python tools/dopus_docs_scraper/scrape.py --validate
```

The scraper creates `VERSION.json`, `CHANGELOG.md`, and `history/<snapshot>.json` automatically. `--only` and `--limit` are partial runs and do not update the full snapshot.

## 7. Answer checklist

Before returning an Opus answer:

- [ ] I checked the snapshot version in `VERSION.json`.
- [ ] I found the exact object, event, command, or function page.
- [ ] The property/method/argument exists in the manual.
- [ ] I used the correct script type and language.
- [ ] I cited the official URL or local source page.
- [ ] I did not paste long copyrighted excerpts.
