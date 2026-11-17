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

// 每次 Rename 操作只提示一次文本 token 无法自动替换。
var warnedTextToken = false;

/**
 * 去掉 A#/D#/T# 前缀和 I/N/M 特殊标志，返回纯 token 串。
 * @param {string} pattern
 * @returns {string}
 */
function stripDateFormatPrefix(pattern) {
    var text = String(pattern);
    if (/^[ADT]#/i.test(text)) {
        text = text.substring(2);
    }
    if (text.charAt(0) === "I" || text.charAt(0) === "N") {
        text = text.substring(1);
    }
    // M 既可能是毫秒标志，也可能是月份 token；只有 M 后接小时 token 时才按毫秒标志处理。
    if (/^M[Hh]/.test(text)) {
        text = text.substring(1);
    }
    return text;
}

/**
 * N（Today/Monday）和 M（毫秒）会改变输出形状，不能可靠地自动替换旧日期。
 * @param {string} pattern
 * @returns {boolean}
 */
function formatHasUnsafeFlag(pattern) {
    var text = String(pattern);
    if (/^[ADT]#/i.test(text)) {
        text = text.substring(2);
    }
    var i = 0;
    while (i < text.length) {
        var ch = text.charAt(i);
        if (ch === "I") {
            i++;
            continue;
        }
        if (ch === "N") {
            return true;
        }
        if (ch === "M" && /^M[Hh]/.test(text.substring(i))) {
            return true;
        }
        break;
    }
    return false;
}

/**
 * 把 DOpus 日期格式转换为匹配旧日期的正则。
 * 文本 token（ddd/dddd/MMM/MMMM/t/tt/gg）依赖语言环境，返回 null 表示不能自动替换。
 * @param {string} pattern
 * @returns {string|null}
 */
function patternToRegex(pattern) {
    var text = stripDateFormatPrefix(pattern);
    var tokens = [];
    var i = 0;

    // 长的 token 必须排在短的前面。
    var table = [
        ["yyyy", "\\d{4}"], ["YYYY", "\\d{4}"],
        ["dddd", null], ["MMMM", null], ["MMM", null], ["ddd", null],
        ["yy", "\\d{2}"], ["YY", "\\d{2}"],
        ["MM", "\\d{2}"], ["dd", "\\d{2}"], ["DD", "\\d{1}"],
        ["HH", "\\d{2}"], ["hh", "\\d{2}"], ["mm", "\\d{2}"], ["ss", "\\d{2}"],
        ["ww", "\\d{2}"], ["WW", "\\d{2}"],
        ["gg", null], ["tt", null],
        ["y", "\\d{1,2}"], ["Y", "\\d{1,2}"],
        ["M", "\\d{1,2}"], ["d", "\\d{1,2}"], ["D", "\\d{1}"],
        ["H", "\\d{1,2}"], ["h", "\\d{1,2}"], ["m", "\\d{1,2}"], ["s", "\\d{1,2}"],
        ["w", "\\d{1,2}"], ["W", "\\d{1,2}"],
        ["t", null]
    ];

    while (i < text.length) {
        var matched = false;
        for (var t = 0; t < table.length; t++) {
            var token = table[t][0];
            if (text.substring(i, i + token.length) !== token) {
                continue;
            }
            if (table[t][1] === null) {
                return null;
            }
            tokens.push(table[t][1]);
            i += token.length;
            matched = true;
            break;
        }
        if (!matched) {
            var ch = text.charAt(i);
            tokens.push(ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
            i++;
        }
    }

    return tokens.join("");
}

/**
 * @returns {string[]}
 */
function presetLabels() {
    var labels = [];
    for (var i = 0; i < PRESETS.length; i++) {
        labels.push(PRESETS[i].label);
    }
    return labels;
}

/**
 * @param {*} value
 * @param {string[]} labels
 * @returns {number}
 */
function normalizeChoice(value, labels) {
    if (typeof value === "number") {
        return value;
    }
    if (value && typeof value === "object") {
        if (typeof value[0] === "number") {
            return value[0];
        }
        if (typeof value[0] === "string") {
            value = value[0];
        }
    }
    var text = String(value === null || value === undefined ? "" : value).replace(/^\s+|\s+$/g, "");
    if (/^\d+$/.test(text)) {
        return parseInt(text, 10);
    }
    for (var i = 0; i < labels.length; i++) {
        if (String(labels[i]).toLowerCase() === text.toLowerCase()) {
            return i;
        }
    }
    return 0;
}

/**
 * @param {string} pattern
 * @returns {string}
 */
function normalizeDateFormat(pattern) {
    var text = String(pattern);
    if (/^[ADT]#/i.test(text)) {
        return text;
    }
    return "A#" + text;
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

    var formatIndex = normalizeChoice(rawFormat, presetLabels());
    var posIndex = normalizeChoice(rawPos, ["作为后缀", "作为前缀"]);
    if (formatIndex < 0 || formatIndex >= PRESETS.length) {
        formatIndex = 0;
    }
    posIndex = posIndex === 1 ? 1 : 0;

    var rawSep = getNewNameData.custom["SEPARATOR"];
    var sep = (rawSep === undefined || rawSep === null) ? "" : String(rawSep);
    var autoReplace = !!getNewNameData.custom["AUTO_REPLACE"];

    // 1. 确定格式模式
    var pattern;
    var customIdx = PRESETS.length - 1;

    if (formatIndex === customIdx) {
        // 自定义模式
        var rawCustom = getNewNameData.custom["CUSTOM_FORMAT"];
        pattern = (rawCustom === undefined || rawCustom === null || String(rawCustom) === "")
            ? "yyyyMMdd"
            : String(rawCustom);
    } else {
        // @ts-ignore
        pattern = PRESETS[formatIndex].pattern;
    }

    // 2. 生成日期字符串。允许用户自行写 A#/D#/T# 前缀，避免重复添加。
    var doDate = DOpus.create().date();
    var dateStr = doDate.format(normalizeDateFormat(pattern));

    // 3. 处理文件名
    var stem = String(item.name_stem === undefined || item.name_stem === null ? "" : item.name_stem);
    var ext = item.ext ? String(item.ext) : "";

    // 4. 自动替换旧日期。文本 token 和 N/M 标志无法可靠匹配，直接跳过。
    if (autoReplace) {
        var dateRegex = patternToRegex(pattern);
        if (dateRegex === null || formatHasUnsafeFlag(pattern)) {
            if (!warnedTextToken) {
                warnedTextToken = true;
                DOpus.output("RenameWithDateTime: 日期格式包含文本 token（ddd/dddd/MMM/MMMM/t/tt/gg）或 N/M 标志，已跳过自动替换旧日期");
            }
        } else {
            var escSep = sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            var rePrefix = new RegExp("^" + dateRegex + escSep, "i");
            var reSuffix = new RegExp(escSep + dateRegex + "$", "i");

            if (posIndex === 1) {
                stem = stem.replace(rePrefix, "");
            } else {
                stem = stem.replace(reSuffix, "");
            }
            stem = String(stem).replace(/^\s+|\s+$/g, "");
        }
    }

    // 5. 返回结果。stem 为空时不要留下首尾分隔符。
    if (!stem) {
        return dateStr + ext;
    }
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
