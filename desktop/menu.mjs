// Application and editable-field menus. Standard edit roles provide the
// macOS Cmd+C/V/X/A accelerators; Electron does not add them automatically to
// a custom application menu.
export function buildMenuTemplate(reload) {
  return [
    { label: '算法练习室', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
    { label: '编辑', submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle' },
      { role: 'delete' },
      { type: 'separator' },
      { role: 'selectAll' },
    ] },
    { label: '练习', submenu: [
      { label: '重新加载学习空间', accelerator: 'CmdOrCtrl+Shift+R', click: reload },
      { role: 'toggleDevTools' },
    ] },
    { label: '窗口', submenu: [{ role: 'minimize' }, { role: 'close' }] },
  ]
}

export function editableContextMenuTemplate(flags = {}) {
  return [
    { role: 'cut', enabled: Boolean(flags.canCut) },
    { role: 'copy', enabled: Boolean(flags.canCopy) },
    { role: 'paste', enabled: Boolean(flags.canPaste) },
    { type: 'separator' },
    { role: 'selectAll', enabled: Boolean(flags.canSelectAll) },
  ]
}
