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

export const TongbanChildConversationSchema = z.object({
  sessionId: z.string(),
  title: z.string(),
  lastActivityAt: z.string(),
  mentions: z.number(),
  snippet: z.string()
})
export type TongbanChildConversation = z.infer<typeof TongbanChildConversationSchema>

const DomainItemSchema = z.object({
  aspect: z.string(),
  observation: z.string(),
  status: z.string().optional(),
  support: z.string().optional()
})

/** 老师新增的孩子（字段与内置的 30 名孩子一致，另加出生日期、头像 data URL 等） */
export const TongbanCustomChildSchema = z.object({
  id: z.string(),
  no: z.string(),
  name: z.string(),
  custom: z.literal(true),
  birthDate: z.string(),
  ageMonths: z.number(),
  ageDays: z.number(),
  ageText: z.string(),
  baselineDate: z.string(),
  setting: z.string(),
  className: z.string(),
  languageEnv: z.string(),
  interests: z.array(z.string()),
  goals: z.array(z.string()),
  communication: z.string(),
  support: z.string(),
  engagement: z.string(),
  allergy: z.string(),
  restrictions: z.string(),
  otherCare: z.string(),
  latestStatus: z.string(),
  latestStatusAt: z.string(),
  domains: z.record(z.string(), z.array(DomainItemSchema)),
  notes: z.array(z.object({ date: z.string(), type: z.string(), text: z.string() })),
  avatarDataUrl: z.string().nullable(),
  avatar: z.null(),
  rawText: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
})
export type TongbanCustomChild = z.infer<typeof TongbanCustomChildSchema>

export const TongbanCustomChildInputSchema = z.object({
  /** 有 id 表示编辑 */
  id: z.string().optional(),
  name: z.string().max(20),
  birthDate: z.string(),
  setting: z.string().max(20),
  className: z.string().max(30).optional(),
  languageEnv: z.string().max(60),
  interests: z.array(z.string().max(30)).max(12),
  goals: z.array(z.string().max(120)).max(8),
  communication: z.string().max(300),
  support: z.string().max(300),
  engagement: z.string().max(300),
  allergy: z.string().max(200),
  restrictions: z.string().max(300),
  otherCare: z.string().max(300),
  latestStatus: z.string().max(300),
  domains: z.record(
    z.string(),
    z.array(
      z.object({
        aspect: z.string().max(20),
        observation: z.string().max(300),
        status: z.string().max(60).optional(),
        support: z.string().max(200).optional()
      })
    )
  ),
  /** 导入资料里的多条观察摘录（按文字去重后追加） */
  extraNotes: z.array(z.object({ date: z.string().max(20), type: z.string().max(20), text: z.string().max(1000) })).max(50).optional(),
  /** 可选：本次附带一条观察摘录 */
  note: z.string().max(500).optional(),
  noteType: z.string().max(20).optional(),
  /** 256px JPEG data URL；不传表示沿用原头像 */
  avatarDataUrl: z.string().max(2 * 1024 * 1024).nullable().optional()
})
export type TongbanCustomChildInput = z.infer<typeof TongbanCustomChildInputSchema>

/** AI 整理出的一条待确认草稿 */
export const TongbanImportDraftSchema = z.object({
  key: z.string(),
  /** create 新增；update 合并进已新增的同名孩子；conflict 与内置孩子重名；invalid 缺信息或整理失败 */
  action: z.enum(['create', 'update', 'conflict', 'invalid']),
  existingId: z.string().optional(),
  message: z.string().optional(),
  sources: z.array(z.string()),
  estimatedBirthDate: z.boolean(),
  avatarFrom: z.string().optional(),
  input: TongbanCustomChildInputSchema
})
export type TongbanImportDraft = z.infer<typeof TongbanImportDraftSchema>

const BuiltinListSchema = z.array(z.object({ id: z.string(), name: z.string() })).max(500)
const BatchFailedSchema = z.array(z.object({ id: z.string(), error: z.string() }))

/** 长期记忆：日 / 周摘要（资料页“成长记忆”展示用） */
export const TongbanMemoryEntrySchema = z.object({
  key: z.string(),
  label: z.string(),
  summary: z.string(),
  /** 引用的原文 / 日摘要在知识库里的标题 */
  sources: z.array(z.string()),
  updatedAt: z.string()
})
export type TongbanMemoryEntry = z.infer<typeof TongbanMemoryEntrySchema>

export const TongbanMemoryStateSchema = z.object({
  weeks: z.array(TongbanMemoryEntrySchema),
  days: z.array(TongbanMemoryEntrySchema),
  /** 已写入知识库的对话原文段数 */
  transcripts: z.number().int().nonnegative(),
  running: z.boolean(),
  lastRunAt: z.string().nullable(),
  lastError: z.string().nullable()
})
export type TongbanMemoryState = z.infer<typeof TongbanMemoryStateSchema>

export const tongbanRequestSchemas = {
  /** 选择资料文件（文档 + 图片，多选） */
  'tongban.child.pick_files': defineRoute({ input: z.object({}).optional(), output: z.array(z.string()) }),
  /** 选择一个目录 */
  'tongban.child.pick_dir': defineRoute({ input: z.object({}).optional(), output: z.string().nullable() }),
  /** AI 整理粘贴的文字 / 选择的文件 → 草稿（不保存） */
  'tongban.child.import_text': defineRoute({
    input: z.object({ text: z.string().max(200000), files: z.array(z.string()).max(200) }),
    output: z.array(TongbanImportDraftSchema)
  }),
  /** AI 读取整个目录 → 草稿（不保存） */
  'tongban.child.import_dir': defineRoute({
    input: z.object({ dir: z.string().min(1) }),
    output: z.array(TongbanImportDraftSchema)
  }),
  /** 确认后批量写入 */
  'tongban.child.import_save': defineRoute({
    input: z.object({ drafts: z.array(TongbanImportDraftSchema).max(300), builtin: BuiltinListSchema }),
    output: z.object({
      saved: z.array(z.object({ key: z.string(), id: z.string(), name: z.string(), action: z.enum(['create', 'update']) })),
      failed: z.array(z.object({ key: z.string(), name: z.string(), error: z.string() }))
    })
  }),
  'tongban.child.delete_many': defineRoute({
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ deleted: z.array(z.string()), failed: BatchFailedSchema })
  }),
  'tongban.child.patch_many': defineRoute({
    input: z.object({
      ids: z.array(z.string()).max(500),
      patch: z.object({
        setting: z.string().max(20).optional(),
        className: z.string().max(30).optional(),
        languageEnv: z.string().max(60).optional(),
        allergy: z.string().max(200).optional(),
        restrictions: z.string().max(300).optional(),
        otherCare: z.string().max(300).optional(),
        latestStatus: z.string().max(300).optional(),
        addInterests: z.array(z.string().max(30)).max(12).optional(),
        addGoals: z.array(z.string().max(120)).max(8).optional(),
        note: z.string().max(500).optional()
      }),
      builtin: BuiltinListSchema
    }),
    output: z.object({ updated: z.array(z.object({ id: z.string() }).passthrough()), failed: BatchFailedSchema })
  }),
  'tongban.child.custom_list': defineRoute({
    input: z.object({}).optional(),
    output: z.array(TongbanCustomChildSchema)
  }),
  'tongban.child.save': defineRoute({
    input: z.object({
      child: TongbanCustomChildInputSchema,
      /** 内置孩子的 id/名字（用于编号与重名检查） */
      builtin: z.array(z.object({ id: z.string(), name: z.string() })).max(500)
    }),
    output: TongbanCustomChildSchema
  }),
  'tongban.child.delete': defineRoute({
    input: z.object({ childId: z.string().min(1) }),
    output: z.void()
  }),
  /** 提到某个孩子的历史对话（资料页“咨询记录”） */
  'tongban.child.conversations': defineRoute({
    input: z.object({ childId: z.string().min(1), childName: z.string().min(1) }),
    output: z.array(TongbanChildConversationSchema)
  }),
  'tongban.memory.get': defineRoute({
    input: z.object({ childId: z.string().min(1), childName: z.string().min(1) }),
    output: TongbanMemoryStateSchema
  }),
  /** 立即整理某个孩子的记忆（只处理有变化的部分） */
  'tongban.memory.rebuild': defineRoute({
    input: z.object({ childId: z.string().min(1), childName: z.string().min(1) }),
    output: TongbanMemoryStateSchema
  }),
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
  }),
  /** 是否已配置百炼 API Key（没配置时首次启动弹窗提示填写） */
  'tongban.apikey.status': defineRoute({
    input: z.object({}).optional(),
    output: z.object({ configured: z.boolean() })
  }),
  /** 校验并保存百炼 API Key（只存本机） */
  'tongban.apikey.set': defineRoute({
    input: z.object({ apiKey: z.string().min(1).max(400) }),
    output: z.void()
  })
}
