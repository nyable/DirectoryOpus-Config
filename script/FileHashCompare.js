///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// FileHashCompare
// (c) 2026 nyable

var SCRIPT_NAME = 'FileHashCompare'
var SCRIPT_VERSION = '2.1'
var SCRIPT_URL = 'https://github.com/nyable/DirectoryOpus-Config/blob/main/script/FileHashCompare.js'

var LT_MAIN = 'main'
var LT_TAB1 = 'tab1'
var LT_TAB2 = 'tab2'
var LT_TARGET_PATH = 'target'
var LT_BT_BROWSE = 'bt_browse'
var LT_BT_CLOSE = 'bt_close'
var LT_BT_COMPARE = 'bt_compare'
var LT_BT_CLEAR_COMPARE = 'bt_clear_compare'
var LT_BT_HASH = 'bt_hash'
var LT_BT_CLEAR = 'bt_clear'
var LT_TEXT_COMPARE = 'text_compare_input'
var LT_TEXT_TIPS = 'text_tips'
var LT_TEXT_RESULT = 'text_result'
var LT_TEXT_COLOR = 'text_color'

/**
 * @typedef {Object} HashType
 * @property {string} name
 * @property {string} label
 * @property {number} length
 * @property {boolean} checked
 */

/** @type {HashType[]} */
var HASH_TYPES = [
  { name: 'md5', label: 'MD5', length: 32, checked: true },
  { name: 'sha1', label: 'SHA1', length: 40, checked: true },
  { name: 'sha256', label: 'SHA256', length: 64, checked: true },
  { name: 'sha512', label: 'SHA512', length: 128, checked: false },
  { name: 'blake3', label: 'BLAKE3', length: 64, checked: false },
  { name: 'crc32', label: 'CRC32', length: 8, checked: false }
]

// 布局完全写在脚本里，不依赖 .dcf 或外部 .odxml 资源。
var HASH_DIALOG_XML = [
  '<resources>',
  '  <resource name="main" type="dialog">',
  '    <dialog dragdrop="yes" fontsize="9" height="340" lang="chs" title="文件 Hash 比较" width="480">',
  '      <control halign="right" height="16" name="static_file" title="文件" type="static" valign="center" width="32" x="10" y="8" />',
  '      <control halign="left" height="16" name="target" type="edit" width="360" x="48" y="8" />',
  '      <control height="16" name="bt_browse" title="浏览..." type="button" width="56" x="414" y="8" />',
  '      <control height="252" name="tab" type="tab" width="464" x="8" y="32">',
  '        <tabs>',
  '          <tab dialog="tab1" />',
  '          <tab dialog="tab2" />',
  '        </tabs>',
  '      </control>',
  '      <control halign="left" height="16" name="text_tips" type="static" valign="center" width="380" x="12" y="304" />',
  '      <control close="0" height="18" name="bt_close" title="关闭" type="button" width="58" x="412" y="302" />',
  '    </dialog>',
  '  </resource>',
  '  <resource name="tab1" type="dialog">',
  '    <dialog fontsize="9" height="210" lang="chs" title="比较" width="440">',
  '      <control halign="right" height="16" name="static_hash" title="Hash" type="static" valign="center" width="36" x="8" y="10" />',
  '      <control halign="left" height="18" name="text_compare_input" type="edit" width="376" x="48" y="8" />',
  '      <control halign="right" height="16" name="static_result" title="结果" type="static" valign="top" width="36" x="8" y="36" />',
  '      <control halign="left" height="112" multiline="yes" name="text_result" readonly="yes" type="edit" width="376" x="48" y="34" />',
  '      <control halign="left" height="6" name="text_color" type="static" valign="top" width="376" x="48" y="152" />',
  '      <control height="20" name="bt_compare" title="比较" type="button" width="84" x="130" y="174" />',
  '      <control height="20" name="bt_clear_compare" title="清空结果" type="button" width="84" x="226" y="174" />',
  '    </dialog>',
  '  </resource>',
  '  <resource name="tab2" type="dialog">',
  '    <dialog fontsize="9" height="210" lang="chs" title="计算" width="440">',
  '      <control height="16" name="t_md5" title="MD5" type="check" width="52" x="8" y="10" />',
  '      <control halign="left" height="18" name="md5" readonly="yes" type="edit" width="306" x="64" y="8" />',
  '      <control height="18" name="copy_md5" title="复制" type="button" width="48" x="376" y="8" />',
  '      <control height="16" name="t_sha1" title="SHA1" type="check" width="52" x="8" y="34" />',
  '      <control halign="left" height="18" name="sha1" readonly="yes" type="edit" width="306" x="64" y="32" />',
  '      <control height="18" name="copy_sha1" title="复制" type="button" width="48" x="376" y="32" />',
  '      <control height="16" name="t_sha256" title="SHA256" type="check" width="52" x="8" y="58" />',
  '      <control halign="left" height="18" name="sha256" readonly="yes" type="edit" width="306" x="64" y="56" />',
  '      <control height="18" name="copy_sha256" title="复制" type="button" width="48" x="376" y="56" />',
  '      <control height="16" name="t_sha512" title="SHA512" type="check" width="52" x="8" y="82" />',
  '      <control halign="left" height="18" name="sha512" readonly="yes" type="edit" width="306" x="64" y="80" />',
  '      <control height="18" name="copy_sha512" title="复制" type="button" width="48" x="376" y="80" />',
  '      <control height="16" name="t_blake3" title="BLAKE3" type="check" width="52" x="8" y="106" />',
  '      <control halign="left" height="18" name="blake3" readonly="yes" type="edit" width="306" x="64" y="104" />',
  '      <control height="18" name="copy_blake3" title="复制" type="button" width="48" x="376" y="104" />',
  '      <control height="16" name="t_crc32" title="CRC32" type="check" width="52" x="8" y="130" />',
  '      <control halign="left" height="18" name="crc32" readonly="yes" type="edit" width="306" x="64" y="128" />',
  '      <control height="18" name="copy_crc32" title="复制" type="button" width="48" x="376" y="128" />',
  '      <control height="20" name="bt_hash" title="计算" type="button" width="84" x="130" y="174" />',
  '      <control height="20" name="bt_clear" title="清空" type="button" width="84" x="226" y="174" />',
  '    </dialog>',
  '  </resource>',
  '</resources>'
].join('')

/**
 * @typedef {Object} HashError
 * @property {string} name
 * @property {string} message
 */

/**
 * @typedef {Object} HashComputeResult
 * @property {Object.<string, string>} values
 * @property {HashError[]} errors
 * @property {boolean} success
 */

/**
 * @typedef {Object} ValidationResult
 * @property {boolean} ok
 * @property {string} message
 * @property {string} path
 */

/**
 * 初始化脚本，注册 FileHashCompare 命令
 * @param {DOpusScriptInitData} initData
 */
function OnInit(initData) {
  initData.name = SCRIPT_NAME
  initData.version = SCRIPT_VERSION
  initData.copyright = '(c) 2026 nyable'
  initData.url = SCRIPT_URL
  initData.desc = '计算和比较文件 Hash，支持拖放文件与多种算法'
  initData.default_enable = true
  initData.min_version = '13.0'

  var cmd = initData.addCommand()
  cmd.name = 'FileHashCompare'
  cmd.method = 'OnFileHashCompare'
  cmd.desc = '计算和比较文件 Hash'
  cmd.label = 'FileHashCompare'
  cmd.template = ''
}

var HASH_RESOURCES_LOADED = false
var HASH_STEP = '启动'

/**
 * 命令入口
 * @param {DOpusScriptCommandData} cmdData
 */
function OnFileHashCompare(cmdData) {
  try {
    ShowHashCompareDialog(cmdData)
  } catch (e) {
    ShowMessage(cmdData, 'FileHashCompare 执行失败', '阶段: ' + HASH_STEP + '；' + GetErrorMessage(e))
  }
}

/**
 * 加载代码内嵌的对话框资源。
 * Script.loadResources 只能在事件处理函数中调用，不能放在 OnInit 或全局作用域。
 * 多资源 XML 必须先整体注册，再通过 main 名称打开，不能直接赋给 template。
 */
function EnsureHashResources() {
  if (HASH_RESOURCES_LOADED) {
    return
  }
  Script.loadResources(HASH_DIALOG_XML)
  HASH_RESOURCES_LOADED = true
}

/**
 * 创建并运行 Hash 对话框
 * @param {DOpusScriptCommandData} cmdData
 */
function ShowHashCompareDialog(cmdData) {
  HASH_STEP = '加载对话框资源'
  try {
    EnsureHashResources()
  } catch (eLoadResources) {
    ShowMessage(cmdData, '无法加载 Hash 窗口资源', '阶段: ' + HASH_STEP + '；' + GetErrorMessage(eLoadResources))
    return
  }

  HASH_STEP = '创建对话框对象'
  var dlg = cmdData.func.dlg()

  try {
    dlg.template = LT_MAIN
    dlg.title = '文件 Hash 比较'
    dlg.detach = true
    dlg.want_close = true

    HASH_STEP = '创建窗口'
    dlg.create()
  } catch (eCreate) {
    ShowMessage(cmdData, '无法创建 Hash 窗口', '阶段: ' + HASH_STEP + '；' + GetErrorMessage(eCreate))
    return
  }

  HASH_STEP = '恢复窗口位置'
  try {
    dlg.loadPosition(SCRIPT_NAME, 'pos')
  } catch (eLoad) {
    // 没有保存过位置时忽略
  }

  HASH_STEP = '显示窗口'
  try {
    dlg.show()
  } catch (eShow) {
    CloseDialog(dlg)
    ShowMessage(cmdData, '无法显示 Hash 窗口', '阶段: ' + HASH_STEP + '；' + GetErrorMessage(eShow))
    return
  }

  try {
    InitializeDialog(cmdData, dlg)
  } catch (eInit) {
    CloseDialog(dlg)
    ShowMessage(cmdData, 'Hash 窗口初始化失败', '阶段: ' + HASH_STEP + '；' + GetErrorMessage(eInit))
    return
  }

  HASH_STEP = '消息循环'
  try {
    while (true) {
      var msg = dlg.getMsg()
      if (!msg.result) {
        break
      }

      var event = String(msg.event || '')
      var control = String(msg.control || '')

      if (event == 'click') {
        if (control == LT_BT_CLOSE) {
          dlg.endDlg(0)
          break
        } else if (control == LT_BT_BROWSE) {
          BrowseTargetFile(cmdData, dlg)
        } else if (control == LT_BT_COMPARE) {
          CompareHash(cmdData, dlg)
        } else if (control == LT_BT_HASH) {
          CalculateHashes(cmdData, dlg)
        } else if (control == LT_BT_CLEAR) {
          ClearHashResults(dlg)
          SetStatus(dlg, '已清空计算结果', 'info')
        } else if (control == LT_BT_CLEAR_COMPARE) {
          ClearCompareResult(dlg)
          SetStatus(dlg, '已清空比较结果', 'info')
        } else if (/^copy_/.test(control)) {
          CopyHash(cmdData, dlg, control.substring(5))
        }
      } else if (event == 'drop') {
        AcceptDroppedFiles(cmdData, dlg, msg.object)
      } else if (event == 'editchange') {
        if (control == LT_TARGET_PATH) {
          ClearHashResults(dlg)
          ClearCompareResult(dlg)
          SetStatus(dlg, '文件路径已更改，请重新计算', 'info')
        } else if (control == LT_TEXT_COMPARE) {
          ClearCompareResult(dlg)
        }
      } else if (event == 'close') {
        dlg.endDlg(0)
        break
      }
    }
  } catch (eLoop) {
    // 任何未处理异常都不应该留下一个无法关闭的分离窗口
    CloseDialog(dlg)
    throw eLoop
  } finally {
    try {
      dlg.savePosition(SCRIPT_NAME)
    } catch (eSave) {
      // 保存位置失败不影响关闭
    }
  }
}

/**
 * 窗口显示后初始化内容和默认值
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 */
function InitializeDialog(cmdData, dlg) {
  HASH_STEP = '检查控件'
  ValidateRequiredControls(dlg)

  HASH_STEP = '设置目标文件'
  var selected = cmdData.func.sourceTab.selected
  if (selected && selected.count > 0) {
    for (var i = 0; i < selected.count; i++) {
      var item = selected[i]
      if (item && !item.is_dir) {
        var targetInput = GetControl(dlg, LT_TARGET_PATH, LT_MAIN)
        if (targetInput) {
          targetInput.value = String(item.realpath || item)
        }
        break
      }
    }
  }

  HASH_STEP = '设置算法复选框'
  for (var j = 0; j < HASH_TYPES.length; j++) {
    var check = GetControl(dlg, t(HASH_TYPES[j].name), LT_TAB2)
    if (check) {
      check.value = HASH_TYPES[j].checked
    }
  }

  HASH_STEP = '清空结果'
  ClearHashResults(dlg)
  ClearCompareResult(dlg)

  HASH_STEP = '设置状态'
  var initialPath = GetTargetPath(dlg)
  if (initialPath) {
    SetStatus(dlg, '文件: ' + GetTargetName(initialPath), 'info')
  } else {
    SetStatus(dlg, '请选择文件，或把文件拖入窗口', 'info')
  }
}

/**
 * 检查 dialog XML 中的关键控件是否都创建成功。
 * 出问题时明确报告缺失控件，而不是让后续访问变成 Error 5。
 * @param {DOpusDialog} dlg
 */
function ValidateRequiredControls(dlg) {
  var required = [
    [LT_TARGET_PATH, LT_MAIN],
    [LT_BT_BROWSE, LT_MAIN],
    ['tab', LT_MAIN],
    [LT_TEXT_TIPS, LT_MAIN],
    [LT_BT_CLOSE, LT_MAIN],
    [LT_TEXT_COMPARE, LT_TAB1],
    [LT_TEXT_RESULT, LT_TAB1],
    [LT_TEXT_COLOR, LT_TAB1],
    [LT_BT_COMPARE, LT_TAB1],
    [LT_BT_CLEAR_COMPARE, LT_TAB1],
    [LT_BT_HASH, LT_TAB2],
    [LT_BT_CLEAR, LT_TAB2]
  ]
  for (var i = 0; i < HASH_TYPES.length; i++) {
    required.push([t(HASH_TYPES[i].name), LT_TAB2])
    required.push([HASH_TYPES[i].name, LT_TAB2])
    required.push(['copy_' + HASH_TYPES[i].name, LT_TAB2])
  }

  var missing = []
  for (var j = 0; j < required.length; j++) {
    if (!GetControl(dlg, required[j][0], required[j][1])) {
      missing.push(required[j][1] + '/' + required[j][0])
    }
  }
  if (missing.length > 0) {
    DOpus.output('FileHashCompare 缺少控件: ' + missing.join(', '))
    var detail = missing.length > 8
      ? missing.slice(0, 8).join(', ') + ' 等 ' + missing.length + ' 个'
      : missing.join(', ')
    throw new Error('缺少控件: ' + detail)
  }
}

/**
 * 安全地获取控件；资源或子对话框不存在时返回 null，而不是抛出 Error 5
 * @param {DOpusDialog} dlg
 * @param {string} name
 * @param {string} [dialog]
 * @returns {DOpusControl | null}
 */
function GetControl(dlg, name, dialog) {
  try {
    return dlg.control(name, dialog)
  } catch (e) {
    return null
  }
}

/**
 * 浏览并选择要计算 Hash 的文件
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 */
function BrowseTargetFile(cmdData, dlg) {
  var current = GetTargetPath(dlg)
  var item
  try {
    item = dlg.open('选择要计算 Hash 的文件', current)
  } catch (eOpen) {
    ShowMessage(cmdData, '无法打开文件选择窗口', GetErrorMessage(eOpen))
    return
  }

  if (!item || !item.result) {
    return
  }

  var path = String(item.realpath || item)
  if (!path) {
    return
  }
  ApplySelectedTarget(dlg, path)
}

/**
 * 处理拖入窗口的文件
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {any} dropped
 */
function AcceptDroppedFiles(cmdData, dlg, dropped) {
  var count = 0
  if (dropped) {
    if (typeof dropped.count == 'number') {
      count = dropped.count
    } else if (typeof dropped.length == 'number') {
      count = dropped.length
    }
  }
  var path = ''
  for (var i = 0; i < count; i++) {
    var item = dropped[i]
    if (item && !item.is_dir) {
      path = String(item.realpath || item)
      break
    }
  }

  if (!path) {
    ShowMessage(cmdData, '无法使用拖入的内容', '请拖入一个文件，而不是文件夹。')
    return
  }

  ApplySelectedTarget(dlg, path)
}

/**
 * 应用新的目标文件路径并清理旧结果
 * @param {DOpusDialog} dlg
 * @param {string} path
 */
function ApplySelectedTarget(dlg, path) {
  var target = GetControl(dlg, LT_TARGET_PATH, LT_MAIN)
  if (target) {
    target.value = path
  }
  ClearHashResults(dlg)
  ClearCompareResult(dlg)
  SetStatus(dlg, '文件: ' + GetTargetName(path), 'info')
}

/**
 * 计算勾选的 Hash
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 */
function CalculateHashes(cmdData, dlg) {
  var target = ValidateTargetPath(GetTargetPath(dlg))
  if (!target.ok) {
    SetStatus(dlg, target.message, 'error')
    ShowMessage(cmdData, '无法计算 Hash', target.message)
    return
  }

  var names = GetSelectedAlgorithms(dlg)
  if (names.length == 0) {
    SetStatus(dlg, '请至少选择一种算法', 'info')
    ShowMessage(cmdData, '没有选择算法', '请至少勾选一种 Hash 算法。')
    return
  }

  ClearHashResults(dlg)
  SetWaiting(dlg, true)
  SetStatus(dlg, '计算中...', 'wait')

  var computed = CreateEmptyComputeResult()
  try {
    computed = ComputeHashes(String(target.path), names)
    ApplyHashResults(dlg, names, computed)
  } catch (e) {
    computed.errors.push({ name: '', message: GetErrorMessage(e) })
  } finally {
    SetWaiting(dlg, false)
  }

  if (!computed.success) {
    var failure = FormatComputeErrors(computed.errors)
    SetStatus(dlg, '计算失败', 'error')
    ShowMessage(cmdData, '计算 Hash 失败', failure || '没有取得任何结果。')
    return
  }

  if (computed.errors.length > 0) {
    SetStatus(dlg, '计算完成，部分算法失败', 'info')
    ShowMessage(cmdData, '部分算法计算失败', FormatComputeErrors(computed.errors))
  } else {
    SetStatus(dlg, '计算完成', 'ok')
  }
}

/**
 * 自动识别算法并比较 Hash
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 */
function CompareHash(cmdData, dlg) {
  var target = ValidateTargetPath(GetTargetPath(dlg))
  if (!target.ok) {
    SetResult(dlg, target.message, 'error')
    SetStatus(dlg, target.message, 'error')
    ShowMessage(cmdData, '无法比较 Hash', target.message)
    return
  }

  var compareInput = GetControl(dlg, LT_TEXT_COMPARE, LT_TAB1)
  var raw = compareInput ? String(compareInput.value || '') : ''
  var normalized = NormalizeHash(raw)
  if (!normalized) {
    SetResult(dlg, '请输入要比较的 Hash。', 'info')
    SetStatus(dlg, '请输入 Hash', 'info')
    return
  }
  if (!/^[0-9a-f]+$/.test(normalized)) {
    SetResult(dlg, 'Hash 只能包含十六进制字符（0-9、a-f）。', 'error')
    SetStatus(dlg, 'Hash 格式无效', 'error')
    return
  }

  var names = DetectHashAlgorithms(normalized)
  if (names.length == 0) {
    SetResult(dlg, '无法根据长度识别算法：当前长度 ' + normalized.length + '。\r\n支持 8、32、40、64、128 个字符。', 'error')
    SetStatus(dlg, '无法识别 Hash 算法', 'error')
    return
  }

  SetWaiting(dlg, true)
  SetResult(dlg, '计算中...', 'wait')
  SetStatus(dlg, '计算中...', 'wait')

  var computed = CreateEmptyComputeResult()
  try {
    computed = ComputeHashes(String(target.path), names)
    ApplyHashResults(dlg, names, computed)
  } catch (e) {
    computed.errors.push({ name: '', message: GetErrorMessage(e) })
  } finally {
    SetWaiting(dlg, false)
  }

  var lines = []
  var matches = []
  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    var value = computed.values[name] || ''
    var label = GetHashLabel(name)
    if (value) {
      lines.push(label + ': ' + value)
      if (value.toLowerCase() == normalized) {
        matches.push(label)
      }
    } else {
      var error = FindHashError(computed.errors, name)
      lines.push(label + ': 计算失败' + (error ? '（' + error + '）' : ''))
    }
  }

  if (matches.length > 0) {
    SetResult(dlg, '匹配算法: ' + matches.join(', '), 'ok')
    SetStatus(dlg, '匹配: ' + matches.join(', '), 'ok')
  } else if (computed.success) {
    SetResult(dlg, '没有匹配的算法。\r\n' + lines.join('\r\n'), 'error')
    SetStatus(dlg, 'Hash 不匹配', 'error')
  } else {
    var failure = FormatComputeErrors(computed.errors)
    SetResult(dlg, '计算失败。\r\n' + failure, 'error')
    SetStatus(dlg, '计算失败', 'error')
    ShowMessage(cmdData, '比较 Hash 失败', failure || '没有取得任何结果。')
  }
}

/**
 * 复制一个算法结果
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {string} name
 */
function CopyHash(cmdData, dlg, name) {
  var control = GetControl(dlg, name, LT_TAB2)
  var value = control ? String(control.value || '') : ''
  if (!value) {
    SetStatus(dlg, GetHashLabel(name) + ' 还没有结果', 'info')
    return
  }

  try {
    DOpus.setClip(value)
    SetStatus(dlg, '已复制 ' + GetHashLabel(name), 'ok')
  } catch (e) {
    ShowMessage(cmdData, '无法复制到剪贴板', GetErrorMessage(e))
  }
}

/**
 * 读取勾选的算法
 * @param {DOpusDialog} dlg
 * @returns {string[]}
 */
function GetSelectedAlgorithms(dlg) {
  var names = []
  for (var i = 0; i < HASH_TYPES.length; i++) {
    var type = HASH_TYPES[i]
    var check = GetControl(dlg, t(type.name), LT_TAB2)
    if (check && check.value) {
      names.push(type.name)
    }
  }
  return names
}

/**
 * 根据 Hash 长度识别算法
 * @param {string} value 已经标准化的小写 Hash
 * @returns {string[]}
 */
function DetectHashAlgorithms(value) {
  var names = []
  for (var i = 0; i < HASH_TYPES.length; i++) {
    if (HASH_TYPES[i].length == value.length) {
      names.push(HASH_TYPES[i].name)
    }
  }
  return names
}

/**
 * 标准化 Hash：去空白、去包裹引号、去掉常见算法前缀和 0x、转小写
 * @param {any} value
 * @returns {string}
 */
function NormalizeHash(value) {
  var text = Trim(value)
  if (!text) {
    return ''
  }

  var first = text.charAt(0)
  var last = text.charAt(text.length - 1)
  if ((first == '"' && last == '"') || (first == "'" && last == "'")) {
    text = text.substring(1, text.length - 1)
  }

  text = text.replace(/^(md5|sha1|sha256|sha512|blake3|crc32)\s*[:=]\s*/i, '')
  text = text.replace(/\s+/g, '')
  if (/^0x/i.test(text)) {
    text = text.substring(2)
  }
  return text.toLowerCase()
}

/**
 * 校验目标文件
 * @param {string} path
 * @returns {ValidationResult}
 */
function ValidateTargetPath(path) {
  if (!path) {
    return { ok: false, message: '请选择要计算 Hash 的文件。', path: '' }
  }

  var fs = DOpus.fsUtil()
  var type = 'invalid'
  try {
    type = fs.getType(path, 'a')
  } catch (e) {
    return { ok: false, message: '无法访问文件: ' + GetErrorMessage(e), path: path }
  }

  if (type == 'dir') {
    return { ok: false, message: '目标是一个文件夹，请选择文件。', path: path }
  }
  if (type != 'file') {
    return { ok: false, message: '文件不存在或无法访问: ' + path, path: path }
  }
  return { ok: true, message: '', path: path }
}

/**
 * 读取目标文件路径
 * @param {DOpusDialog} dlg
 * @returns {string}
 */
function GetTargetPath(dlg) {
  var control = GetControl(dlg, LT_TARGET_PATH, LT_MAIN)
  var value = control ? control.value : ''
  var path = Trim(value)
  if (path.length >= 2) {
    var first = path.charAt(0)
    var last = path.charAt(path.length - 1)
    if ((first == '"' && last == '"') || (first == "'" && last == "'")) {
      path = Trim(path.substring(1, path.length - 1))
    }
  }
  return path
}

/**
 * 读取目标文件名用于状态显示
 * @param {string} path
 * @returns {string}
 */
function GetTargetName(path) {
  try {
    var item = DOpus.fsUtil().getItem(path)
    if (item && item.name) {
      return String(item.name)
    }
  } catch (e) {
    // 路径可能已经失效，继续回退到路径本身
  }
  return path
}

/**
 * 计算一组算法；如果组合调用失败，再逐个重试，避免 BLAKE3 等可选算法拖累其它结果
 * @param {string} path
 * @param {string[]} names
 * @returns {HashComputeResult}
 */
function ComputeHashes(path, names) {
  var result = CreateEmptyComputeResult()
  if (!names || names.length == 0) {
    return result
  }

  var fs = DOpus.fsUtil()
  var combined = null
  try {
    combined = fs.hash(path, names.join(','))
  } catch (eCombined) {
    combined = null
  }

  if (combined !== null && combined !== undefined) {
    var complete = true
    for (var i = 0; i < names.length; i++) {
      var value = HashValueAt(combined, i)
      if (value) {
        result.values[names[i]] = value
        result.success = true
      } else {
        complete = false
      }
    }
    if (complete) {
      return result
    }
    result.values = {}
    result.errors = []
    result.success = false
  }

  for (var j = 0; j < names.length; j++) {
    var name = names[j]
    try {
      var single = fs.hash(path, name)
      var singleValue = HashValueAt(single, 0)
      if (singleValue) {
        result.values[name] = singleValue
        result.success = true
      } else {
        result.errors.push({ name: name, message: '没有返回结果' })
      }
    } catch (eSingle) {
      result.errors.push({ name: name, message: GetErrorMessage(eSingle) })
    }
  }
  return result
}

/**
 * 从 hash 返回值中取出一个值
 * @param {any} value
 * @param {number} index
 * @returns {string}
 */
function HashValueAt(value, index) {
  if (typeof value == 'string') {
    return index == 0 ? value : ''
  }
  if (value && typeof value.length == 'number') {
    var item = value[index]
    return item === null || item === undefined ? '' : String(item)
  }
  return ''
}

/**
 * @returns {HashComputeResult}
 */
function CreateEmptyComputeResult() {
  return {
    values: /** @type {Object.<string, string>} */ ({}),
    errors: /** @type {HashError[]} */ ([]),
    success: false
  }
}

/**
 * 将计算结果写入计算页
 * @param {DOpusDialog} dlg
 * @param {string[]} names
 * @param {HashComputeResult} computed
 */
function ApplyHashResults(dlg, names, computed) {
  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    var value = computed.values[name] || ''
    var result = GetControl(dlg, name, LT_TAB2)
    if (result) {
      result.value = value
    }
    var copy = GetControl(dlg, 'copy_' + name, LT_TAB2)
    if (copy) {
      copy.enabled = value.length > 0
    }
  }
}

/**
 * 清空计算页结果
 * @param {DOpusDialog} dlg
 */
function ClearHashResults(dlg) {
  for (var i = 0; i < HASH_TYPES.length; i++) {
    var name = HASH_TYPES[i].name
    var result = GetControl(dlg, name, LT_TAB2)
    if (result) {
      result.value = ''
    }
    var copy = GetControl(dlg, 'copy_' + name, LT_TAB2)
    if (copy) {
      copy.enabled = false
    }
  }
}

/**
 * 清空比较结果
 * @param {DOpusDialog} dlg
 */
function ClearCompareResult(dlg) {
  var result = GetControl(dlg, LT_TEXT_RESULT, LT_TAB1)
  if (result) {
    result.value = ''
  }
  var color = GetControl(dlg, LT_TEXT_COLOR, LT_TAB1)
  if (color) {
    color.bg = '#D0D0D0'
  }
}

/**
 * 设置比较结果和颜色条
 * @param {DOpusDialog} dlg
 * @param {string} message
 * @param {string} kind ok、error、info、wait
 */
function SetResult(dlg, message, kind) {
  var result = GetControl(dlg, LT_TEXT_RESULT, LT_TAB1)
  if (result) {
    result.value = message
  }
  var color = GetControl(dlg, LT_TEXT_COLOR, LT_TAB1)
  if (!color) {
    return
  }
  if (kind == 'ok') {
    color.bg = '#2E9B44'
  } else if (kind == 'error') {
    color.bg = '#D13438'
  } else if (kind == 'wait') {
    color.bg = '#0078D4'
  } else {
    color.bg = '#F0A30A'
  }
}

/**
 * 设置底部状态
 * @param {DOpusDialog} dlg
 * @param {string} message
 * @param {string} kind ok、error、info、wait
 */
function SetStatus(dlg, message, kind) {
  var tips = GetControl(dlg, LT_TEXT_TIPS, LT_MAIN)
  if (tips) {
    tips.label = message
  }
}

/**
 * 计算期间禁用操作
 * @param {DOpusDialog} dlg
 * @param {boolean} waiting
 */
function SetWaiting(dlg, waiting) {
  SetControlEnabled(dlg, LT_BT_COMPARE, LT_TAB1, !waiting)
  SetControlEnabled(dlg, LT_BT_CLEAR_COMPARE, LT_TAB1, !waiting)
  SetControlEnabled(dlg, LT_BT_HASH, LT_TAB2, !waiting)
  SetControlEnabled(dlg, LT_BT_CLEAR, LT_TAB2, !waiting)
  SetControlEnabled(dlg, LT_BT_BROWSE, LT_MAIN, !waiting)
  SetControlEnabled(dlg, LT_TARGET_PATH, LT_MAIN, !waiting)

  for (var i = 0; i < HASH_TYPES.length; i++) {
    var name = HASH_TYPES[i].name
    SetControlEnabled(dlg, t(name), LT_TAB2, !waiting)
    var result = GetControl(dlg, name, LT_TAB2)
    var hasValue = result && String(result.value || '').length > 0
    SetControlEnabled(dlg, 'copy_' + name, LT_TAB2, !waiting && hasValue)
  }

  if (waiting) {
    SetStatus(dlg, '计算中...', 'wait')
  }
}

/**
 * 设置控件可用状态
 * @param {DOpusDialog} dlg
 * @param {string} name
 * @param {string} dialog
 * @param {boolean} enabled
 */
function SetControlEnabled(dlg, name, dialog, enabled) {
  var control = GetControl(dlg, name, dialog)
  if (control) {
    control.enabled = enabled
  }
}

/**
 * 把错误列表整理成一行文本
 * @param {HashError[]} errors
 * @returns {string}
 */
function FormatComputeErrors(errors) {
  var parts = []
  for (var i = 0; i < errors.length; i++) {
    var name = errors[i].name ? GetHashLabel(errors[i].name) + ': ' : ''
    parts.push(name + errors[i].message)
  }
  return parts.join('；')
}

/**
 * 查找某个算法的错误
 * @param {HashError[]} errors
 * @param {string} name
 * @returns {string}
 */
function FindHashError(errors, name) {
  for (var i = 0; i < errors.length; i++) {
    if (errors[i].name == name) {
      return errors[i].message
    }
  }
  return ''
}

/**
 * 获取算法显示名称
 * @param {string} name
 * @returns {string}
 */
function GetHashLabel(name) {
  for (var i = 0; i < HASH_TYPES.length; i++) {
    if (HASH_TYPES[i].name == name) {
      return HASH_TYPES[i].label
    }
  }
  return name.toUpperCase()
}

/**
 * 获取错误信息
 * @param {any} e
 * @returns {string}
 */
function GetErrorMessage(e) {
  var message = ''
  if (e) {
    if (e.message) {
      message = String(e.message)
    } else {
      message = String(e)
    }
  }
  if (!message) {
    message = '未知错误'
  }
  message = message.replace(/\r?\n/g, ' ')
  if (message.length > 240) {
    message = message.substring(0, 237) + '...'
  }
  return message
}

/**
 * 提示消息
 * @param {DOpusScriptCommandData} cmdData
 * @param {string} title
 * @param {string} message
 */
function ShowMessage(cmdData, title, message) {
  try {
    var dlg = cmdData.func.dlg()
    dlg.request(message, '确定', title)
  } catch (e) {
    DOpus.output(title + ': ' + message)
  }
}

/**
 * 安静地关闭一个还没进入消息循环的对话框
 * @param {DOpusDialog} dlg
 */
function CloseDialog(dlg) {
  try {
    dlg.endDlg(0)
  } catch (e) {
    // ignore
  }
}

/**
 * 去掉首尾空白
 * @param {any} value
 * @returns {string}
 */
function Trim(value) {
  return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '')
}

/**
 * 复选框名称
 * @param {string} type
 * @returns {string}
 */
function t(type) {
  return 't_' + type
}
