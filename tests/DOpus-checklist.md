# Directory Opus 实机验收清单

以下项目无法在 Linux 上验证，必须在 Windows + Directory Opus 13 中执行。每项都记录了预期结果和失败时的回退方案。

## SmartExtract 冲突

1. 准备 `test.zip`，在目标目录创建同名 `test` 文件夹。
2. 运行 `SmartExtract test.zip`。
3. 预期出现“覆盖并继续 / 解压到新文件夹 / 取消”三按钮。
4. 选择“解压到新文件夹”，确认生成 `test (2)`，且压缩包内容进入该目录，没有多一层 `test (2)/test/` 以外的意外嵌套。
5. 选择“覆盖并继续”，确认已有文件被替换，未要求额外确认。
6. 若 `COPY EXTRACT` 不响应 `WHENEXISTS`，记录实际行为；顶层冲突仍应被预检查拦截，嵌套冲突需要后续改进。

## FFmpeg

1. 选择 `libx265` + CRF 23，输出一个 `.mp4`，确认 ffmpeg 日志没有 `x264opts ... has not been used`，且文件可播放。
2. 切到 ABR 标签，设置输出路径 `D:\out.mp4`，确认实际写入的是 ABR 标签的路径，而不是 CRF 标签的路径。
3. 输出路径填成输入文件本身，确认被阻止。
4. 输出路径已存在，确认弹出覆盖确认；取消后不启动 ffmpeg。
5. 字幕路径包含空格、中文，确认 `subtitles` 滤镜正常；包含单引号时应提示重命名，不应启动错误的 ffmpeg 命令。
6. 输出路径包含 `%TEMP%` 字样，确认没有被环境变量展开。

## RenameBangumi

1. `[XXX组] K-ON!! [01][Ma10p_1080p][x265_flac_2aac].ass` → `K-ON!! - S1E1.ass`。
2. `进击的巨人 第05话.mkv` + 季度 2 → `进击的巨人 - S2E5.mkv`。
3. 季度填 `bad` → 回退 1，日志出现一次警告。

## RenameWithDateTime

1. `test_20250101.txt` + `yyyyMMdd` + 后缀 + `_` → `test_20260212.txt`。
2. `20250101_test.txt` + 前缀 → `20260212_test.txt`。
3. 自定义格式 `ddd yyyy-MM-dd` 勾选自动替换 → 旧日期保留，日志提示文本 token 无法自动替换。
4. 自定义格式 `A#yyyyMMdd_HHmmss` → 不应出现 `A#A#`。

## RenameToHash

1. 下拉选择 BLAKE3，确认实际调用 `FSUtil.Hash(..., "blake3")`。
2. 分别用索引、Vector 默认值和标签三种方式触发，确认结果一致。
3. 若当前 Opus 版本不支持 BLAKE3，确认有清晰错误而不是把文件名改成空值。

## RecoverCloseTab

1. 恢复一个窗口，观察脚本清理默认标签时是否把被清理标签写入关闭缓存。
2. 在 `OnCloseTab` 延迟触发的情况下（例如慢速磁盘/大量标签），确认 10 秒内仍能抑制。
3. 超过 10 秒后手动关闭同名标签，确认正常写入缓存。

## YtDlp

1. 在本地目录运行格式查询，确认 `%TEMP%` 下出现 `ytdlp` 临时目录，并在 Opus 生命周期结束后被清理。
2. 在 FTP、压缩包、集合标签页运行，确认提示“不是本地文件系统”。
3. URL 含 `%20` 或 `%APPDATA%`，确认没有被 `cmd /c` 展开。

## DOpus API 组合

1. `CreateFolder NAME="完整路径"`：确认无对话框直接创建。
2. `COPY EXTRACT` 到预先创建的目标目录：确认内容直接进入该目录。
3. `Dialog.Control('ABR_OUTPUT', 'tab2')`：确认读取的是 ABR 标签页控件。
4. `FSUtil.PathType`：本地/UNC 返回 `filesys`，FTP/压缩包不是。
5. `GO TABCLOSE=<tab>,force`：确认指定标签被关闭，且事件可被标记抑制。
