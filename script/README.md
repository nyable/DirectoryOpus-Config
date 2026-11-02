# 脚本

要注意脚本文件的格式必须是**UTF-8 with BOM**,而非`UTF-8`，否则在直接安装或导入时，脚本中中文会出现乱码导致导入解析脚本失败。  
[\_DOpusDefinitions.d.ts](../types/_DOpusDefinitions.d.ts)是类型提示文件，没有实际上的功能，方便写脚本时命令提示，来源于[cy-gh/DOpus_ScriptingHelper](https://github.com/cy-gh/DOpus_ScriptingHelper)。

## 命令脚本

通过**脚本管理**进行添加的脚本。
一般会增加命令或者对事件监听进行一定的操作。

### 自动解压 - [SmartExtract](/script/SmartExtract.js)

增加一个命令 `SmartExtract`，用于智能解压压缩包，自动避免无意义的文件夹嵌套问题。  
类似 `Bandizip` 的智能解压功能，通过预检查压缩包结构和配置项，进行不同的解压策略。


#### 配置选项

脚本包含四个可配置项，可在 **脚本管理** 中设置：

1. **WRAP_SINGLE_FILE** (默认: `true`)
   - 单个文件是否创建文件夹包裹
   - `true`: 单个文件解压到同名文件夹
   - `false`: 单个文件直接解压到当前目录

2. **RENAME_FOLDER_TO_ARCHIVE** (默认: `false`)
   - 单个文件夹是否重命名为压缩包名
   - `true`: 根文件夹直接解压后重命名为压缩包名（因此也会取消嵌套）
   - `false`: 保持原文件夹名

3. **FORCE_UNNEST** (默认: `false`)
   - 强制取消嵌套（单个文件夹时始终直接解压）
   - `true`: 单个根文件夹始终直接解压，配合 RENAME_FOLDER_TO_ARCHIVE 可选择是否重命名
   - `false`: 使用默认智能判断逻辑

4. **IGNORE_METADATA** (默认: `false`)
   - 判断嵌套时忽略根目录下的系统元数据：`__MACOSX/`、`.DS_Store`、`Thumbs.db`、`desktop.ini`、`._*`
   - `true`: 这些元数据不参与“单根/多根”判断，便于识别压缩包真正的内容目录
   - `false`: 按压缩包全部根条目判断（保持原有行为）
   - 注意：该选项只影响嵌套判断。受 DOpus `EXTRACT` 行为限制，元数据仍可能被解压到目标目录。

运行时会在日志开头输出本次使用的配置，例如：

```text
⚙ 设置: 单文件包裹=开 | 根文件夹重命名=关 | 强制取消嵌套=关 | 忽略元数据=关
```


| 压缩包 | 内容 | 配置 | 结果 |
|--------|------|------|------|
| `test.zip` | `test/` (同名文件夹) | 默认 | `test/` (直接解压) |
| `test.zip` | `content/` (不同名文件夹) | 默认 | `test/content/` |
| `test.zip` | `content/` | FORCE_UNNEST=true | `content/` (直接解压) |
| `v1.0.zip` | `app/` | FORCE_UNNEST=true<br>RENAME_FOLDER=true | `v1.0/` (重命名) |
| `data.zip` | `f1.txt`, `f2.txt` | 默认 | `data/f1.txt`, `data/f2.txt` |
| `readme.zip` | `readme.txt` | WRAP_SINGLE_FILE=false | `readme.txt` (直接解压) |
| `foo.zip` | `__MACOSX/`, `foo/` | 默认 | `foo/__MACOSX/`, `foo/foo/` (按多根处理) |
| `foo.zip` | `__MACOSX/`, `foo/` | IGNORE_METADATA=true | `foo/` (同名根文件夹直接解压；`__MACOSX` 仍可能被解压) |
| `junk.zip` | `__MACOSX/`, `.DS_Store` | IGNORE_METADATA=true | 跳过，并提示“仅包含系统元数据” |

补充说明：

- 选中的普通文件夹或非压缩包（不在 `Archives` 文件类型组中）会被跳过，不会执行解压。
- 如果重命名所需的原根文件夹或目标名称已经存在，会自动回退为“解压到子文件夹”，避免重命名已有目录。
- 解压目标始终是压缩包所在目录，双窗格下不会解压到另一个窗格。
- `RENAME_FOLDER_TO_ARCHIVE=true` 会直接解压并重命名根文件夹，因此即使 `FORCE_UNNEST=false` 也会取消嵌套。

#### 测试

无需安装项目依赖，使用 Node.js 运行逻辑回归测试：

```sh
node --test tests/SmartExtract.test.mjs
```

测试使用模拟的 Opus 对象，覆盖枚举结束码、空包/元数据判断、解压失败检测、重命名结果校验及特殊字符转义，不能代替 Windows Directory Opus 实机验收。

#### 额外依赖

无

#### 使用示例

`SmartExtract <path1> [<path2> ...]`

不传参数时，会使用当前选中的文件/文件夹；文件夹或非压缩包会被跳过。

1. **解压单个文件**：
   ```
   SmartExtract "C:\Downloads\test.zip"
   ```
   或在按钮中使用：`SmartExtract {filepath}`

2. **解压多个选中的文件**：
   ```
   SmartExtract "C:\Downloads\file1.zip" "C:\Downloads\file2.zip"
   ```
   或在按钮中使用：`SmartExtract {allfilepath$}`

3. **自定义按钮示例**：
   - 新建按钮，类型选择 `标准功能(DOpus或外部程序)`
   - 命令内容填写：`SmartExtract {allfilepath$}`
   - 选中一个或多个压缩包后点击按钮即可批量解压


### 对比和计算文件 Hash - [FileHashCompare](/script/FileHashCompare.js)

通过脚本管理安装后增加命令 `FileHashCompare`，用于计算文件 Hash 或与已知 Hash 比较。当前版本为 `2.1`，需要 Directory Opus 13 或更高版本。

#### 安装与调用

本脚本是纯命令脚本，不再提供 `.dcf` 按钮文件，也不使用外部对话框资源：

1. 在 **脚本管理** 中添加或启用 `FileHashCompare.js`。
2. 在 **自定义** 中新建按钮或快捷键，类型选择 **标准功能（DOpus 或外部程序）**。
3. 命令填写 `FileHashCompare`。

如果工具栏中还保留旧的 `Hash Compare.dcf` 按钮，请删除该按钮，避免继续运行旧的内嵌脚本。

更新脚本文件后，请在 **脚本管理** 中重新加载该脚本（或重启 Opus），否则可能仍在运行旧版本。若窗口创建失败，提示会包含失败阶段和缺失控件名，便于定位。

也可以先在文件列表中选中一个文件，再执行命令，窗口会自动填入该文件路径。

#### 使用方法

窗口包含“比较”和“计算”两个页签：

- **比较**：输入已知 Hash 后点击“比较”。脚本会根据 Hash 长度自动识别算法：8 位 CRC32、32 位 MD5、40 位 SHA1、64 位 SHA256/BLAKE3、128 位 SHA512。64 位长度会同时计算 SHA256 和 BLAKE3，并报告实际匹配的算法。
- **计算**：勾选需要的算法后点击“计算”，结果显示在对应输入框中，可通过“复制”按钮复制。

文件路径可以直接输入，也可以通过“浏览...”选择，或把文件拖入窗口。Hash 输入会自动清理首尾空白、换行、包裹引号和常见算法前缀，并统一转为小写后比较。窗口会记住上次的位置。

默认勾选的算法由脚本中的 `HASH_TYPES` 数组控制。BLAKE3 是否可用取决于当前 Directory Opus 版本；不可用时会单独提示，不影响其它算法。

#### 额外依赖

无

### 重新打开关闭的标签页 - [RecoverCloseTab](/script/RecoverCloseTab.js)

增加命令 `RecoverTab`，用于重新打开关闭的标签页；增加 `OpenRecoverTabManager` 打开缓存管理器，`ClearRecoverTabCache` 清空缓存。可以通过 **自定义-快捷键** 设置快捷键触发。

当前脚本版本为 `2.0`。缓存仍存放在 `CLOSED_TAB_CACHE_LIST_V2`，现有 V2 条目会原位升级为带稳定 ID 的 V3 条目，不清空现有记录。更早的 `CLOSED_TAB_CACHE_LIST` 不自动迁移或删除，仅显式清空全部缓存时删除。损坏条目保留原始内容，在管理器中标记为无效缓存，供手动删除。

关闭标签页时记录路径及所在侧（左/右）；开启 `ENABLE_LISTER_CACHE` 后，关闭窗口时还会记录左右两侧标签顺序、双窗格布局、双侧选中标签和源窗格。重复路径的标签按 Tab 身份区分，不通过路径猜测位置。

恢复标签页时会在当前 Lister 中按记录的左侧/右侧打开；恢复窗口时会新建 Lister，按记录重建左右标签页、双窗格方向、双侧选中标签和源窗格。脚本显式指定标签位置，不依赖“新标签紧邻活动标签”等全局设置。默认窗口带入的初始标签会在对应侧已有确认恢复的标签后清理；清理只忽略目标 Tab 的关闭事件，不会暂停其他标签的缓存。`OnCloseLister` 触发时不会为窗口内的标签页触发 `OnCloseTab`，因此窗口缓存不会重复记录其中的标签页。

`RecoverTab [index]` 默认恢复 `-1`（最新一条）；`0` 表示最旧一条。

#### 额外依赖

无

#### 缓存管理器

`OpenRecoverTabManager` 会打开缓存管理器，顶部显示当前数量/最大数量，例如 `当前 3/20 条`。有缓存时显示复选框列表（最新在上，左侧标签形如 `[-1]`、`[-2]`）；缓存为空时显示相同标题和数量，并只提供关闭按钮：

- **恢复勾选**：按显示顺序（新到旧），使用稳定 ID 恢复勾选项；已被删除或裁剪的条目跳过。
- **删除勾选**：只删除勾选条目，不受管理器打开期间的缓存变化影响。
- **全部清除**：确认后清除本次显示的全部条目，保留之后新增的记录。`ClearRecoverTabCache` 命令则清空执行时的全部缓存。
- **取消**：关闭管理器。

索引 `[-1]` 表示最新一条，`[-2]` 表示倒数第二条；也支持 `0` 表示最旧一条，正数超出范围时取最后一项。

#### 配置选项

脚本管理中的可配置项：

1. `MAX_CACHE_SIZE`：最大缓存数，默认 `20`，小于 1 时按 1 处理。
2. `NO_FOCUS_RECOVERED_TAB`：恢复单个标签页时不切换到新标签，默认 `true`。恢复整窗始终还原记录中的双侧选中标签及源窗格；此选项不控制新窗口是否置前。
3. `CACHE_PERSIST`：是否持久化缓存，即重启后依然保持缓存，默认 `false`。
4. `ENABLE_LISTER_CACHE`：是否缓存关闭的窗口，默认 `false`。
5. `MIN_SIZE_LISTER_CACHE_START`：缓存窗口所需最少标签页数量，默认 `2`，小于 1 时按 1 处理。

#### 缓存与失败处理

- 缓存按写入时间从旧到新保存，管理器按从新到旧显示，`MAX_CACHE_SIZE` 在读取和写入时都会生效。
- 只有全部恢复并核实成功后才删除缓存。命令未创建任何内容的明确失败保留为可重试记录；不能只根据 `RunCommand` 的返回值判断恢复成功。
- 窗口部分成功时，在原条目中保存进度。再次恢复同一条目会定位原目标窗口，仅补建明确未创建的标签，不重复创建窗口或已确认的标签；布局、选中状态或初始标签清理失败也可重试。
- 管理器以 `[未完成/需检查]` 标记已有恢复进度的记录。执行中断、命令结果无法确认、已恢复的标签被修改/移动/关闭、目标窗口消失或 Opus 重启导致运行期标记丢失时，保留记录并停止自动重复创建。请检查实际窗口及脚本日志；不再需要的记录可在管理器中删除。缓存仍保留完整原始路径，不会因为部分成功而丢弃未完成内容。
- 恢复期间若条目被手动删除、清空或被容量裁剪，后续提交会停止，不会把旧缓存重新写回。脚本有同条目重入保护；这不是跨线程原子锁，仍应避免同时执行多个恢复命令。
- 负索引超出范围时会提示并保留缓存。
- 恢复整窗时还原缓存中的标签相对顺序；恢复单个标签则追加到对应侧末尾，不还原原来的绝对位置。锁定状态、标签名称、排序/过滤、窗口尺寸等完整布局状态不在恢复范围内。V2 记录没有另一侧选中标签信息，升级不能补回这些历史信息。
- 恢复过程中请勿操作目标窗口。脚本不清理期间新出现的未知标签，也不删除路径已被用户改变的初始标签；这种情况下保留未完成状态，而不是强行关闭用户标签。
- 只有右侧路径、没有左侧路径的异常/不完整窗口缓存会保留并提示，不自动猜测窗格结构。含双引号或换行的路径不会拼接执行。
- 新窗口仍可能被激活；脚本不承诺后台打开整个窗口。路径按记录值严格核对，路径规范化、插件行为或异步读取导致无法核实的情况将保守地标为需检查。

#### 测试

无需安装项目依赖，使用 Node.js 运行逻辑回归测试：

```sh
node --test tests/RecoverCloseTab.test.mjs
```

测试使用模拟的 Opus 对象，覆盖缓存升级/快照、管理器列表变化、重复路径、默认多标签、部分恢复重试、命令中断及关闭事件隔离。它不能代替 Windows Directory Opus 实机验收，尤其需要确认：

- 单窗格、左右/上下双窗格，重复路径与左右侧源窗格；
- 默认 Lister 带多个标签（包括锁定标签），以及“新标签紧邻活动标签”开/关；
- `NO_FOCUS_RECOVERED_TAB` 开/关时单标签与整窗的选中状态；
- 不存在的目录、离线网络路径、压缩包和虚拟路径的命令结果及异步读取；
- 管理器打开时关闭标签，部分恢复后重试、关闭目标窗口及重启 Opus 后的保守处理。

### 调用 yt-dlp 下载视频 - [YtDlpInvoke](/script/YtDlpInvoke.js)

调用命令行工具[yt-dlp](https://github.com/yt-dlp/yt-dlp)下载视频，支持直接选用最佳质量、自定义格式和仅音频模式。当前版本为 `2.1`，需要 Directory Opus 13 或更高版本。

#### 使用方法

调用 `YtDlpDownload` 命令打开窗口，输入完整的 `http://` 或 `https://` URL 后选择模式：

- **直接下载**：使用 `bestvideo+bestaudio/best`，下载最佳可用质量。
- **自定义格式**：先执行 `yt-dlp -F` 获取格式列表，再勾选一个或多个格式。格式列表使用原生 ListView，按格式 ID、扩展名、画质和详情分列显示；窗口会记住上次调整的大小和位置，自定义模式会额外显示下载选项对话框。
- **仅音频**：使用 `bestaudio` 并提取音频；配置了 `D_AudioFormat` 时会转换为对应格式。
- **使用 cookies**：手动勾选后会扫描当前目录和 `C_ExtraCookieDir`；开启 `C_AutoCookie` 时会在打开窗口前自动扫描，并在找到 Cookie 文件时默认勾选。

自定义格式查询最多等待 60 秒；获取失败时会在脚本日志中显示 yt-dlp 的错误输出。下载命令使用当前标签页目录作为输出目录，所有路径、URL 和参数都会按 Windows 命令行规则引用。脚本生成并记录的命令行会隐藏代理认证信息。

#### Cookie 文件匹配

支持以下文件名：

- 通用文件名：`cookies.txt`
- 域名文件名：`<domain>_cookies.txt`，例如 `youtube.com_cookies.txt`、`www.youtube.com_cookies.txt`

匹配优先级为：完整域名匹配 → 父域名匹配 → 通用 `cookies.txt`。例如 `www.youtube.com` 会优先匹配 `www.youtube.com_cookies.txt`，其次匹配 `youtube.com_cookies.txt`。只匹配域名边界，不会把 `notyoutube.com` 误判为 `youtube.com`。

#### 配置选项

脚本包含多个可配置项，可在 **脚本管理** 中设置，按前缀分类：

**A_ (App / 程序设置)**
- `A_YtDlpPath`: `yt-dlp` 可执行文件路径 (默认: `yt-dlp`)

**C_ (Cookie / Cookie 设置)**
- `C_ExtraCookieDir`: 额外的 Cookie 搜索目录 (默认: `/mydocuments`)
- `C_AutoCookie`: 是否自动扫描并启用 Cookie (默认: `false`)

**D_ (Download / 下载设置)**
- `D_WriteSubs`: 下载字幕 (默认: `false`，直接下载/自定义格式)
- `D_WriteAutoSubs`: 下载自动生成的字幕 (默认: `false`，直接下载/自定义格式)
- `D_WriteThumbnail`: 下载缩略图/封面 (默认: `false`，直接下载/自定义格式)
- `D_EmbedThumbnail`: 嵌入缩略图到文件 (默认: `false`，直接下载/自定义格式)
- `D_EmbedMetadata`: 嵌入元数据 (默认: `false`，直接下载/自定义格式)
- `D_MergeFormat`: 视频合并格式 (如 `mp4`, `mkv`)，留空使用默认 (直接下载/自定义格式)
- `D_AudioFormat`: 音频下载格式 (如 `mp3`, `m4a`)，留空使用默认 (仅音频)
- `D_CreateSubfolder`: 将文件保存到以标题命名的子目录中 (默认: `false`)

**N_ (Network / 网络设置)**
- `N_Proxy`: 网络代理地址 (如 `http://127.0.0.1:7890`)，留空不使用

#### 额外依赖

1. 需要[yt-dlp](https://github.com/yt-dlp/yt-dlp)

