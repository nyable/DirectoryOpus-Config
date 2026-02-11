///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check

/**
 * 预设格式定义
 * label: UI 显示名称, pattern: DOpus 格式字符串 (不含 A# 前缀)
 */
var PRESETS = [
    { label: "年月日", pattern: "yyyyMMdd" },
    { label: "年月日时分秒", pattern: "yyyyMMddHHmmss" },
    { label: "年月日_时分秒", pattern: "yyyyMMdd_HHmmss" },
    { label: "年", pattern: "yyyy" },
    { label: "年月", pattern: "yyyyMM" },
    { label: "年月日时", pattern: "yyyyMMddHH" },
    { label: "年月日时分", pattern: "yyyyMMddHHmm" },
    { label: "自定义格式", pattern: "" }
];

/**
 * 从 DOpus 格式模式生成匹配旧日期的正则表达式
 * 将 yyyy/yy/MM/dd/HH/mm/ss 替换为 \d{N}，其余字符转义
 * @param {string} pattern - DOpus 格式模式 (不含 A# 前缀)
 * @returns {string} 正则表达式字符串
 */
function patternToRegex(pattern) {
    // 按令牌拆分：优先匹配日期时间令牌，其余字符逐个处理
    var tokens = [];
    var i = 0;
    while (i < pattern.length) {
        // 贪心匹配已知令牌 (长的优先)
        if (pattern.substring(i, i + 4) === "yyyy") { tokens.push("\\d{4}"); i += 4; }
        else if (pattern.substring(i, i + 2) === "yy") { tokens.push("\\d{2}"); i += 2; }
        else if (pattern.substring(i, i + 2) === "MM") { tokens.push("\\d{2}"); i += 2; }
        else if (pattern.substring(i, i + 2) === "dd") { tokens.push("\\d{2}"); i += 2; }
        else if (pattern.substring(i, i + 2) === "HH") { tokens.push("\\d{2}"); i += 2; }
        else if (pattern.substring(i, i + 2) === "mm") { tokens.push("\\d{2}"); i += 2; }
        else if (pattern.substring(i, i + 2) === "ss") { tokens.push("\\d{2}"); i += 2; }
        else {
            // 转义正则特殊字符
            var ch = pattern.charAt(i);
            tokens.push(ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
            i++;
        }
    }

    // 合并相邻的 \d{N} 令牌: \d{4}\d{2}\d{2} → \d{8}
    /**
     * @type {string[]}
     */
    var merged = [];
    for (var j = 0; j < tokens.length; j++) {
        var m = tokens[j].match(/^\\d\{(\d+)\}$/);
        if (m) {
            var count = parseInt(m[1], 10);
            // 检查上一个是否也是 \d{N}
            if (merged.length > 0) {
                var prevMatch = merged[merged.length - 1].match(/^\\d\{(\d+)\}$/);
                if (prevMatch) {
                    merged[merged.length - 1] = "\\d{" + (parseInt(prevMatch[1], 10) + count) + "}";
                    continue;
                }
            }
            merged.push("\\d{" + count + "}");
        } else {
            merged.push(tokens[j]);
        }
    }

    return merged.join("");
}

/**
 * 增强版日期重命名脚本
 * 支持预设格式和自定义 DOpus 日期格式
 * @param {DOpusGetNewNameData} getNewNameData
 * @returns {string}
 */
function OnGetNewName(getNewNameData) {
    var item = getNewNameData.item;

    var rawFormat = getNewNameData.custom["DATE_FORMAT"];
    var rawPos = getNewNameData.custom["POSITION"];

    var formatIndex = (typeof rawFormat === "number") ? rawFormat : (typeof rawFormat === "object" ? rawFormat[0] : 0);
    var posIndex = (typeof rawPos === "number") ? rawPos : (typeof rawPos === "object" ? rawPos[0] : 0);
    var sep = String(getNewNameData.custom["SEPARATOR"]) || "_";
    var autoReplace = getNewNameData.custom["AUTO_REPLACE"];

    // 1. 确定格式模式
    var pattern;
    var customIdx = PRESETS.length - 1;

    if (formatIndex === customIdx) {
        // 自定义模式
        pattern = String(getNewNameData.custom["CUSTOM_FORMAT"]) || "yyyyMMdd";
    } else {
        // @ts-ignore
        pattern = PRESETS[formatIndex].pattern;
    }

    // 2. 生成日期字符串
    var doDate = DOpus.create().date();
    var dateStr = doDate.format("A#" + pattern);

    // 3. 处理文件名
    var stem = item.name_stem;
    var ext = item.ext;

    // 4. 自动替换旧日期
    if (autoReplace) {
        var escSep = sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        var dateRegex = patternToRegex(pattern);

        var rePrefix = new RegExp("^" + dateRegex + escSep, "i");
        var reSuffix = new RegExp(escSep + dateRegex + "$", "i");

        if (posIndex === 1) {
            stem = stem.replace(rePrefix, "");
        } else {
            stem = stem.replace(reSuffix, "");
        }
    }

    // 5. 返回结果
    return (posIndex === 0) ? (stem + sep + dateStr + ext) : (dateStr + sep + stem + ext);
}

/**
 * 自定义对话框中的重命名字段
 * @param {DOpusGetCustomFieldData} getFieldData
 */
function OnGetCustomFields(getFieldData) {
    // 构建预设格式列表（第一个元素 0 = 默认选中索引）
    var formats = DOpus.create().vector();
    formats.push_back(0);
    for (var i = 0; i < PRESETS.length; i++) {
        formats.push_back(PRESETS[i].label);
    }

    getFieldData.fields["DATE_FORMAT"] = formats
    getFieldData.field_labels.set("DATE_FORMAT", "日期格式");

    getFieldData.fields["CUSTOM_FORMAT"] = "yyyyMMdd_HHmmss";
    getFieldData.field_labels.set("CUSTOM_FORMAT", "自定义格式");
    getFieldData.field_tips.set("CUSTOM_FORMAT", "选择「✏ 自定义格式」时生效");

    getFieldData.fields["POSITION"] = DOpus.create().vector(0, "作为后缀", "作为前缀");
    getFieldData.field_labels.set("POSITION", "添加位置");

    getFieldData.fields["SEPARATOR"] = "_";
    getFieldData.field_labels.set("SEPARATOR", "连接符号");

    getFieldData.fields["AUTO_REPLACE"] = true;
    getFieldData.field_labels.set("AUTO_REPLACE", "自动替换旧日期");
}