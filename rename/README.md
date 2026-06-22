# 重命名脚本

## 常见番剧(字幕)标准化 - [ReNameBangumi](/rename/ReNameBangumi.js)

重命名脚本，用于将常见字幕组发布格式的文件格式化为`番剧名 - S1E1` 此类适合刮削的名称。

- eg:`[XXX组] K-ON!! [01][Ma10p_1080p][x265_flac_2aac].ass`=>`K-ON!! - S1E1.ass`

## 重命名为文件Hash值 - [RenameToHash](/rename/RenameToHash.js)

重命名脚本，用于将文件重命名为其 Hash 值。

## 为文件增加日期时间前缀或后缀 - [RenameWithDateTime](/rename/RenameWithDateTime.js)

重命名脚本，用于将文件增加日期时间前缀或后缀。支持使用例如`yyyyMMdd`的格式字符串自定义。
勾选`自动替换旧日期`后，会尝试匹配符合格式的前后缀，并替换为新的日期时间。

- eg:`test.txt`=>`test_20260212.txt`
- eg:`test.txt`=>`20260212_test.txt`
- eg:`test_20250101.txt`=>`test_20260212.txt`
