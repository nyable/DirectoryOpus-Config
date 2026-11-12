# Directory Opus 脚本入口

> 文档快照：2026.11.11 · 页面数：975

> 本文是中文导读，不是官方文档的替代品。完整 API 请查看
> [脚本对象](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects)、
> [脚本事件](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events)、
> [Evaluator 函数](https://docs.dopus.com/doku.php?id=reference:evaluator) 和
> [命令参考](https://docs.dopus.com/doku.php?id=reference:command_reference)。

## 三种脚本形式

Directory Opus 的脚本接口基于 ActiveX，常用 JScript 和 VBScript。脚本有三种使用方式：

1. **重命名脚本（Rename Scripts）**：写在高级重命名对话框中，实现 `OnGetNewName`，完全控制文件重命名。见 [rename_scripts](https://docs.dopus.com/doku.php?id=scripting:rename_scripts)。
2. **脚本函数（Script Functions）**：直接写在按钮、菜单或快捷键里，入口通常是 `OnClick`。见 [script_functions](https://docs.dopus.com/doku.php?id=scripting:script_functions)。
3. **脚本加载项（Script Add-ins）**：安装到 Script Addins 目录，由事件驱动；可实现自定义命令、列、FAYT、配置页等。见 [script_add-ins](https://docs.dopus.com/doku.php?id=scripting:script_add-ins)。

## 全局对象

- **DOpus**：所有脚本都能访问。提供 `DOpus.Output`、`DOpus.Create()`、`DOpus.Dlg()`、`DOpus.FSUtil()`、`DOpus.Listers` 等。见 [dopus](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:dopus)。
- **Script**：脚本加载项的事件处理函数会收到，提供脚本自身的信息。见 [script](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:script)。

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

- [Lister](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:lister)：文件窗口，包含标签页、工具栏、树等。
- [Tab](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:tab)：文件夹标签页，包含 `files`、`selected`、`all`、`dir` 等集合。
- [Item](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:item)：文件或文件夹，提供名称、大小、时间、元数据等。
- [Func](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:func)：命令执行环境，包含 `command`、`sourcetab`、`desttab`、`args`、`qualifiers`。
- [Command](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:command)：内部命令构造器，用 `RunCommand()` 执行命令。
- [Dialog](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:dialog)：脚本对话框和弹出菜单。
- [Vector](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:vector) / [Map](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:map)：轻量容器。
- [Path](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_objects:path)：路径操作。

## 常用代码片段（JScript）

### 遍历当前标签页选中的文件

```js
function OnClick(clickData) {
    var tab = clickData.func.sourcetab;
    var files = new Enumerator(tab.selected);
    for (; !files.atEnd(); files.moveNext()) {
        var item = files.item();
        DOpus.Output(item.name + "  " + item.size);
    }
}
```

### 运行内部命令

```js
function OnClick(clickData) {
    var cmd = clickData.func.command;
    cmd.ClearFiles();
    cmd.AddFile(clickData.func.sourcetab.selected(0));
    cmd.RunCommand('Copy MOVE TO "D:\\Backup"');
}
```

### 增加自定义命令（脚本加载项）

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

### 显示一个简单对话框

```js
function OnClick(clickData) {
    var dlg = clickData.func.Dlg();
    dlg.title = "Hello";
    dlg.message = "Hello from Directory Opus!";
    dlg.buttons = "OK";
    dlg.icon = "info";
    dlg.Show();
}
```

### 读取文件元数据

```js
function OnClick(clickData) {
    var item = clickData.func.sourcetab.selected(0);
    if (!item) return;
    DOpus.Output("Description: " + item.metadata.other.usercomment);
}
```

> 元数据字段因文件类型而异，完整列表见 [Metadata Keywords](https://docs.dopus.com/doku.php?id=reference:metadata_keywords)。
> 写入元数据请使用 `SetAttr META` 命令，例如 `SetAttr META "comment:New description"`，详见
> [Programmatic setting of Metadata](https://docs.dopus.com/doku.php?id=file_operations:editing_metadata:programmatic_setting_of_metadata)。

## 事件

脚本加载项通过实现事件函数来响应 Opus 的行为。常用事件：

- [OnClick](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onclick)：按钮/快捷键脚本函数入口。
- [OnInit](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:oninit)：脚本加载项初始化。
- [OnAddCommands](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onaddcommands)：添加自定义命令。
- [OnAddColumns](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onaddcolumns)：添加自定义列。
- [OnGetNewName](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:ongetnewname)：重命名脚本入口。
- [OnBeforeFolderChange](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onbeforefolderchange) / [OnAfterFolderChange](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onafterfolderchange)：文件夹切换。
- [OnDoubleClick](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:ondoubleclick)：双击文件。
- [OnFilesystemChange](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events:onfilesystemchange)：文件系统变化。

完整列表见 [脚本事件汇总](https://docs.dopus.com/doku.php?id=reference:scripting_reference:scripting_events)。

## Evaluator

Evaluator 是 Opus 的表达式语言，可用于列、状态栏、按钮标签、重命名等。它和 JScript/VBScript 脚本是两套不同的机制：

- 指南：[evaluator](https://docs.dopus.com/doku.php?id=evaluator)
- 函数参考：[Evaluator Functions](https://docs.dopus.com/doku.php?id=reference:evaluator)

## 命令

按钮、菜单和快捷键由内部命令或外部程序组成。常用内部命令：

- [Copy](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:copy)
- [Go](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:go)
- [Select](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:select)
- [Rename](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:rename)
- [Set](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:set)
- [Toolbar](https://docs.dopus.com/doku.php?id=reference:command_reference:internal_commands:toolbar)

命令参数、修饰符和外部控制码见 [命令参考](https://docs.dopus.com/doku.php?id=reference:command_reference)。

## 继续阅读

- [总索引](INDEX.md)
- [对象汇总](reference/objects.md)
- [事件汇总](reference/events.md)
- [Evaluator 函数汇总](reference/evaluator-functions.md)
- [命令汇总](reference/commands.md)
- [重命名宏语言](https://docs.dopus.com/doku.php?id=reference:rename_macro_language)
- [通配符与正则](https://docs.dopus.com/doku.php?id=reference:wildcard_reference)
- [文本过滤器](https://docs.dopus.com/doku.php?id=reference:textual_filters)
- [DOpusRT](https://docs.dopus.com/doku.php?id=reference:dopusrt_reference)
