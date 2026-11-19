import * as z from 'zod'

import { defineRoute } from '../define'

/**
 * 童伴专用 IPC：活动反馈（文字 + 图片 + 视频）按孩子存档。
 * 媒体文件存在 userData/tongban/feedback/<childId>/<recordId>/ 下，索引在同目录 records.json。
 */

export const TongbanFeedbackMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  /** 保存后的文件名（在记录目录内） */
  file: z.string(),
  /** 原始文件名 */
  name: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
  /** 小缩略图（data:image/jpeg;base64,...），档案页直接显示 */
  thumb: z.string().optional(),
  /** 磁盘上的绝对路径 */
  path: z.string()
})
export type TongbanFeedbackMedia = z.infer<typeof TongbanFeedbackMediaSchema>

export const TongbanFeedbackRecordSchema = z.object({
  id: z.string(),
  childId: z.string(),
  childName: z.string(),
  createdAt: z.string(),
  activity: z.string(),
  text: z.string(),
  completion: z.string(),
  acceptance: z.string(),
  mood: z.string(),
  media: z.array(TongbanFeedbackMediaSchema),
  /** 视觉模型对照片 / 视频抽帧的客观描述（没有媒体或识别失败时为空） */
  visualNotes: z.string().optional()
})
export type TongbanFeedbackRecord = z.infer<typeof TongbanFeedbackRecordSchema>

const MediaInputSchema = z.object({
  kind: z.enum(['image', 'video']),
  name: z.string().min(1).max(255),
  mime: z.string().max(100),
  /** base64 编码的文件内容 */
  dataBase64: z.string().max(400 * 1024 * 1024),
  thumb: z.string().max(400 * 1024).optional()
})

export const tongbanRequestSchemas = {
  'tongban.feedback.list': defineRoute({
    input: z.object({ childId: z.string().optional() }),
    output: z.array(TongbanFeedbackRecordSchema)
  }),
  'tongban.feedback.add': defineRoute({
    input: z.object({
      childId: z.string().min(1),
      childName: z.string().min(1),
      activity: z.string().max(200),
      text: z.string().max(10000),
      completion: z.string().max(20),
      acceptance: z.string().max(20),
      mood: z.string().max(20),
      ageText: z.string().max(40).optional(),
      media: z.array(MediaInputSchema).max(20),
      /** 发给视觉模型识别的图片（照片压缩图 + 视频抽帧），base64 JPEG */
      frames: z.array(z.object({ label: z.string().max(40), base64: z.string().max(8 * 1024 * 1024) })).max(12).optional()
    }),
    output: TongbanFeedbackRecordSchema
  }),
  'tongban.feedback.delete': defineRoute({
    input: z.object({ childId: z.string().min(1), recordId: z.string().min(1) }),
    output: z.void()
  }),
  'tongban.feedback.open_media': defineRoute({
    input: z.object({ path: z.string().min(1) }),
    output: z.void()
  })
}
