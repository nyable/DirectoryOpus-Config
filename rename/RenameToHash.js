///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check

var HASH_TYPES = ["md5", "sha1", "sha256", "sha512", "blake3", "crc32"];
var HASH_LABELS = ["MD5", "SHA1", "SHA256", "SHA512", "BLAKE3", "CRC32"];

/**
 * 兼容 DOpus 下拉菜单可能返回的数字、Vector 或字符串标签。
 * @param {*} value
 * @returns {number}
 */
function normalizeHashChoice(value) {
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
    for (var i = 0; i < HASH_LABELS.length; i++) {
        if (HASH_LABELS[i].toLowerCase() === text.toLowerCase()) {
            return i;
        }
    }
    return 0;
}

/**
 * 将文件重命名为其 Hash 值
 * @param {DOpusGetNewNameData} getNewNameData
 * @returns {string}
 */
function OnGetNewName(getNewNameData) {
    var item = getNewNameData.item;

    // 跳过文件夹
    if (item.is_dir) {
        return item.name;
    }

    // 获取用户选择的 Hash 算法（兼容数字索引、Vector 和标签）
    var hashTypeIndex = normalizeHashChoice(getNewNameData.custom["HASH_TYPE"]);
    if (hashTypeIndex < 0 || hashTypeIndex >= HASH_TYPES.length) {
        hashTypeIndex = 0;
    }
    var hashType = HASH_TYPES[hashTypeIndex];

    // 是否保留原扩展名（布尔值）
    var keepExt = !!getNewNameData.custom["KEEP_EXT"];

    // 是否使用大写（布尔值）
    var uppercase = !!getNewNameData.custom["UPPERCASE"];

    try {
        // 计算文件的 Hash 值
        var hashValue = DOpus.fsUtil().hash(String(item.realpath), hashType);

        if (hashValue && typeof hashValue === "object" && typeof hashValue[0] === "string") {
            hashValue = hashValue[0];
        }
        if (typeof hashValue !== "string" || hashValue.length === 0) {
            DOpus.output("计算 Hash 失败: " + item.name);
            return item.name;
        }

        // 转换大小写
        if (uppercase) {
            hashValue = hashValue.toUpperCase();
        } else {
            hashValue = hashValue.toLowerCase();
        }

        // 返回新文件名
        if (keepExt) {
            return hashValue + item.ext;
        } else {
            return hashValue;
        }
    } catch (/** @type {*} */ e) {
        DOpus.output("计算 Hash 时出错: " + String(e && e.message ? e.message : e));
        return item.name;
    }
}

/**
 * 自定义对话框中的重命名字段
 * @param {DOpusGetCustomFieldData} getFieldData
 */
function OnGetCustomFields(getFieldData) {
    // Hash 算法选择 - 使用下拉菜单
    getFieldData.fields["HASH_TYPE"] = DOpus.create().vector(0, "MD5", "SHA1", "SHA256", "SHA512", "BLAKE3", "CRC32");
    getFieldData.field_labels.set("HASH_TYPE", "Hash 算法");
    getFieldData.field_tips.set("HASH_TYPE", "选择要使用的 Hash 算法");

    // 是否保留扩展名 - 使用复选框
    getFieldData.fields["KEEP_EXT"] = true;
    getFieldData.field_labels.set("KEEP_EXT", "保留扩展名");

    // 是否使用大写 - 使用复选框
    getFieldData.fields["UPPERCASE"] = false;
    getFieldData.field_labels.set("UPPERCASE", "大写 Hash 值");
}
