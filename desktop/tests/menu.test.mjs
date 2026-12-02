import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMenuTemplate, editableContextMenuTemplate } from '../menu.mjs'

test('application menu exposes native edit shortcuts', () => {
  const template = buildMenuTemplate(() => {})
  const edit = template.find(menu => menu.label === '编辑')
  assert.ok(edit, 'missing edit menu')
  const roles = edit.submenu.map(item => item.role)
  for (const role of ['cut', 'copy', 'paste', 'selectAll']) assert.ok(roles.includes(role), `missing ${role}`)
})

test('editable context menu reflects the available clipboard actions', () => {
  const roles = editableContextMenuTemplate({ canCut: false, canCopy: true, canPaste: true, canSelectAll: true })
  assert.deepEqual(roles.filter(item => item.type !== 'separator').map(item => [item.role, item.enabled]), [
    ['cut', false],
    ['copy', true],
    ['paste', true],
    ['selectAll', true],
  ])
})
