import { application } from '@application'
import { shell } from 'electron'

import { listChildConversations } from '@main/tongban/childConversations'
import { deleteCustomChild, listCustomChildren, saveCustomChild } from '@main/tongban/childStore'
import { addFeedback, assertFeedbackPath, deleteFeedback, listFeedback } from '@main/tongban/feedbackStore'
import type { tongbanRequestSchemas } from '@shared/ipc/schemas/tongban'
import type { IpcHandlersFor } from '@shared/ipc/types'

export const tongbanHandlers: IpcHandlersFor<typeof tongbanRequestSchemas> = {
  'tongban.feedback.list': async ({ childId }) => listFeedback(childId),
  'tongban.feedback.add': async (input) => addFeedback(input),
  'tongban.feedback.delete': async ({ childId, recordId }) => deleteFeedback(childId, recordId),
  'tongban.feedback.open_media': async ({ path }) => {
    const error = await shell.openPath(assertFeedbackPath(path))
    if (error) throw new Error(error)
  },
  'tongban.child.custom_list': async () => listCustomChildren(),
  'tongban.child.save': async ({ child, builtin }) => saveCustomChild(child, builtin),
  'tongban.child.delete': async ({ childId }) => deleteCustomChild(childId),
  'tongban.child.conversations': async ({ childId, childName }) => listChildConversations(childId, childName),
  'tongban.apikey.status': async () => ({ configured: application.get('TongbanBootstrapService').hasApiKey() }),
  'tongban.apikey.set': async ({ apiKey }) => application.get('TongbanBootstrapService').setApiKey(apiKey)
}
