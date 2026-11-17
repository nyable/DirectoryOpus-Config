///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
/**
 * 对文件进行重命名
 * @param {DOpusGetNewNameData} getNewNameData
 * @returns
 */
function OnGetNewName(getNewNameData) {
  var item = getNewNameData.item;
  var newName = String(item.name_stem);

  // 字幕组常见的 [01]、第05话、标题 05 三种集数写法。
  newName = newName.replace(/\[(\d{1,3})\]/g, function (match, episode) {
    return " - S1E" + parseInt(episode, 10);
  });
  newName = newName.replace(/-?\s(\d{1,3})/g, function (match, episode) {
    return " - S1E" + parseInt(episode, 10);
  });
  newName = newName.replace(/第(\d{1,3})[话話]?/g, function (match, episode) {
    return " - S1E" + parseInt(episode, 10);
  });

  newName = newName.replace(/ - -/g, " - ");
  newName = newName.replace(/\s{2,}/g, " ");
  newName = newName.replace(/\(.+?\)/g, "");
  newName = newName.replace(/\[.+?\]/g, "");

  // JScript 5.8 没有 String.prototype.trim。
  newName = newName.replace(/^\s+|\s+$/g, "");

  var season = String(getNewNameData.custom["M_SEASON"] || "1").replace(/^\s+|\s+$/g, "");
  if (!/^\d{1,2}$/.test(season)) {
    DOpus.output("RenameBangumi: 季度 \"" + season + "\" 无效，已回退为 1");
    season = "1";
  }

  newName = newName.replace(/- S\d+E/g, "- S" + season + "E");
  newName = newName.replace(/\s{2,}/g, " ").replace(/^\s+|\s+$/g, "");

  if (!newName) {
    return item.name;
  }
  return newName + item.ext;
}

/**
 * 自定义对话框中的重命名字段
 * @param {DOpusGetCustomFieldData} getFieldData
 */
function OnGetCustomFields(getFieldData) {
  getFieldData.fields["M_SEASON"] = "1";
  getFieldData.field_labels.set("M_SEASON", "季度");
  getFieldData.field_tips.set("M_SEASON", "输入季度");
}
