import { shell } from 'electron'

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
  }
}
