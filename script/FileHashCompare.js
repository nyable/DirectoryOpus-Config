///<reference path="../types/_DOpusDefinitions.d.ts" />
//@ts-check
// FileHashCompare
// (c) 2026 nyable

var SCRIPT_NAME = 'FileHashCompare'
var SCRIPT_VERSION = '4.2'
var SCRIPT_URL = 'https://github.com/nyable/DirectoryOpus-Config/blob/main/script/FileHashCompare.js'

var LT_MAIN = 'main'
var LT_CALC = 'calc'
var LT_MATCH = 'match'
var LT_BATCH = 'batch'

var LT_FILE_LIST = 'file_list'
var LT_FILE_SUMMARY = 'file_summary'
var LT_BT_ADD = 'bt_add'
var LT_BT_REMOVE = 'bt_remove'
var LT_BT_CLEAR_FILES = 'bt_clear_files'
var LT_BT_SELECT_ALL = 'bt_select_all'
var LT_BT_INVERT = 'bt_invert'
var LT_BT_MOVE_UP = 'bt_move_up'
var LT_BT_MOVE_DOWN = 'bt_move_down'
var LT_MAIN_TABS = 'main_tabs'
var LT_TEXT_TIPS = 'text_tips'
var LT_BT_CLOSE = 'bt_close'

var LT_BT_CALC_SELECTED = 'bt_calc_selected'
var LT_BT_CALC_ALL = 'bt_calc_all'
var LT_BT_COPY_SELECTED = 'bt_copy_selected'
var LT_BT_COPY_ALL = 'bt_copy_all'
var LT_BT_COPY_RESULT = 'bt_copy_result'
var LT_BT_COPY_COLUMNS = 'bt_copy_columns'
var LT_CALC_LIST = 'calc_list'
var LT_CALC_STATUS = 'calc_status'

var LT_MATCH_INPUT = 'match_input'
var LT_BT_MATCH = 'bt_match'
var LT_BT_MATCH_CLEAR = 'bt_match_clear'
var LT_MATCH_STATUS = 'match_status'
var LT_MATCH_COLOR = 'match_color'
var LT_MATCH_LIST = 'match_list'
var LT_MATCH_HINT = 'match_hint'

var LT_BATCH_INPUT = 'batch_input'
var LT_BT_BATCH_VERIFY = 'bt_batch_verify'
var LT_BT_BATCH_CLEAR = 'bt_batch_clear'
var LT_BATCH_STATUS = 'batch_status'
var LT_BATCH_COLOR = 'batch_color'
var LT_BATCH_LIST = 'batch_list'
var LT_BATCH_HINT = 'batch_hint'

// 状态条和结果行的颜色；行同时设置背景与文字色，避免受明暗主题影响。
var COLOR_OK = '#2E9B44'
var COLOR_ERROR = '#D13438'
var COLOR_WARN = '#F0A30A'
var COLOR_INFO = '#0078D4'
var COLOR_IDLE = '#8A8A8A'

var ROW_MATCH_BG = '#E2F0D9'
var ROW_MATCH_FG = '#1E5E20'
var ROW_MISMATCH_BG = '#FDE7E9'
var ROW_MISMATCH_FG = '#A4262C'
var ROW_FAIL_BG = '#F8D7DA'
var ROW_FAIL_FG = '#7A1F1F'
var ROW_FORMAT_BG = '#FFF4CE'
var ROW_FORMAT_FG = '#6B4E00'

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
  '    <dialog dragdrop="yes" fontsize="9" height="410" lang="chs" title="文件 Hash 工具" width="600">',
  '      <control halign="left" height="11" name="file_header" title="文件" type="static" width="72" x="5" y="4" />',
  '      <control halign="right" height="11" name="file_summary" title="0 个文件" type="static" width="155" x="440" y="4" />',
  '      <control checkboxes="auto" fullrow="yes" height="96" name="file_list" type="listview" viewmode="details" width="590" x="5" y="17">',
  '        <columns>',
  '          <item text="序号" />',
  '          <item text="文件名" />',
  '          <item text="文件夹" />',
  '          <item text="大小" />',
  '          <item text="状态" />',
  '        </columns>',
  '      </control>',
  '      <control height="13" name="bt_add" title="添加文件..." type="button" width="64" x="5" y="117" />',
  '      <control height="13" name="bt_remove" title="移除" type="button" width="44" x="74" y="117" />',
  '      <control height="13" name="bt_clear_files" title="清空" type="button" width="44" x="123" y="117" />',
  '      <control height="13" name="bt_select_all" title="全选" type="button" width="44" x="172" y="117" />',
  '      <control height="13" name="bt_invert" title="反选" type="button" width="44" x="221" y="117" />',
  '      <control height="13" name="bt_move_up" title="上移" type="button" width="44" x="270" y="117" />',
  '      <control height="13" name="bt_move_down" title="下移" type="button" width="44" x="319" y="117" />',
  '      <control height="258" name="main_tabs" type="tab" width="590" x="5" y="133">',
  '        <tabs>',
  '          <tab dialog="calc" />',
  '          <tab dialog="match" />',
  '          <tab dialog="batch" />',
  '        </tabs>',
  '      </control>',
  '      <control halign="left" height="10" name="text_tips" type="static" width="520" x="5" y="394" />',
  '      <control close="0" height="13" name="bt_close" title="关闭" type="button" width="45" x="550" y="392" />',
  '    </dialog>',
  '  </resource>',
  '  <resource name="calc" type="dialog">',
  '    <dialog fontsize="9" height="246" lang="chs" title="Hash 计算" width="566">',
  '      <control height="10" name="t_md5" title="MD5" type="check" width="50" x="5" y="4" />',
  '      <control height="10" name="t_sha1" title="SHA1" type="check" width="55" x="58" y="4" />',
  '      <control height="10" name="t_sha256" title="SHA256" type="check" width="65" x="116" y="4" />',
  '      <control height="10" name="t_sha512" title="SHA512" type="check" width="65" x="184" y="4" />',
  '      <control height="10" name="t_blake3" title="BLAKE3" type="check" width="65" x="252" y="4" />',
  '      <control height="10" name="t_crc32" title="CRC32" type="check" width="60" x="320" y="4" />',
  '      <control height="13" name="bt_calc_selected" title="计算选中" type="button" width="70" x="5" y="17" />',
  '      <control height="13" name="bt_calc_all" title="全部计算" type="button" width="70" x="80" y="17" />',
  '      <control height="13" name="bt_copy_result" title="复制结果" type="button" width="70" x="160" y="17" />',
  '      <control height="13" name="bt_copy_columns" title="复制列..." type="button" width="70" x="235" y="17" />',
  '      <control height="13" name="bt_copy_selected" title="复制选中行" type="button" width="70" x="416" y="17" />',
  '      <control height="13" name="bt_copy_all" title="复制全部" type="button" width="70" x="491" y="17" />',
  '      <control fullrow="yes" height="198" multiple="yes" name="calc_list" type="listview" viewmode="details" width="556" x="5" y="34">',
  '        <columns>',
  '          <item text="文件名" />',
  '        </columns>',
  '      </control>',
  '      <control halign="left" height="10" name="calc_status" type="static" width="556" x="5" y="235" />',
  '    </dialog>',
  '  </resource>',
  '  <resource name="match" type="dialog">',
  '    <dialog fontsize="9" height="246" lang="chs" title="匹配 Hash" width="566">',
  '      <control halign="right" height="10" name="static_match_hash" title="Hash" type="static" width="28" x="5" y="7" />',
  '      <control halign="left" height="12" name="match_input" type="edit" width="430" x="35" y="5" />',
  '      <control height="13" name="bt_match" title="匹配" type="button" width="44" x="469" y="4" />',
  '      <control height="13" name="bt_match_clear" title="清空" type="button" width="43" x="518" y="4" />',
  '      <control height="10" name="match_color" type="static" width="6" x="5" y="21" />',
  '      <control halign="left" height="10" name="match_status" type="static" width="546" x="15" y="21" />',
  '      <control fullrow="yes" height="190" name="match_list" type="listview" viewmode="details" width="556" x="5" y="34">',
  '        <columns>',
  '          <item text="文件名" />',
  '          <item text="文件夹" />',
  '          <item text="结果" />',
  '          <item text="Hash" />',
  '        </columns>',
  '      </control>',
  '      <control halign="left" height="10" name="match_hint" type="static" width="556" x="5" y="228" />',
  '    </dialog>',
  '  </resource>',
  '  <resource name="batch" type="dialog">',
  '    <dialog fontsize="9" height="246" lang="chs" title="批量校验" width="566">',
  '      <control halign="left" height="10" name="batch_hint" title="每行一个 Hash，按上方勾选文件的列表顺序对应；空行和 # 注释会被忽略。" type="static" width="556" x="5" y="4" />',
  '      <control halign="left" height="42" multiline="yes" name="batch_input" type="edit" valign="top" width="556" x="5" y="16" />',
  '      <control height="13" name="bt_batch_verify" title="开始校验" type="button" width="70" x="5" y="62" />',
  '      <control height="13" name="bt_batch_clear" title="清空" type="button" width="45" x="80" y="62" />',
  '      <control height="10" name="batch_color" type="static" width="6" x="130" y="64" />',
  '      <control halign="left" height="10" name="batch_status" type="static" width="416" x="140" y="64" />',
  '      <control fullrow="yes" height="148" name="batch_list" type="listview" viewmode="details" width="556" x="5" y="78">',
  '        <columns>',
  '          <item text="序号" />',
  '          <item text="文件" />',
  '          <item text="状态" />',
  '          <item text="算法" />',
  '          <item text="期望 Hash" />',
  '          <item text="实际 Hash" />',
  '        </columns>',
  '      </control>',
  '      <control halign="left" height="10" name="batch_footer" title="双击单元格复制完整值；只校验上方勾选文件，按列表顺序编号。" type="static" width="556" x="5" y="229" />',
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
 * @typedef {Object} HashFile
 * @property {string} path
 * @property {string} name
 * @property {string} folder
 * @property {string} size
 * @property {string} status
 * @property {string} calcStatus
 * @property {boolean} checked
 * @property {Object.<string, string>} hashes
 * @property {HashError[]} errors
 */

/**
 * @typedef {Object} MatchResult
 * @property {number} fileIndex
 * @property {HashFile} file
 * @property {string} status
 * @property {string} algorithm
 * @property {string} hash
 * @property {string} message
 */

/**
 * @typedef {Object} BatchResult
 * @property {number} index
 * @property {number} fileIndex
 * @property {HashFile|null} file
 * @property {string} label
 * @property {string} expected
 * @property {string} algorithm
 * @property {string} status
 * @property {string} actual
 * @property {string} actualFull
 * @property {string} message
 */

/**
 * @typedef {Object} HashState
 * @property {HashFile[]} files
 * @property {string[]} algorithms
 * @property {string[]} copyColumns
 * @property {MatchResult[]} matches
 * @property {BatchResult[]} batchResults
 */

/**
 * @typedef {Object} AddFilesResult
 * @property {number} added
 * @property {number} folders
 * @property {number} invalid
 * @property {number} duplicates
 * @property {number[]} indexes
 */

var HASH_RESOURCES_LOADED = false
var HASH_STEP = '启动'

/**
 * 初始化脚本，注册 FileHashCompare 命令
 * @param {DOpusScriptInitData} initData
 */
function OnInit(initData) {
  initData.name = SCRIPT_NAME
  initData.version = SCRIPT_VERSION
  initData.copyright = '(c) 2026 nyable'
  initData.url = SCRIPT_URL
  initData.desc = '批量计算、匹配和校验文件 Hash，支持拖放文件与多种算法'
  initData.default_enable = true
  initData.min_version = '13.0'

  var cmd = initData.addCommand()
  cmd.name = 'FileHashCompare'
  cmd.method = 'OnFileHashCompare'
  cmd.desc = '打开文件 Hash 工具'
  cmd.label = 'FileHashCompare'
  cmd.icon = 'hash'
}

/**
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
 * 资源只加载一次
 */
function EnsureHashResources() {
  if (HASH_RESOURCES_LOADED) {
    return
  }
  try {
    Script.loadResources(HASH_DIALOG_XML)
    HASH_RESOURCES_LOADED = true
  } catch (e) {
    throw new Error('加载对话框资源失败: ' + GetErrorMessage(e))
  }
}

/**
 * @param {DOpusScriptCommandData} cmdData
 */
function ShowHashCompareDialog(cmdData) {
  EnsureHashResources()

  HASH_STEP = '创建窗口'
  var dlg
  try {
    dlg = cmdData.func.dlg()
    dlg.template = LT_MAIN
    dlg.title = '文件 Hash 工具'
    dlg.detach = true
    dlg.want_close = true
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

  var state = CreateHashState()
  try {
    InitializeDialog(cmdData, dlg, state)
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
        } else if (control == LT_BT_ADD) {
          BrowseForFiles(cmdData, dlg, state)
        } else if (control == LT_BT_REMOVE) {
          RemoveCheckedFiles(dlg, state)
        } else if (control == LT_BT_CLEAR_FILES) {
          ClearFiles(dlg, state)
        } else if (control == LT_BT_SELECT_ALL) {
          SelectAllFiles(dlg, state)
        } else if (control == LT_BT_INVERT) {
          InvertFileSelection(dlg, state)
        } else if (control == LT_BT_MOVE_UP) {
          MoveCheckedFile(dlg, state, -1)
        } else if (control == LT_BT_MOVE_DOWN) {
          MoveCheckedFile(dlg, state, 1)
        } else if (control == LT_BT_CALC_SELECTED) {
          CalculateFiles(dlg, state, false)
        } else if (control == LT_BT_CALC_ALL) {
          CalculateFiles(dlg, state, true)
        } else if (control == LT_BT_COPY_SELECTED) {
          CopyCalcResults(dlg, state, false)
        } else if (control == LT_BT_COPY_ALL) {
          CopyCalcResults(dlg, state, true)
        } else if (control == LT_BT_COPY_RESULT) {
          CopyCalcValues(dlg, state)
        } else if (control == LT_BT_COPY_COLUMNS) {
          CopyCalcColumns(cmdData, dlg, state)
        } else if (control == LT_BT_MATCH) {
          RunMatch(dlg, state)
        } else if (control == LT_BT_MATCH_CLEAR) {
          ClearMatch(dlg, state)
        } else if (control == LT_BT_BATCH_VERIFY) {
          RunBatchVerify(dlg, state)
        } else if (control == LT_BT_BATCH_CLEAR) {
          ClearBatch(dlg, state)
        } else if (IsAlgorithmControl(control)) {
          HandleAlgorithmChange(dlg, state)
        }
      } else if (event == 'checked' && control == LT_FILE_LIST) {
        HandleFileChecked(dlg, state)
      } else if (event == 'selchange' && control == LT_CALC_LIST) {
        UpdateActionStates(dlg, state)
      } else if (event == 'dblclk' && control == LT_CALC_LIST) {
        CopyCalcCell(dlg, state, msg)
      } else if (event == 'dblclk' && control == LT_MATCH_LIST) {
        CopyMatchCell(dlg, state, msg)
      } else if (event == 'dblclk' && control == LT_BATCH_LIST) {
        CopyBatchCell(dlg, state, msg)
      } else if (event == 'editchange' && control == LT_MATCH_INPUT) {
        var hadMatches = state.matches.length > 0
        InvalidateMatchResults(dlg, state, hadMatches)
        if (hadMatches) {
          SetMatchStatus(dlg, 'Hash 输入已变化，请重新匹配。', 'warn')
        }
        UpdateActionStates(dlg, state)
      } else if (event == 'editchange' && control == LT_BATCH_INPUT) {
        var hadBatchResults = state.batchResults.length > 0
        InvalidateBatchResults(dlg, state, hadBatchResults)
        if (hadBatchResults) {
          SetBatchIdleStatus(dlg, state)
        }
        UpdateActionStates(dlg, state)
      } else if (event == 'drop') {
        AcceptDroppedFiles(dlg, state, msg.object)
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
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function InitializeDialog(cmdData, dlg, state) {
  HASH_STEP = '检查控件'
  ValidateRequiredControls(dlg)

  HASH_STEP = '配置文件列表'
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  if (list) {
    var columns = /** @type {any} */ (list.columns)
    if (columns) {
      try {
        columns.getColumnAt(0).width = 36
        columns.getColumnAt(1).width = 170
        columns.getColumnAt(2).width = 250
        columns.getColumnAt(2).resize = true
        columns.getColumnAt(3).width = 70
        columns.getColumnAt(4).width = 64
      } catch (eColumns) {
        // 列宽设置失败时保留 XML 默认宽度
      }
    }
  }

  HASH_STEP = '配置文件列表'
  var calcList = GetControl(dlg, LT_CALC_LIST, LT_CALC)
  if (calcList) {
    var calcColumns = /** @type {any} */ (calcList.columns)
    if (calcColumns) {
      try {
        calcColumns.getColumnAt(0).width = 160
      } catch (eCalcColumns) {
        // 忽略
      }
    }
  }

  HASH_STEP = '配置匹配列表'
  var matchList = GetControl(dlg, LT_MATCH_LIST, LT_MATCH)
  if (matchList) {
    var matchColumns = /** @type {any} */ (matchList.columns)
    if (matchColumns) {
      try {
        matchColumns.getColumnAt(0).width = 150
        matchColumns.getColumnAt(1).width = 180
        matchColumns.getColumnAt(2).width = 70
        matchColumns.getColumnAt(3).width = 240
      } catch (eMatchColumns) {
        // 忽略
      }
    }
  }

  HASH_STEP = '配置校验列表'
  var batchList = GetControl(dlg, LT_BATCH_LIST, LT_BATCH)
  if (batchList) {
    var batchColumns = /** @type {any} */ (batchList.columns)
    if (batchColumns) {
      try {
        batchColumns.getColumnAt(0).width = 40
        batchColumns.getColumnAt(1).width = 150
        batchColumns.getColumnAt(2).width = 64
        batchColumns.getColumnAt(3).width = 64
        batchColumns.getColumnAt(4).width = 119
        batchColumns.getColumnAt(5).width = 119
      } catch (eBatchColumns) {
        // 忽略
      }
    }
  }

  HASH_STEP = '设置算法复选框'
  for (var i = 0; i < HASH_TYPES.length; i++) {
    var check = GetControl(dlg, t(HASH_TYPES[i].name), LT_CALC)
    if (check) {
      check.value = HASH_TYPES[i].checked
    }
  }

  HASH_STEP = '设置提示文字'
  SetCalcStatus(dlg, '勾选算法后计算；复制结果按上方勾选文件。')
  SetMatchStatus(dlg, '输入一个 Hash，匹配文件列表中的文件。', 'info')
  SetBatchStatus(dlg, '在上方勾选文件后粘贴对应顺序的 Hash。', 'info')
  SetMatchHint(dlg, '双击单元格复制完整值。')

  HASH_STEP = '读取算法'
  state.algorithms = GetSelectedAlgorithms(dlg, false)
  state.copyColumns = state.algorithms.slice(0)

  HASH_STEP = '加入文件'
  var selected = cmdData.func.sourceTab.selected
  var added = /** @type {AddFilesResult} */ ({ added: 0, folders: 0, invalid: 0, duplicates: 0, indexes: [] })
  if (selected && selected.count > 0) {
    added = AddFilesToState(state, selected)
  }

  HASH_STEP = '刷新文件列表'
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  RefreshMatchList(dlg, state)
  RefreshBatchList(dlg, state)
  SetBatchIdleStatus(dlg, state)

  if (added.added > 0) {
    SetStatus(dlg, '已加入 ' + added.added + ' 个文件' + BuildAddSkipText(added), 'ok')
  } else if (state.files.length > 0) {
    SetStatus(dlg, '已加入 ' + state.files.length + ' 个文件', 'ok')
  } else {
    SetStatus(dlg, '请添加文件，或先把文件拖入窗口。', 'info')
  }
  UpdateActionStates(dlg, state)
}

/**
 * @param {AddFilesResult} added
 * @returns {string}
 */
function BuildAddSkipText(added) {
  var parts = []
  if (added.folders > 0) {
    parts.push('跳过 ' + added.folders + ' 个文件夹')
  }
  if (added.duplicates > 0) {
    parts.push('跳过 ' + added.duplicates + ' 个重复文件')
  }
  if (added.invalid > 0) {
    parts.push('跳过 ' + added.invalid + ' 个无效项')
  }
  return parts.length > 0 ? '（' + parts.join('，') + '）' : ''
}

/**
 * @param {DOpusDialog} dlg
 */
function ValidateRequiredControls(dlg) {
  var required = [
    [LT_FILE_LIST, LT_MAIN],
    [LT_FILE_SUMMARY, LT_MAIN],
    [LT_BT_ADD, LT_MAIN],
    [LT_BT_REMOVE, LT_MAIN],
    [LT_BT_CLEAR_FILES, LT_MAIN],
    [LT_BT_SELECT_ALL, LT_MAIN],
    [LT_BT_INVERT, LT_MAIN],
    [LT_BT_MOVE_UP, LT_MAIN],
    [LT_BT_MOVE_DOWN, LT_MAIN],
    [LT_MAIN_TABS, LT_MAIN],
    [LT_TEXT_TIPS, LT_MAIN],
    [LT_BT_CLOSE, LT_MAIN],
    [LT_CALC_LIST, LT_CALC],
    [LT_CALC_STATUS, LT_CALC],
    [LT_BT_CALC_SELECTED, LT_CALC],
    [LT_BT_CALC_ALL, LT_CALC],
    [LT_BT_COPY_SELECTED, LT_CALC],
    [LT_BT_COPY_ALL, LT_CALC],
    [LT_BT_COPY_RESULT, LT_CALC],
    [LT_BT_COPY_COLUMNS, LT_CALC],
    [LT_MATCH_INPUT, LT_MATCH],
    [LT_BT_MATCH, LT_MATCH],
    [LT_BT_MATCH_CLEAR, LT_MATCH],
    [LT_MATCH_STATUS, LT_MATCH],
    [LT_MATCH_COLOR, LT_MATCH],
    [LT_MATCH_LIST, LT_MATCH],
    [LT_MATCH_HINT, LT_MATCH],
    [LT_BATCH_INPUT, LT_BATCH],
    [LT_BT_BATCH_VERIFY, LT_BATCH],
    [LT_BT_BATCH_CLEAR, LT_BATCH],
    [LT_BATCH_STATUS, LT_BATCH],
    [LT_BATCH_COLOR, LT_BATCH],
    [LT_BATCH_LIST, LT_BATCH],
    [LT_BATCH_HINT, LT_BATCH]
  ]
  for (var i = 0; i < HASH_TYPES.length; i++) {
    required.push([t(HASH_TYPES[i].name), LT_CALC])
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
 * @param {DOpusDialog} dlg
 * @param {string} name
 * @param {string} dialog
 * @returns {DOpusControl|null}
 */
function GetControl(dlg, name, dialog) {
  try {
    return dlg.control(name, dialog)
  } catch (e) {
    return null
  }
}

/**
 * @returns {HashState}
 */
function CreateHashState() {
  return {
    files: [],
    algorithms: [],
    copyColumns: [],
    matches: [],
    batchResults: []
  }
}

/**
 * 把一组 Item 加入状态；文件夹和无效路径会被跳过
 * @param {HashState} state
 * @param {any} items
 * @returns {AddFilesResult}
 */
function AddFilesToState(state, items) {
  var result = /** @type {AddFilesResult} */ ({ added: 0, folders: 0, invalid: 0, duplicates: 0, indexes: [] })
  var list = ToItemArray(items)
  for (var i = 0; i < list.length; i++) {
    var item = list[i]
    if (!item) {
      result.invalid++
      continue
    }
    var path = String(item.realpath || item.path || '')
    if (!path) {
      result.invalid++
      continue
    }
    var type = GetPathType(path)
    if (type == 'dir') {
      result.folders++
      continue
    }
    if (type != 'file') {
      result.invalid++
      continue
    }
    if (FindFileIndexByPath(state, path) >= 0) {
      result.duplicates++
      continue
    }
    state.files.push(CreateFileEntry(path, item))
    result.indexes.push(state.files.length - 1)
    result.added++
  }
  return result
}

/**
 * @param {any} items
 * @returns {any[]}
 */
function ToItemArray(items) {
  var result = []
  if (!items || typeof items == 'string') {
    return result
  }
  if (typeof items.is_dir != 'undefined' || typeof items.realpath != 'undefined') {
    result.push(items)
    return result
  }
  if (typeof items.length == 'number') {
    for (var i = 0; i < items.length; i++) {
      result.push(items[i])
    }
    return result
  }
  if (typeof items.count == 'number') {
    for (var j = 0; j < items.count; j++) {
      result.push(items[j])
    }
    return result
  }
  result.push(items)
  return result
}

/**
 * @param {string} path
 * @param {any} item
 * @returns {HashFile}
 */
function CreateFileEntry(path, item) {
  var name = String(item.name || '')
  var folder = ''
  var size = ''
  try {
    var p = DOpus.fsUtil().newPath(path)
    if (!name) {
      name = String(p.filepart || '')
    }
    folder = String(p.pathpart || '')
  } catch (ePath) {
    // 忽略路径解析失败
  }
  try {
    if (item.size && item.size.fmt) {
      size = String(item.size.fmt)
    }
  } catch (eSize) {
    // 忽略大小格式化失败
  }
  return {
    path: path,
    name: name,
    folder: folder,
    size: size,
    status: '未计算',
    calcStatus: '未计算',
    checked: true,
    hashes: {},
    errors: []
  }
}

/**
 * @param {string} path
 * @returns {string}
 */
function GetPathType(path) {
  try {
    // 'a' 让压缩包按文件返回；不加时 Opus 会把 ZIP/RAR/7z 当成文件夹。
    return String(DOpus.fsUtil().getType(path, 'a') || '')
  } catch (e) {
    return ''
  }
}

/**
 * @param {HashState} state
 * @param {string} path
 * @returns {number}
 */
function FindFileIndexByPath(state, path) {
  var lower = String(path || '').toLowerCase()
  for (var i = 0; i < state.files.length; i++) {
    if (state.files[i].path.toLowerCase() == lower) {
      return i
    }
  }
  return -1
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RefreshFileList(dlg, state) {
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  if (!list) {
    return
  }

  list.removeItem(-1)
  for (var i = 0; i < state.files.length; i++) {
    var file = state.files[i]
    var row = DOpus.create().vector(String(i + 1), file.name, file.folder, file.size, file.status)
    var pos = /** @type {any} */ (list).addItem(row)
    var item = list.getItemAt(pos)
    if (item) {
      var listItem = /** @type {any} */ (item)
      listItem.data = i
      listItem.checked = file.checked ? 1 : 0
      try {
        listItem.icon = file.path
      } catch (eIcon) {
        // 图标读取失败不影响结果
      }
    }
  }

  RefreshFileSummary(dlg, state)
  UpdateActionStates(dlg, state)
}

/**
 * 把列表里的复选框状态写回 state
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function CaptureCheckboxStates(dlg, state) {
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  if (!list) {
    return
  }
  for (var i = 0; i < list.count; i++) {
    var item = list.getItemAt(i)
    if (!item) {
      continue
    }
    var data = /** @type {any} */ (item).data
    if (typeof data == 'number' && data >= 0 && data < state.files.length) {
      state.files[data].checked = IsItemChecked(item)
    }
  }
}

/**
 * @param {DOpusDialogListItem} item
 * @returns {boolean}
 */
function IsItemChecked(item) {
  var checked = /** @type {any} */ (item).checked
  return checked == 1 || checked == 4
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @returns {number[]}
 */
function GetCheckedFileIndexes(dlg, state) {
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  var result = []
  if (!list) {
    for (var i = 0; i < state.files.length; i++) {
      if (state.files[i].checked) {
        result.push(i)
      }
    }
    return result
  }
  for (var j = 0; j < list.count; j++) {
    var item = list.getItemAt(j)
    if (!item || !IsItemChecked(item)) {
      continue
    }
    var data = /** @type {any} */ (item).data
    if (typeof data == 'number' && data >= 0 && data < state.files.length) {
      result.push(data)
    }
  }
  result.sort(function (a, b) { return a - b })
  return result
}

/**
 * 勾选事件只负责把整张列表的状态同步回 state，避免依赖事件里的行号
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function HandleFileChecked(dlg, state) {
  CaptureCheckboxStates(dlg, state)
  RefreshAfterCheckChange(dlg, state, true)
}

/**
 * 勾选变化后的公共刷新
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {boolean} clearBatch
 */
function RefreshAfterCheckChange(dlg, state, clearBatch) {
  var hadResults = state.batchResults.length > 0
  if (clearBatch) {
    InvalidateBatchResults(dlg, state, true)
  }
  if (hadResults) {
    SetBatchStatus(dlg, '文件勾选已变化，请重新校验。', 'warn')
  } else {
    SetBatchIdleStatus(dlg, state)
  }
  RefreshFileSummary(dlg, state)
  UpdateActionStates(dlg, state)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function SelectAllFiles(dlg, state) {
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  if (!list) {
    return
  }
  for (var i = 0; i < state.files.length; i++) {
    state.files[i].checked = true
  }
  for (var j = 0; j < list.count; j++) {
    var item = list.getItemAt(j)
    if (item) {
      /** @type {any} */ (item).checked = 1
    }
  }
  RefreshAfterCheckChange(dlg, state, true)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function InvertFileSelection(dlg, state) {
  var list = GetControl(dlg, LT_FILE_LIST, LT_MAIN)
  if (!list) {
    return
  }
  for (var i = 0; i < state.files.length; i++) {
    state.files[i].checked = !state.files[i].checked
  }
  for (var j = 0; j < list.count; j++) {
    var item = list.getItemAt(j)
    if (item) {
      /** @type {any} */ (item).checked = IsItemChecked(item) ? 0 : 1
    }
  }
  RefreshAfterCheckChange(dlg, state, true)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RefreshFileSummary(dlg, state) {
  var summary = GetControl(dlg, LT_FILE_SUMMARY, LT_MAIN)
  if (!summary) {
    return
  }
  var checked = GetCheckedFileIndexes(dlg, state).length
  var text = state.files.length + ' 个文件'
  if (state.files.length > 0) {
    text += ' · 已勾选 ' + checked
  }
  summary.label = text
}

/**
 * @param {DOpusControl} list
 * @param {number[]} indexes
 */
function SelectListIndexes(list, indexes) {
  if (!list) {
    return
  }
  try {
    list.deselectItem(-1)
  } catch (eDeselect) {
    // 忽略
  }
  var map = {}
  for (var i = 0; i < indexes.length; i++) {
    map[indexes[i]] = true
  }
  for (var j = 0; j < list.count; j++) {
    var item = list.getItemAt(j)
    if (!item) {
      continue
    }
    var data = /** @type {any} */ (item).data
    if (typeof data == 'number' && map[data]) {
      try {
        /** @type {any} */ (item).selected = true
      } catch (eSelect) {
        try {
          list.selectItem(j)
        } catch (eSelect2) {
          // 忽略
        }
      }
    }
  }
}

/**
 * @param {DOpusControl} list
 * @returns {number[]}
 */
function GetSelectedIndexesFromList(list) {
  var result = []
  if (!list) {
    return result
  }
  for (var i = 0; i < list.count; i++) {
    var item = list.getItemAt(i)
    if (!item) {
      continue
    }
    var selected = false
    try {
      selected = !!item.selected
    } catch (eSelected) {
      selected = false
    }
    if (!selected) {
      continue
    }
    var data = /** @type {any} */ (item).data
    if (typeof data == 'number' && data >= 0) {
      result.push(data)
    }
  }
  result.sort(function (a, b) { return a - b })
  return result
}

/**
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function BrowseForFiles(cmdData, dlg, state) {
  var defaultPath = String(cmdData.func.sourceTab.path || '')
  var items = null
  try {
    items = dlg.multi('选择要计算 Hash 的文件', defaultPath)
  } catch (eOpen) {
    SetStatus(dlg, '无法打开文件选择窗口: ' + GetErrorMessage(eOpen), 'error')
    return
  }
  if (!items || !items.result) {
    return
  }
  AddFilesAndRefresh(dlg, state, items)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {any} dropped
 */
function AcceptDroppedFiles(dlg, state, dropped) {
  if (!dropped) {
    return
  }
  AddFilesAndRefresh(dlg, state, dropped)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {any} items
 */
function AddFilesAndRefresh(dlg, state, items) {
  CaptureCheckboxStates(dlg, state)
  var added = AddFilesToState(state, items)
  if (added.added == 0) {
    SetStatus(dlg, '没有加入新文件' + BuildAddSkipText(added), 'info')
    return
  }

  InvalidateMatchResults(dlg, state, true)
  InvalidateBatchResults(dlg, state, true)
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  SetBatchIdleStatus(dlg, state)
  SetStatus(dlg, '已加入 ' + added.added + ' 个文件' + BuildAddSkipText(added), 'ok')
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RemoveCheckedFiles(dlg, state) {
  CaptureCheckboxStates(dlg, state)
  var checked = GetCheckedFileIndexes(dlg, state)
  if (checked.length == 0) {
    SetStatus(dlg, '请先在文件列表中勾选要移除的文件。', 'info')
    return
  }
  var firstName = state.files[checked[0]].name
  for (var i = checked.length - 1; i >= 0; i--) {
    state.files.splice(checked[i], 1)
  }

  InvalidateMatchResults(dlg, state, true)
  InvalidateBatchResults(dlg, state, true)
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  SetBatchIdleStatus(dlg, state)
  SetStatus(dlg, '已移除 ' + checked.length + ' 个文件' + (checked.length == 1 ? '：' + firstName : ''), 'ok')
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function ClearFiles(dlg, state) {
  if (state.files.length == 0) {
    return
  }
  state.files = []
  state.matches = []
  state.batchResults = []
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  RefreshMatchList(dlg, state)
  RefreshBatchList(dlg, state)
  SetBatchIdleStatus(dlg, state)
  SetStatus(dlg, '文件列表已清空', 'ok')
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {number} direction -1 上移，1 下移
 */
function MoveCheckedFile(dlg, state, direction) {
  CaptureCheckboxStates(dlg, state)
  var checked = GetCheckedFileIndexes(dlg, state)
  if (checked.length != 1) {
    SetStatus(dlg, '请只勾选一个文件再调整顺序。', 'info')
    return
  }
  var index = checked[0]
  var target = index + direction
  if (target < 0 || target >= state.files.length) {
    SetStatus(dlg, direction < 0 ? '已经是第一个文件。' : '已经是最后一个文件。', 'info')
    return
  }
  var file = state.files[index]
  state.files[index] = state.files[target]
  state.files[target] = file

  InvalidateMatchResults(dlg, state, true)
  InvalidateBatchResults(dlg, state, true)
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  SetBatchIdleStatus(dlg, state)
  SetStatus(dlg, '已' + (direction < 0 ? '上移' : '下移') + '：' + file.name, 'ok')
}

/**
 * 读取勾选的算法
 * @param {DOpusDialog} dlg
 * @param {boolean} requireOne
 * @returns {string[]}
 */
function GetSelectedAlgorithms(dlg, requireOne) {
  var names = []
  for (var i = 0; i < HASH_TYPES.length; i++) {
    var type = HASH_TYPES[i]
    var check = GetControl(dlg, t(type.name), LT_CALC)
    if (check && check.value) {
      names.push(type.name)
    }
  }
  if (names.length == 0 && requireOne) {
    SetStatus(dlg, '请至少勾选一个算法。', 'info')
  }
  return names
}

/**
 * @param {string} control
 * @returns {boolean}
 */
function IsAlgorithmControl(control) {
  if (control.substring(0, 2) != 't_') {
    return false
  }
  var name = control.substring(2)
  for (var i = 0; i < HASH_TYPES.length; i++) {
    if (HASH_TYPES[i].name == name) {
      return true
    }
  }
  return false
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function HandleAlgorithmChange(dlg, state) {
  state.algorithms = GetSelectedAlgorithms(dlg, false)
  RefreshCalcTable(dlg, state)
  UpdateActionStates(dlg, state)
  if (state.algorithms.length == 0) {
    SetCalcStatus(dlg, '请至少勾选一个算法。')
  } else {
    SetCalcStatus(dlg, '双击单元格复制完整值。')
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {boolean} all
 */
function CalculateFiles(dlg, state, all) {
  var names = GetSelectedAlgorithms(dlg, true)
  if (names.length == 0) {
    return
  }
  CaptureCheckboxStates(dlg, state)
  state.algorithms = names
  var indexes = all ? AllFileIndexes(state) : GetCheckedFileIndexes(dlg, state)
  if (indexes.length == 0) {
    SetStatus(dlg, '请先在文件列表中勾选要计算的文件。', 'info')
    return
  }

  var success = 0
  var partial = 0
  var failed = 0
  for (var i = 0; i < indexes.length; i++) {
    var file = state.files[indexes[i]]
    var computed = CreateEmptyComputeResult()
    try {
      computed = ComputeHashes(file.path, names)
    } catch (eCompute) {
      computed.errors.push({ name: '', message: GetErrorMessage(eCompute) })
    }
    StoreComputed(file, computed, names)
    if (file.calcStatus == '完成') {
      success++
    } else if (file.calcStatus == '部分失败') {
      partial++
    } else {
      failed++
    }
  }

  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  RefreshMatchList(dlg, state)
  UpdateActionStates(dlg, state)

  var message = '计算完成：' + success + ' 个成功'
  if (partial > 0) {
    message += '，' + partial + ' 个部分失败'
  }
  if (failed > 0) {
    message += '，' + failed + ' 个失败'
  }
  SetStatus(dlg, message, failed > 0 || partial > 0 ? 'error' : 'ok')
  SetCalcStatus(dlg, '已计算 ' + indexes.length + ' 个文件，双击单元格复制完整值。')
}

/**
 * @param {HashState} state
 * @returns {number[]}
 */
function AllFileIndexes(state) {
  var result = []
  for (var i = 0; i < state.files.length; i++) {
    result.push(i)
  }
  return result
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RefreshCalcTable(dlg, state) {
  var list = GetControl(dlg, LT_CALC_LIST, LT_CALC)
  if (!list) {
    return
  }

  var selectedFiles = GetSelectedIndexesFromList(list)
  list.removeItem(-1)

  var columns = /** @type {any} */ (list.columns)
  if (columns) {
    try {
      columns.deleteColumn(-1)
    } catch (eClearColumns) {
      // 忽略
    }
    var fileColumn = columns.addColumn('文件名')
    if (fileColumn >= 0) {
      try {
        columns.getColumnAt(fileColumn).width = 160
      } catch (eFileWidth) {
        // 忽略
      }
    }
    for (var i = 0; i < state.algorithms.length; i++) {
      var algoColumn = columns.addColumn(GetHashLabel(state.algorithms[i]))
      if (algoColumn >= 0) {
        try {
          columns.getColumnAt(algoColumn).width = 160
        } catch (eAlgoWidth) {
          // 忽略
        }
      }
    }
  }

  for (var j = 0; j < state.files.length; j++) {
    var file = state.files[j]
    var values = [file.name]
    for (var k = 0; k < state.algorithms.length; k++) {
      values.push(file.hashes[state.algorithms[k]] || '')
    }
    var row = DOpus.create().vector(values)
    var pos = /** @type {any} */ (list).addItem(row)
    var item = list.getItemAt(pos)
    if (item) {
      var listItem = /** @type {any} */ (item)
      listItem.data = j
      try {
        listItem.icon = file.path
      } catch (eIcon) {
        // 忽略
      }
    }
  }

  SelectListIndexes(list, selectedFiles)
  UpdateActionStates(dlg, state)
}

/**
 * TSV 单元格转义：防止 Excel 把文件名当公式执行，并保留制表符/换行。
 * @param {*} value
 * @returns {string}
 */
function escapeTsvCell(value) {
  var text = String(value === null || value === undefined ? '' : value)
  if (/^[=+\-@\t\r]/.test(text)) {
    text = "'" + text
  }
  if (/[\t\r\n"]/.test(text)) {
    text = '"' + text.replace(/"/g, '""') + '"'
  }
  return text
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {boolean} all
 */
function CopyCalcResults(dlg, state, all) {
  if (state.files.length == 0) {
    SetStatus(dlg, '文件列表为空。', 'info')
    return
  }
  if (state.algorithms.length == 0) {
    SetStatus(dlg, '请先勾选算法。', 'info')
    return
  }

  var list = GetControl(dlg, LT_CALC_LIST, LT_CALC)
  var indexes = all ? AllFileIndexes(state) : GetSelectedIndexesFromList(list)
  if (indexes.length == 0) {
    SetStatus(dlg, '请先在结果列表中选择要复制的行。', 'info')
    return
  }

  var header = ['文件名', '文件夹']
  for (var i = 0; i < state.algorithms.length; i++) {
    header.push(GetHashLabel(state.algorithms[i]))
  }
  var lines = [header.join('\t')]
  for (var j = 0; j < indexes.length; j++) {
    var file = state.files[indexes[j]]
    if (!file) {
      continue
    }
    var row = [escapeTsvCell(file.name), escapeTsvCell(file.folder)]
    for (var k = 0; k < state.algorithms.length; k++) {
      row.push(escapeTsvCell(file.hashes[state.algorithms[k]] || ''))
    }
    lines.push(row.join('\t'))
  }

  try {
    DOpus.setClip(lines.join('\r\n'))
    SetStatus(dlg, '已复制 ' + indexes.length + ' 个文件的结果', 'ok')
  } catch (eClip) {
    SetStatus(dlg, '无法复制到剪贴板', 'error')
  }
}

/**
 * 构造只含 Hash 值的行，不包含文件名、文件夹和表头
 * @param {HashState} state
 * @param {number[]} indexes
 * @param {string[]} algorithms
 * @returns {string[]}
 */
function BuildCalcValueLines(state, indexes, algorithms) {
  var lines = []
  for (var i = 0; i < indexes.length; i++) {
    var file = state.files[indexes[i]]
    if (!file) {
      continue
    }
    var row = []
    for (var j = 0; j < algorithms.length; j++) {
      row.push(file.hashes[algorithms[j]] || '')
    }
    lines.push(row.join('\t'))
  }
  return lines
}

/**
 * 复制选中行的所有当前算法值
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function CopyCalcValues(dlg, state) {
  if (state.algorithms.length == 0) {
    SetStatus(dlg, '请先勾选算法。', 'info')
    SetCalcStatus(dlg, '请先勾选算法。')
    return
  }
  var indexes = GetCheckedFileIndexes(dlg, state)
  if (indexes.length == 0) {
    SetStatus(dlg, '请先在上方文件列表中勾选要复制的文件。', 'info')
    SetCalcStatus(dlg, '请先勾选文件。')
    return
  }
  CopyValueLines(dlg, state, indexes, state.algorithms)
}

/**
 * 选择一列或多列后只复制这些列的值
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function CopyCalcColumns(cmdData, dlg, state) {
  if (state.algorithms.length == 0) {
    SetStatus(dlg, '请先勾选算法。', 'info')
    SetCalcStatus(dlg, '请先勾选算法。')
    return
  }
  var indexes = GetCheckedFileIndexes(dlg, state)
  if (indexes.length == 0) {
    SetStatus(dlg, '请先在上方文件列表中勾选要复制的文件。', 'info')
    SetCalcStatus(dlg, '请先勾选文件。')
    return
  }

  var algorithms = ChooseCopyColumns(cmdData, dlg, state)
  if (algorithms.length == 0) {
    return
  }
  CopyValueLines(dlg, state, indexes, algorithms)
}

/**
 * 用复选框列表选择要复制的算法列
 * @param {DOpusScriptCommandData} cmdData
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @returns {string[]}
 */
function ChooseCopyColumns(cmdData, dlg, state) {
  var labels = []
  var defaults = []
  for (var i = 0; i < state.algorithms.length; i++) {
    labels.push(GetHashLabel(state.algorithms[i]))
    defaults.push(ListContains(state.copyColumns, state.algorithms[i]))
  }

  var picker = null
  try {
    picker = cmdData.func.dlg()
  } catch (eCreate) {
    SetStatus(dlg, '无法打开列选择窗口: ' + GetErrorMessage(eCreate), 'error')
    return []
  }

  try {
    picker.title = '复制列'
    picker.message = '选择要复制的算法列（可多选）：'
    picker.buttons = '确定|取消'
    picker.choices = labels
    picker.list = defaults
    if (!picker.show()) {
      return []
    }

    var flags = picker.list
    var names = []
    for (var j = 0; j < state.algorithms.length; j++) {
      var enabled = false
      try {
        enabled = !!flags[j]
      } catch (eFlag) {
        enabled = false
      }
      if (enabled) {
        names.push(state.algorithms[j])
      }
    }
    if (names.length == 0) {
      SetStatus(dlg, '请至少选择一列。', 'info')
      SetCalcStatus(dlg, '请至少选择一列。')
      return []
    }
    state.copyColumns = names.slice(0)
    return names
  } catch (ePicker) {
    SetStatus(dlg, '列选择失败: ' + GetErrorMessage(ePicker), 'error')
    return []
  }
}

/**
 * 把纯值行写入剪贴板
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {number[]} indexes
 * @param {string[]} algorithms
 */
function CopyValueLines(dlg, state, indexes, algorithms) {
  var lines = BuildCalcValueLines(state, indexes, algorithms)
  if (lines.length == 0) {
    SetStatus(dlg, '没有可复制的结果。', 'info')
    return
  }
  try {
    DOpus.setClip(lines.join('\r\n'))
    SetStatus(dlg, '已复制 ' + indexes.length + ' 行 × ' + algorithms.length + ' 列结果值', 'ok')
    SetCalcStatus(dlg, '已复制纯结果值（不含文件名和表头）。')
  } catch (eClip) {
    SetStatus(dlg, '无法复制到剪贴板', 'error')
  }
}

/**
 * @param {string[]} list
 * @param {string} value
 * @returns {boolean}
 */
function ListContains(list, value) {
  for (var i = 0; i < list.length; i++) {
    if (list[i] == value) {
      return true
    }
  }
  return false
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {DOpusMsg} msg
 */
function CopyCalcCell(dlg, state, msg) {
  var list = GetControl(dlg, LT_CALC_LIST, LT_CALC)
  if (!list) {
    return
  }
  var item = list.getItemAt(msg.index)
  if (!item) {
    return
  }
  var fileIndex = /** @type {any} */ (item).data
  if (typeof fileIndex != 'number' || !state.files[fileIndex]) {
    return
  }
  var file = state.files[fileIndex]
  var column = GetCellColumn(msg)
  var value = ''
  var label = ''

  if (column <= 0) {
    value = file.name
    label = '文件名'
  } else {
    var algoIndex = column - 1
    if (algoIndex < 0 || algoIndex >= state.algorithms.length) {
      return
    }
    var algorithm = state.algorithms[algoIndex]
    value = file.hashes[algorithm] || ''
    label = GetHashLabel(algorithm)
  }

  CopyCellValue(dlg, value, label, LT_CALC_STATUS)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RunMatch(dlg, state) {
  CaptureCheckboxStates(dlg, state)
  var input = GetControl(dlg, LT_MATCH_INPUT, LT_MATCH)
  var raw = input ? String(input.value || '') : ''
  var normalized = NormalizeHash(raw)
  if (!normalized) {
    SetMatchStatus(dlg, '请输入要匹配的 Hash。', 'info')
    SetStatus(dlg, '请输入要匹配的 Hash。', 'info')
    return
  }
  if (!/^[0-9a-f]+$/.test(normalized)) {
    SetMatchStatus(dlg, 'Hash 不是有效的十六进制字符串。', 'error')
    return
  }
  var names = DetectHashAlgorithms(normalized)
  if (names.length == 0) {
    SetMatchStatus(dlg, '无法根据长度识别算法：' + normalized.length + ' 个字符。', 'error')
    return
  }
  if (state.files.length == 0) {
    SetMatchStatus(dlg, '文件列表为空。', 'error')
    return
  }

  var results = []
  var matched = 0
  var failed = 0
  for (var i = 0; i < state.files.length; i++) {
    var file = state.files[i]
    var computed = CreateEmptyComputeResult()
    try {
      computed = ComputeHashes(file.path, names)
    } catch (eCompute) {
      computed.errors.push({ name: '', message: GetErrorMessage(eCompute) })
    }
    StoreComputed(file, computed, names)

    var anyValue = false
    for (var j = 0; j < names.length; j++) {
      var value = file.hashes[names[j]] || ''
      if (value) {
        anyValue = true
        if (value.toLowerCase() == normalized) {
          results.push({
            fileIndex: i,
            file: file,
            status: '匹配',
            algorithm: GetHashLabel(names[j]),
            hash: value,
            message: ''
          })
          matched++
        }
      }
    }
    if (!anyValue) {
      failed++
      results.push({
        fileIndex: i,
        file: file,
        status: '失败',
        algorithm: '失败',
        hash: '',
        message: GetMatchFailureMessage(file, names)
      })
    }
  }

  state.matches = results
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  RefreshMatchList(dlg, state)
  UpdateActionStates(dlg, state)

  var msg = ''
  var kind = 'error'
  if (matched > 0) {
    msg = '找到 ' + matched + ' 个匹配' + (failed > 0 ? '，' + failed + ' 个文件计算失败' : '')
    kind = failed > 0 ? 'warn' : 'ok'
  } else {
    msg = '没有找到匹配项' + (failed > 0 ? '，' + failed + ' 个文件计算失败' : '')
    kind = failed > 0 ? 'warn' : 'error'
  }
  SetMatchStatus(dlg, msg, kind)
  SetStatus(dlg, msg, kind == 'ok' ? 'ok' : 'error')
}

/**
 * @param {HashFile} file
 * @param {string[]} names
 * @returns {string}
 */
function GetMatchFailureMessage(file, names) {
  var parts = []
  for (var i = 0; i < names.length; i++) {
    var error = FindHashError(file.errors, names[i])
    if (error) {
      parts.push(GetHashLabel(names[i]) + ': ' + error)
    }
  }
  return parts.length > 0 ? parts.join('；') : '没有返回 Hash'
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RefreshMatchList(dlg, state) {
  var list = GetControl(dlg, LT_MATCH_LIST, LT_MATCH)
  if (!list) {
    return
  }
  list.removeItem(-1)
  for (var i = 0; i < state.matches.length; i++) {
    var match = state.matches[i]
    var result = match.status == '失败' ? '失败' : match.algorithm
    var detail = match.status == '失败' ? match.message : match.hash
    var row = DOpus.create().vector(match.file.name, match.file.folder, result, detail)
    var pos = /** @type {any} */ (list).addItem(row)
    var item = list.getItemAt(pos)
    if (item) {
      var listItem = /** @type {any} */ (item)
      listItem.data = i
      ApplyMatchRowStyle(listItem, match)
    }
  }
  UpdateActionStates(dlg, state)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {DOpusMsg} msg
 */
function CopyMatchCell(dlg, state, msg) {
  var list = GetControl(dlg, LT_MATCH_LIST, LT_MATCH)
  if (!list) {
    return
  }
  var item = list.getItemAt(msg.index)
  if (!item) {
    return
  }
  var index = /** @type {any} */ (item).data
  if (typeof index != 'number' || !state.matches[index]) {
    return
  }
  var match = state.matches[index]
  var column = GetCellColumn(msg)
  var value = ''
  var label = ''
  if (column <= 0) {
    value = match.file.name
    label = '文件名'
  } else if (column == 1) {
    value = match.file.folder
    label = '文件夹'
  } else if (column == 2) {
    value = match.status == '失败' ? '失败' : match.algorithm
    label = '结果'
  } else if (column == 3) {
    value = match.status == '失败' ? match.message : match.hash
    label = match.status == '失败' ? '错误信息' : 'Hash'
  }
  CopyCellValue(dlg, value, label, LT_MATCH_STATUS)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function ClearMatch(dlg, state) {
  var input = GetControl(dlg, LT_MATCH_INPUT, LT_MATCH)
  if (input) {
    input.value = ''
  }
  state.matches = []
  RefreshMatchList(dlg, state)
  SetMatchStatus(dlg, '输入一个 Hash，匹配文件列表中的文件。', 'info')
  UpdateActionStates(dlg, state)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {boolean} clearTable
 */
function InvalidateMatchResults(dlg, state, clearTable) {
  state.matches = []
  if (clearTable) {
    RefreshMatchList(dlg, state)
    SetMatchStatus(dlg, '文件列表已变化，请重新匹配。', 'warn')
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RunBatchVerify(dlg, state) {
  CaptureCheckboxStates(dlg, state)
  var selected = GetCheckedFileIndexes(dlg, state)
  if (selected.length == 0) {
    SetBatchStatus(dlg, '请先在上方文件列表中勾选要校验的文件。', 'info')
    SetStatus(dlg, '请先勾选要校验的文件。', 'info')
    return
  }
  if (state.files.length == 0) {
    SetBatchStatus(dlg, '文件列表为空。', 'error')
    return
  }

  var input = GetControl(dlg, LT_BATCH_INPUT, LT_BATCH)
  var parsed = ParseBatchHashes(input ? String(input.value || '') : '')
  if (parsed.error) {
    SetBatchStatus(dlg, parsed.error, 'error')
    return
  }
  if (parsed.hashes.length == 0) {
    SetBatchStatus(dlg, '请粘贴至少一行 Hash。', 'info')
    return
  }
  if (parsed.hashes.length != selected.length) {
    SetBatchStatus(dlg, '已勾选 ' + selected.length + ' 个文件，Hash ' + parsed.hashes.length + ' 行，数量不一致。', 'error')
    return
  }

  var results = []
  var matched = 0
  var notMatched = 0
  var failed = 0
  var formatErrors = 0
  for (var i = 0; i < selected.length; i++) {
    var fileIndex = selected[i]
    var file = state.files[fileIndex]
    var result = VerifyBatchFile(file, fileIndex, parsed.hashes[i], i + 1)
    results.push(result)
    if (result.status == '匹配') {
      matched++
    } else if (result.status == '不匹配') {
      notMatched++
    } else if (result.status == '失败') {
      failed++
    } else if (result.status == '格式错误') {
      formatErrors++
    }
  }

  state.batchResults = results
  RefreshFileList(dlg, state)
  RefreshCalcTable(dlg, state)
  RefreshBatchList(dlg, state)
  UpdateActionStates(dlg, state)

  var summary = '匹配 ' + matched + ' · 不匹配 ' + notMatched
  if (failed > 0) {
    summary += ' · 失败 ' + failed
  }
  if (formatErrors > 0) {
    summary += ' · 格式错误 ' + formatErrors
  }
  var kind = 'ok'
  if (notMatched > 0 || failed > 0) {
    kind = 'error'
  } else if (formatErrors > 0) {
    kind = 'warn'
  }
  SetBatchStatus(dlg, summary, kind)
  SetStatus(dlg, '批量校验：' + summary, kind == 'ok' ? 'ok' : 'error')
}

/**
 * 解析按顺序输入的 Hash
 * @param {string} text
 * @returns {{hashes: string[], error: string}}
 */
function ParseBatchHashes(text) {
  var result = { hashes: /** @type {string[]} */ ([]), error: '' }
  var lines = String(text || '').split(/\r?\n/)
  for (var i = 0; i < lines.length; i++) {
    var line = Trim(lines[i])
    if (!line || line.charAt(0) == '#') {
      continue
    }
    result.hashes.push(line)
  }
  return result
}

/**
 * @param {HashFile} file
 * @param {number} fileIndex
 * @param {string} expectedRaw
 * @param {number} index
 * @returns {BatchResult}
 */
function VerifyBatchFile(file, fileIndex, expectedRaw, index) {
  var expected = NormalizeHash(expectedRaw)
  var result = /** @type {BatchResult} */ ({
    index: index,
    fileIndex: fileIndex,
    file: file,
    label: file.name,
    expected: expected,
    algorithm: '',
    status: '格式错误',
    actual: '',
    actualFull: '',
    message: ''
  })

  if (!expected || !/^[0-9a-f]+$/.test(expected)) {
    result.message = '期望 Hash 不是有效的十六进制字符串'
    return result
  }

  var names = DetectHashAlgorithms(expected)
  if (names.length == 0) {
    result.message = '无法根据长度识别算法：' + expected.length + ' 个字符'
    return result
  }

  var computed = CreateEmptyComputeResult()
  try {
    computed = ComputeHashes(file.path, names)
  } catch (eCompute) {
    computed.errors.push({ name: '', message: GetErrorMessage(eCompute) })
  }
  StoreComputed(file, computed, names)
  return BuildBatchOutcome(result, computed, names, expected)
}

/**
 * @param {BatchResult} result
 * @param {HashComputeResult} computed
 * @param {string[]} names
 * @param {string} expected
 * @returns {BatchResult}
 */
function BuildBatchOutcome(result, computed, names, expected) {
  var labels = []
  var values = []
  var lines = []
  var matches = []

  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    var label = GetHashLabel(name)
    labels.push(label)
    var value = computed.values[name] || ''
    if (value) {
      values.push(value)
      lines.push(label + ': ' + value)
      if (value.toLowerCase() == expected) {
        matches.push(label)
      }
    } else {
      var error = FindHashError(computed.errors, name)
      lines.push(label + ': 计算失败' + (error ? '（' + error + '）' : ''))
    }
  }

  result.actualFull = lines.join('\r\n')
  if (matches.length > 0) {
    result.status = '匹配'
    result.algorithm = matches.join(', ')
    result.actual = values.length > 0 ? values[0] : ''
    result.message = '匹配算法: ' + matches.join(', ')
  } else if (values.length > 0) {
    result.status = '不匹配'
    result.algorithm = labels.join(', ')
    result.actual = values.join(' | ')
    result.message = '期望: ' + expected + '\r\n实际:\r\n' + result.actualFull
  } else {
    result.status = '失败'
    result.algorithm = labels.join(', ')
    result.actual = ''
    result.message = '计算失败。\r\n' + result.actualFull
  }
  return result
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function RefreshBatchList(dlg, state) {
  var list = GetControl(dlg, LT_BATCH_LIST, LT_BATCH)
  if (!list) {
    return
  }
  list.removeItem(-1)
  for (var i = 0; i < state.batchResults.length; i++) {
    var result = state.batchResults[i]
    var row = DOpus.create().vector(
      String(result.index),
      result.label,
      result.status,
      result.algorithm,
      result.expected,
      result.actual
    )
    var pos = /** @type {any} */ (list).addItem(row)
    var item = list.getItemAt(pos)
    if (item) {
      var listItem = /** @type {any} */ (item)
      listItem.data = i
      ApplyBatchRowStyle(listItem, result.status)
    }
  }
  UpdateActionStates(dlg, state)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {DOpusMsg} msg
 */
function CopyBatchCell(dlg, state, msg) {
  var list = GetControl(dlg, LT_BATCH_LIST, LT_BATCH)
  if (!list) {
    return
  }
  var item = list.getItemAt(msg.index)
  if (!item) {
    return
  }
  var index = /** @type {any} */ (item).data
  if (typeof index != 'number' || !state.batchResults[index]) {
    return
  }
  var result = state.batchResults[index]
  var column = GetCellColumn(msg)
  var value = ''
  var label = ''
  if (column <= 0) {
    value = String(result.index)
    label = '序号'
  } else if (column == 1) {
    value = result.label
    label = '文件'
  } else if (column == 2) {
    value = result.status
    label = '状态'
  } else if (column == 3) {
    value = result.algorithm
    label = '算法'
  } else if (column == 4) {
    value = result.expected
    label = '期望 Hash'
  } else if (column == 5) {
    value = result.actualFull
    label = '实际 Hash'
  }
  CopyCellValue(dlg, value, label, LT_BATCH_STATUS)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function ClearBatch(dlg, state) {
  var input = GetControl(dlg, LT_BATCH_INPUT, LT_BATCH)
  if (input) {
    input.value = ''
  }
  state.batchResults = []
  RefreshBatchList(dlg, state)
  SetBatchIdleStatus(dlg, state)
  UpdateActionStates(dlg, state)
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 * @param {boolean} clearTable
 */
function InvalidateBatchResults(dlg, state, clearTable) {
  state.batchResults = []
  if (clearTable) {
    RefreshBatchList(dlg, state)
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function SetBatchIdleStatus(dlg, state) {
  var checked = GetCheckedFileIndexes(dlg, state).length
  if (checked == 0) {
    SetBatchStatus(dlg, '请先在上方文件列表中勾选要校验的文件。', 'info')
  } else {
    SetBatchStatus(dlg, '已勾选 ' + checked + ' 个文件，等待粘贴 ' + checked + ' 行 Hash。', 'info')
  }
}

/**
 * @param {DOpusMsg} msg
 * @returns {number}
 */
function GetCellColumn(msg) {
  var value = /** @type {any} */ (msg).subitem
  if (typeof value != 'number') {
    return 0
  }
  if (value < 0) {
    return 0
  }
  return value
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} value
 * @param {string} label
 * @param {string} statusControl
 */
function CopyCellValue(dlg, value, label, statusControl) {
  if (!value) {
    SetControlLabel(dlg, statusControl, '该单元格还没有值。')
    return
  }
  try {
    DOpus.setClip(value)
    SetControlLabel(dlg, statusControl, '已复制' + (label ? '：' + label : ''))
  } catch (eClip) {
    SetControlLabel(dlg, statusControl, '无法复制到剪贴板。')
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {HashState} state
 */
function UpdateActionStates(dlg, state) {
  var hasFiles = state.files.length > 0
  var checkedFiles = GetCheckedFileIndexes(dlg, state)
  var checkedCount = checkedFiles.length
  var oneChecked = checkedCount == 1
  var allChecked = hasFiles && checkedCount == state.files.length
  var algorithms = state.algorithms.length > 0
  var calcList = GetControl(dlg, LT_CALC_LIST, LT_CALC)
  var calcSelected = GetSelectedIndexesFromList(calcList).length
  var calcRows = calcList ? calcList.count : 0
  var matchInput = GetControl(dlg, LT_MATCH_INPUT, LT_MATCH)
  var matchText = matchInput ? String(matchInput.value || '') : ''
  var batchInput = GetControl(dlg, LT_BATCH_INPUT, LT_BATCH)
  var batchText = batchInput ? String(batchInput.value || '') : ''

  SetControlEnabled(dlg, LT_BT_REMOVE, LT_MAIN, checkedCount > 0)
  SetControlEnabled(dlg, LT_BT_CLEAR_FILES, LT_MAIN, hasFiles)
  SetControlEnabled(dlg, LT_BT_SELECT_ALL, LT_MAIN, hasFiles && !allChecked)
  SetControlEnabled(dlg, LT_BT_INVERT, LT_MAIN, hasFiles)
  SetControlEnabled(dlg, LT_BT_MOVE_UP, LT_MAIN, oneChecked && checkedFiles[0] > 0)
  SetControlEnabled(dlg, LT_BT_MOVE_DOWN, LT_MAIN, oneChecked && checkedFiles[0] < state.files.length - 1)
  SetControlEnabled(dlg, LT_BT_CALC_SELECTED, LT_CALC, algorithms && checkedCount > 0)
  SetControlEnabled(dlg, LT_BT_CALC_ALL, LT_CALC, algorithms && hasFiles)
  SetControlEnabled(dlg, LT_BT_COPY_SELECTED, LT_CALC, calcSelected > 0)
  SetControlEnabled(dlg, LT_BT_COPY_ALL, LT_CALC, calcRows > 0)
  SetControlEnabled(dlg, LT_BT_COPY_RESULT, LT_CALC, checkedCount > 0 && algorithms)
  SetControlEnabled(dlg, LT_BT_COPY_COLUMNS, LT_CALC, checkedCount > 0 && algorithms)
  SetControlEnabled(dlg, LT_BT_MATCH, LT_MATCH, hasFiles && Trim(matchText) != '')
  SetControlEnabled(dlg, LT_BT_MATCH_CLEAR, LT_MATCH, Trim(matchText) != '' || state.matches.length > 0)
  SetControlEnabled(dlg, LT_BT_BATCH_VERIFY, LT_BATCH, checkedCount > 0)
  SetControlEnabled(dlg, LT_BT_BATCH_CLEAR, LT_BATCH, Trim(batchText) != '' || state.batchResults.length > 0)
}

/**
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
 * @param {DOpusDialog} dlg
 * @param {string} name
 * @param {string} text
 */
function SetControlLabel(dlg, name, text) {
  var control = GetControl(dlg, name, LT_CALC)
  if (!control) {
    control = GetControl(dlg, name, LT_MATCH)
  }
  if (!control) {
    control = GetControl(dlg, name, LT_BATCH)
  }
  if (control) {
    control.label = text
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} text
 */
function SetCalcStatus(dlg, text) {
  var control = GetControl(dlg, LT_CALC_STATUS, LT_CALC)
  if (control) {
    control.label = text
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} text
 * @param {string} [kind] ok、error、warn、info、idle
 */
function SetMatchStatus(dlg, text, kind) {
  var control = GetControl(dlg, LT_MATCH_STATUS, LT_MATCH)
  if (control) {
    control.label = text
  }
  SetStatusColor(dlg, LT_MATCH_COLOR, LT_MATCH, kind || 'info')
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} text
 * @param {string} [kind] ok、error、warn、info、idle
 */
function SetBatchStatus(dlg, text, kind) {
  var control = GetControl(dlg, LT_BATCH_STATUS, LT_BATCH)
  if (control) {
    control.label = text
  }
  SetStatusColor(dlg, LT_BATCH_COLOR, LT_BATCH, kind || 'info')
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} name
 * @param {string} dialog
 * @param {string} kind
 */
function SetStatusColor(dlg, name, dialog, kind) {
  var control = GetControl(dlg, name, dialog)
  if (!control) {
    return
  }
  var color = COLOR_INFO
  if (kind == 'ok') {
    color = COLOR_OK
  } else if (kind == 'error') {
    color = COLOR_ERROR
  } else if (kind == 'warn') {
    color = COLOR_WARN
  } else if (kind == 'idle') {
    color = COLOR_IDLE
  }
  try {
    control.bg = color
  } catch (eColor) {
    // 旧版本不支持静态控件背景色时忽略
  }
}

/**
 * @param {any} item
 * @param {MatchResult} match
 */
function ApplyMatchRowStyle(item, match) {
  try {
    if (match.status == '失败') {
      item.bg = ROW_FAIL_BG
      item.fg = ROW_FAIL_FG
      item.style = 'b'
    } else {
      item.bg = ROW_MATCH_BG
      item.fg = ROW_MATCH_FG
    }
  } catch (eColor) {
    // 颜色设置失败时保留默认样式
  }
}

/**
 * @param {any} item
 * @param {string} status
 */
function ApplyBatchRowStyle(item, status) {
  try {
    if (status == '匹配') {
      item.bg = ROW_MATCH_BG
      item.fg = ROW_MATCH_FG
    } else if (status == '不匹配') {
      item.bg = ROW_MISMATCH_BG
      item.fg = ROW_MISMATCH_FG
    } else if (status == '失败') {
      item.bg = ROW_FAIL_BG
      item.fg = ROW_FAIL_FG
      item.style = 'b'
    } else if (status == '格式错误') {
      item.bg = ROW_FORMAT_BG
      item.fg = ROW_FORMAT_FG
    }
  } catch (eColor) {
    // 颜色设置失败时保留默认样式
  }
}

/**
 * @param {DOpusDialog} dlg
 * @param {string} text
 */
function SetMatchHint(dlg, text) {
  var control = GetControl(dlg, LT_MATCH_HINT, LT_MATCH)
  if (control) {
    control.label = text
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
 * 把计算结果写入文件对象
 * @param {HashFile} file
 * @param {HashComputeResult} computed
 * @param {string[]} names
 */
function StoreComputed(file, computed, names) {
  file.errors = []
  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    var value = computed.values[name] || ''
    if (value) {
      file.hashes[name] = value
    } else {
      delete file.hashes[name]
      var message = FindHashError(computed.errors, name)
      file.errors.push({ name: name, message: message || '没有返回结果' })
    }
  }

  if (computed.success && file.errors.length == 0) {
    file.calcStatus = '完成'
  } else if (computed.success) {
    file.calcStatus = '部分失败'
  } else {
    file.calcStatus = '失败'
  }
  file.status = file.calcStatus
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
 * @param {string} value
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
 * @param {string} name
 * @returns {string}
 */
function GetHashLabel(name) {
  for (var i = 0; i < HASH_TYPES.length; i++) {
    if (HASH_TYPES[i].name == name) {
      return HASH_TYPES[i].label
    }
  }
  return name
}

/**
 * @param {any} e
 * @returns {string}
 */
function GetErrorMessage(e) {
  if (!e) {
    return '未知错误'
  }
  if (e.message) {
    return String(e.message)
  }
  return String(e)
}

/**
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
