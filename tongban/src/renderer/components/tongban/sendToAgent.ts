import { buildFilePartsForAttachments } from '@renderer/utils/file/buildFileParts'
import type { ComposerAttachment } from '@renderer/utils/message/composerAttachment'
import { createComposerFileTokenSourceId } from '@renderer/utils/message/composerFileTokenSource'
import type { CherryMessagePart } from '@shared/data/types/message'

export type TongbanSend = (text: string, images?: Array<{ blob: Blob; name: string }>) => Promise<boolean>

type SendMessage = (
  message: { text: string },
  options?: { body?: { agentId: string; sessionId: string; userMessageParts: CherryMessagePart[] } }
) => Promise<boolean>

/** 童伴：把文字 + 若干图片作为一条用户消息发给育儿助手（图片走模型的视觉输入）。 */
export function createTongbanSend(sendMessage: SendMessage, agentId: string | undefined, sessionId: string): TongbanSend {
  return async (text, images = []) => {
    if (!images.length || !agentId) return sendMessage({ text })
    const attachments: ComposerAttachment[] = images.map(({ blob, name }) => ({
      fileTokenSourceId: createComposerFileTokenSourceId(),
      blob,
      name,
      origin_name: name,
      ext: '.jpg',
      size: blob.size,
      type: 'image'
    }))
    const fileParts = await buildFilePartsForAttachments(attachments)
    return sendMessage(
      { text },
      { body: { agentId, sessionId, userMessageParts: [{ type: 'text', text } as CherryMessagePart, ...fileParts] } }
    )
  }
}
