/**
 * 童伴：活动反馈存档。
 *
 * 老师在活动结束后记录孩子的反馈（文字 + 照片 + 视频），按孩子落盘：
 *   userData/tongban/feedback/<childId>/records.json         索引（新的在前）
 *   userData/tongban/feedback/<childId>/<recordId>/<file>    媒体原文件
 *
 * 同时把文字部分以“笔记”形式写进“幼儿档案”知识库，助手检索时能查到历次反馈。
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { knowledgeBaseService } from '@main/data/services/KnowledgeBaseService'
import type { TongbanFeedbackMedia, TongbanFeedbackRecord } from '@shared/ipc/schemas/tongban'

import { describeFeedbackMedia } from './vision'

const logger = loggerService.withContext('TongbanFeedback')

const CHILDREN_BASE_NAME = '幼儿档案'
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

function feedbackRoot(): string {
  return path.join(application.getPath('app.userdata'), 'tongban', 'feedback')
}

function childDir(childId: string): string {
  if (!SAFE_ID.test(childId)) throw new Error(`非法的孩子编号：${childId}`)
  return path.join(feedbackRoot(), childId)
}

function readIndex(childId: string): TongbanFeedbackRecord[] {
  const file = path.join(childDir(childId), 'records.json')
  if (!fs.existsSync(file)) return []
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as TongbanFeedbackRecord[]
  } catch (error) {
    logger.warn('读取反馈索引失败', { childId, error })
    return []
  }
}

function writeIndex(childId: string, records: TongbanFeedbackRecord[]): void {
  const dir = childDir(childId)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'records.json')
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(records, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

function safeFileName(name: string, index: number): string {
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8)
  return `${String(index + 1).padStart(2, '0')}${ext || ''}`
}

export function listFeedback(childId?: string): TongbanFeedbackRecord[] {
  if (childId) return readIndex(childId)
  const root = feedbackRoot()
  if (!fs.existsSync(root)) return []
  return fs
    .readdirSync(root)
    .filter((name) => SAFE_ID.test(name))
    .flatMap((id) => readIndex(id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export interface AddFeedbackInput {
  childId: string
  childName: string
  activity: string
  text: string
  completion: string
  acceptance: string
  mood: string
  ageText?: string
  media: Array<{ kind: 'image' | 'video'; name: string; mime: string; dataBase64: string; thumb?: string }>
  frames?: Array<{ label: string; base64: string }>
}

export async function addFeedback(input: AddFeedbackInput): Promise<TongbanFeedbackRecord> {
  const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${randomUUID().slice(0, 6)}`
  const dir = path.join(childDir(input.childId), id)
  fs.mkdirSync(dir, { recursive: true })

  const media: TongbanFeedbackMedia[] = input.media.map((item, index) => {
    const file = safeFileName(item.name, index)
    const target = path.join(dir, file)
    const bytes = Buffer.from(item.dataBase64, 'base64')
    fs.writeFileSync(target, bytes)
    return {
      kind: item.kind,
      file,
      name: item.name,
      mime: item.mime,
      size: bytes.length,
      thumb: item.thumb,
      path: target
    }
  })

  // 照片 / 视频抽帧交给视觉模型转成文字描述（助手的运行时只收文字）
  const visualNotes = input.frames?.length
    ? await describeFeedbackMedia({
        childName: input.childName,
        ageText: input.ageText ?? '',
        activity: input.activity,
        teacherText: input.text,
        frames: input.frames
      })
    : ''

  const record: TongbanFeedbackRecord = {
    id,
    childId: input.childId,
    childName: input.childName,
    createdAt: new Date().toISOString(),
    activity: input.activity.trim(),
    text: input.text.trim(),
    completion: input.completion,
    acceptance: input.acceptance,
    mood: input.mood,
    media,
    visualNotes
  }
  writeIndex(input.childId, [record, ...readIndex(input.childId)])
  logger.info('已保存活动反馈', { childId: input.childId, id, media: media.length })

  // 写进“幼儿档案”知识库：失败不影响保存
  void indexIntoKnowledgeBase(record).catch((error) => logger.warn('反馈写入知识库失败', { id, error }))
  return record
}

export function deleteFeedback(childId: string, recordId: string): void {
  const records = readIndex(childId)
  const next = records.filter((r) => r.id !== recordId)
  if (next.length === records.length) return
  writeIndex(childId, next)
  const dir = path.join(childDir(childId), recordId)
  if (/^\d{14}-[a-f0-9]{6}$/.test(recordId) && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** 只允许打开反馈目录里的文件，防止渲染进程借此打开任意路径。 */
export function assertFeedbackPath(target: string): string {
  const resolved = path.resolve(target)
  const root = path.resolve(feedbackRoot()) + path.sep
  if (!resolved.startsWith(root)) throw new Error('只能打开反馈目录内的文件')
  return resolved
}

/** 反馈在“幼儿档案”知识库里的条目标题（记忆摘要引用原文时用同一个标题）。 */
export function feedbackKbSource(record: TongbanFeedbackRecord): string {
  return `观察反馈 ${record.childName} ${formatLocal(record.createdAt)} ${record.activity}`.trim()
}

function formatLocal(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function feedbackToMarkdown(record: TongbanFeedbackRecord): string {
  const images = record.media.filter((m) => m.kind === 'image').length
  const videos = record.media.filter((m) => m.kind === 'video').length
  const lines = [
    `# 观察反馈：${record.childName}（${record.childId}）· ${formatLocal(record.createdAt)}`,
    '',
    `检索关键词：${record.childName} ${record.childId} 反馈 观察记录 ${record.activity}`,
    '',
    `- 活动：${record.activity || '（未填写）'}`,
    `- 完成度：${record.completion || '未记录'}`,
    `- 接受度：${record.acceptance || '未记录'}`,
    `- 情绪：${record.mood || '未记录'}`,
    `- 附件：照片 ${images} 张，视频 ${videos} 段（原文件保存在本机反馈目录）`,
    '',
    '## 老师记录',
    record.text || '（无文字）'
  ]
  if (record.visualNotes) lines.push('', '## 照片 / 视频画面观察（视觉模型自动识别，供参考）', record.visualNotes)
  return lines.join('\n')
}

async function indexIntoKnowledgeBase(record: TongbanFeedbackRecord): Promise<void> {
  const base = knowledgeBaseService
    .list({ page: 1, limit: 200 } as never)
    .items.find((b: { name: string }) => b.name === CHILDREN_BASE_NAME) as { id: string } | undefined
  if (!base) return
  await application.get('KnowledgeService').addItems(base.id, [
    {
      type: 'note',
      data: {
        source: feedbackKbSource(record),
        content: feedbackToMarkdown(record)
      }
    }
  ] as never)
}
