import { application } from '@application'
import { app, BrowserWindow, dialog, shell } from 'electron'

import { listChildConversations } from '@main/tongban/childConversations'
import { importFromDirectory, importFromText, saveImportDrafts } from '@main/tongban/childImport'
import { deleteCustomChild, deleteCustomChildren, listCustomChildren, patchCustomChildren, saveCustomChild } from '@main/tongban/childStore'
import { addFeedback, assertFeedbackPath, deleteFeedback, listFeedback } from '@main/tongban/feedbackStore'
import { consolidateMemory, getMemoryState, removeChildMemory, scheduleMemoryRun } from '@main/tongban/memory'
import type { tongbanRequestSchemas } from '@shared/ipc/schemas/tongban'
import type { IpcHandlersFor } from '@shared/ipc/types'

export const tongbanHandlers: IpcHandlersFor<typeof tongbanRequestSchemas> = {
  'tongban.feedback.list': async ({ childId }) => listFeedback(childId),
  'tongban.feedback.add': async (input) => {
    const record = await addFeedback(input)
    scheduleMemoryRun()
    return record
  },
  'tongban.feedback.delete': async ({ childId, recordId }) => {
    deleteFeedback(childId, recordId)
    scheduleMemoryRun()
  },
  'tongban.memory.get': async ({ childId, childName }) => getMemoryState(childId, childName),
  'tongban.memory.rebuild': async ({ childId, childName }) => {
    await consolidateMemory(childId)
    return getMemoryState(childId, childName)
  },
  'tongban.feedback.open_media': async ({ path }) => {
    const error = await shell.openPath(assertFeedbackPath(path))
    if (error) throw new Error(error)
  },
  'tongban.child.pick_files': async () => {
    const win = BrowserWindow.getFocusedWindow()
    const opts = {
      title: '选择孩子资料（可多选；图片会作为头像匹配）',
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
      filters: [
        { name: '资料与头像', extensions: ['txt', 'md', 'csv', 'tsv', 'json', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'pdf', 'png', 'jpg', 'jpeg', 'webp'] }
      ]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? [] : r.filePaths
  },
  'tongban.child.pick_dir': async () => {
    // 仅开发期自动化测试用：打包版忽略
    if (!app.isPackaged && process.env.TONGBAN_TEST_PICK_DIR) return process.env.TONGBAN_TEST_PICK_DIR
    const win = BrowserWindow.getFocusedWindow()
    const opts = { title: '选择存放孩子资料的文件夹', properties: ['openDirectory'] as Array<'openDirectory'> }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  },
  'tongban.child.import_text': async ({ text, files }) => importFromText(text, files),
  'tongban.child.import_dir': async ({ dir }) => importFromDirectory(dir),
  'tongban.child.import_save': async ({ drafts, builtin }) => saveImportDrafts(drafts, builtin),
  'tongban.child.delete_many': async ({ ids }) => {
    const result = await deleteCustomChildren(ids)
    for (const id of result.deleted) await removeChildMemory(id).catch(() => undefined)
    return result
  },
  'tongban.child.patch_many': async ({ ids, patch, builtin }) => patchCustomChildren(ids, patch, builtin),
  'tongban.child.custom_list': async () => listCustomChildren(),
  'tongban.child.save': async ({ child, builtin }) => saveCustomChild(child, builtin),
  'tongban.child.delete': async ({ childId }) => {
    await deleteCustomChild(childId)
    await removeChildMemory(childId).catch(() => undefined)
  },
  'tongban.child.conversations': async ({ childId, childName }) => listChildConversations(childId, childName),
  'tongban.apikey.status': async () => ({ configured: application.get('TongbanBootstrapService').hasApiKey() }),
  'tongban.apikey.set': async ({ apiKey }) => application.get('TongbanBootstrapService').setApiKey(apiKey)
}
