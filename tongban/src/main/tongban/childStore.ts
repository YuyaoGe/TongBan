/**
 * 童伴：老师在界面里新增的孩子。
 *
 * - 存在本机 userData/tongban/children/children.json（头像为 256px JPEG 的 data URL，一起存）；
 * - 保存时按交付资料（资料.txt）的同一格式生成画像全文，字段与内置的 30 名孩子对齐；
 * - 同时写进“幼儿档案”知识库（标题“幼儿档案 child_NNN 名字”），编辑时先删旧条目再写新的，育儿助手可检索到。
 */
import fs from 'node:fs'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { knowledgeBaseService } from '@main/data/services/KnowledgeBaseService'
import type { TongbanCustomChild, TongbanCustomChildInput } from '@shared/ipc/schemas/tongban'

const logger = loggerService.withContext('TongbanChildStore')

const CHILDREN_BASE_NAME = '幼儿档案'
export const TONGBAN_DOMAINS = ['语言', '认知', '感统', '运动', '社会情绪'] as const
const DOMAIN_TITLES: Record<string, string> = {
  语言: '语言',
  认知: '认知',
  感统: '感知与感觉反应（对应课题“感统”维度）',
  运动: '运动',
  社会情绪: '社会情绪'
}
const NOT_REPORTED = '本资料未报告已知要求，不等于已证明不存在相关风险。'

function storeFile(): string {
  return path.join(application.getPath('app.userdata'), 'tongban', 'children', 'children.json')
}

export function listCustomChildren(): TongbanCustomChild[] {
  try {
    const file = storeFile()
    if (!fs.existsSync(file)) return []
    return JSON.parse(fs.readFileSync(file, 'utf8')) as TongbanCustomChild[]
  } catch (error) {
    logger.warn('读取新增儿童失败', { error })
    return []
  }
}

function writeAll(list: TongbanCustomChild[]): void {
  const file = storeFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** 出生日期 → 基准日（今天）的月龄 + 余下天数。 */
export function ageAt(birthDate: string, on = new Date()): { months: number; days: number } {
  const birth = new Date(`${birthDate}T00:00:00`)
  let months = (on.getFullYear() - birth.getFullYear()) * 12 + (on.getMonth() - birth.getMonth())
  if (on.getDate() < birth.getDate()) months -= 1
  months = Math.max(0, months)
  const anchor = new Date(birth)
  anchor.setMonth(anchor.getMonth() + months)
  const days = Math.max(0, Math.round((on.getTime() - anchor.getTime()) / 86400000))
  return { months, days }
}

export function ageText(months: number, days: number): string {
  if (months < 1) return `${days}天`
  const years = Math.floor(months / 12)
  const rest = months % 12
  return years > 0 ? `${months}个月（${years}岁${rest ? `${rest}个月` : ''}）` : `${months}个月`
}

function nextId(existing: TongbanCustomChild[], builtinIds: string[]): { id: string; no: string } {
  const nums = [...builtinIds, ...existing.map((c) => c.id)]
    .map((id) => Number(/^child_(\d+)$/.exec(id)?.[1] ?? 0))
    .filter(Number.isFinite)
  const n = Math.max(30, ...nums) + 1
  return { id: `child_${pad(n, 3)}`, no: pad(n, 3) }
}

function statusLine(status: string, date: string): string {
  return `${status}；观察日期：${date}。`
}

/** 按交付资料.txt 的同一结构生成画像全文。 */
function buildRawText(c: TongbanCustomChild): string {
  const L: string[] = [
    '儿童个性画像',
    '================================',
    '说明：本资料由老师在童伴中录入，仅用于本机的师幼互动支持，不是诊断或评估结论。',
    '',
    '一、基本信息',
    `编号：${c.no}`,
    `儿童ID：${c.id}`,
    `姓名：${c.name}`,
    `出生日期：${c.birthDate}`,
    `月龄：${c.ageText}`,
    `年龄基准日：${c.baselineDate}`,
    `语言环境：${c.languageEnv || '未填写'}`,
    `照护或活动场景：${c.setting}`,
    `班级：${c.className || '未指定'}`,
    '',
    '二、发展表现',
    '以下为具体情境中的观察，不是能力分数、发育常模或医学诊断。',
    ''
  ]
  for (const domain of TONGBAN_DOMAINS) {
    L.push(`【${DOMAIN_TITLES[domain]}】`)
    for (const item of c.domains[domain] ?? []) {
      L.push(`${item.aspect}：${item.observation || '（暂无记录）'}`)
      if (item.status) L.push(`观察状态：${item.status}`)
      if (item.support) L.push(`支持条件：${item.support}`)
    }
    L.push('')
  }
  L.push(
    '三、兴趣与互动支持',
    `兴趣偏好：${c.interests.join('；') || '未填写'}。`,
    `适合的沟通方式：${c.communication || '未填写'}`,
    `有效支持方式：${c.support || '未填写'}`,
    `参与特点：${c.engagement || '未填写'}`,
    '',
    '四、拟议支持方向（待讨论）',
    ...(c.goals.length ? c.goals.map((g) => `－${g}`) : ['（暂无）']),
    '上述方向需由教师结合实际情况审核。',
    '',
    '五、活动约束与照护要求',
    `过敏信息：${c.allergy}`,
    `活动限制：${c.restrictions}`,
    `其他照护要求：${c.otherCare}`,
    '',
    '六、最近一次记录的状态',
    `记录时间：${c.latestStatusAt}`,
    c.latestStatus || '（暂无记录）',
    '这只是原记录时点的状态；后续使用时应重新确认，不能作为今天的状态或长期性格。',
    '',
    '七、观察与反馈摘录',
    ...(c.notes.length ? c.notes.map((n) => `${n.date}｜${n.type}：${n.text}`) : ['（暂无）']),
    '',
    '八、资料来源说明',
    `由老师于 ${c.updatedAt.slice(0, 10)} 在童伴中录入${c.createdAt !== c.updatedAt ? `（首次录入 ${c.createdAt.slice(0, 10)}）` : ''}。`
  )
  return L.join('\n')
}

function ageBand(months: number): string {
  if (months < 12) return '0–12 月龄'
  if (months < 24) return '12–24 月龄'
  if (months < 36) return '24–36 月龄'
  return '3–6 岁'
}

/** 每次保存用不同的标题（带更新时间），旧条目即使没删掉也不会和新条目冲突。删除时按“幼儿档案 child_NNN ”前缀匹配。 */
function kbSource(c: Pick<TongbanCustomChild, 'id' | 'name' | 'updatedAt'>): string {
  const t = new Date(c.updatedAt)
  return `幼儿档案 ${c.id} ${c.name}（更新于 ${ymd(t)} ${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}）`
}

function kbMarkdown(c: TongbanCustomChild): string {
  return [
    `# 幼儿档案：${c.name}（编号 ${c.no}，${c.id}）`,
    '',
    `检索关键词：${c.name} ${c.id} 编号${c.no} 月龄${c.ageMonths}个月 ${ageBand(c.ageMonths)} ${c.setting} 兴趣：${c.interests.join('、')}`,
    '',
    '以下为老师录入的画像资料（情境观察，非诊断）：',
    '',
    '```text',
    c.rawText,
    '```',
    ''
  ].join('\n')
}

function childrenBaseId(): string | undefined {
  return (
    knowledgeBaseService
      .list({ page: 1, limit: 200 } as never)
      .items.find((b: { name: string }) => b.name === CHILDREN_BASE_NAME) as { id: string } | undefined
  )?.id
}

async function removeFromKnowledgeBase(childId: string): Promise<void> {
  const baseId = childrenBaseId()
  if (!baseId) return
  const knowledge = application.get('KnowledgeService')
  const ids = knowledge
    .listRootItems(baseId)
    .filter((item) => {
      const source = (item as { data?: { source?: string } }).data?.source ?? ''
      return source.startsWith(`幼儿档案 ${childId} `)
    })
    .map((item) => item.id)
  if (ids.length) await knowledge.deleteItems(baseId, ids)
}

async function indexIntoKnowledgeBase(c: TongbanCustomChild): Promise<void> {
  const baseId = childrenBaseId()
  if (!baseId) {
    logger.warn('还没有“幼儿档案”知识库（可能尚未填写 API Key），新增儿童暂不写入知识库', { id: c.id })
    return
  }
  await removeFromKnowledgeBase(c.id)
  await application
    .get('KnowledgeService')
    .addItems(baseId, [{ type: 'note', data: { source: kbSource(c), content: kbMarkdown(c) } }] as never)
}

/** 新增或编辑：返回完整记录（字段与内置儿童一致）。 */
export async function saveCustomChild(input: TongbanCustomChildInput, builtin: Array<{ id: string; name: string }>) {
  const list = listCustomChildren()
  const name = input.name.trim()
  if (!name) throw new Error('请填写孩子的名字')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) throw new Error('请选择出生日期')
  const birth = new Date(`${input.birthDate}T00:00:00`)
  if (Number.isNaN(birth.getTime()) || birth.getTime() > Date.now()) throw new Error('出生日期不能晚于今天')

  const existing = input.id ? list.find((c) => c.id === input.id) : undefined
  if (input.id && !existing) throw new Error('只能编辑老师自己新增的孩子')
  // 名字用来在对话里识别“正在咨询谁”，必须唯一
  const clash = [...builtin, ...list].find((c) => c.name === name && c.id !== input.id)
  if (clash) throw new Error(`已经有一个叫“${name}”的孩子（${clash.id}），请换个名字或加上区分，例如“${name}B”`)

  const now = new Date()
  const today = ymd(now)
  const { id, no } = existing ?? nextId(list, builtin.map((c) => c.id))
  const { months, days } = ageAt(input.birthDate, now)
  const domains: TongbanCustomChild['domains'] = {}
  for (const domain of TONGBAN_DOMAINS) {
    domains[domain] = (input.domains[domain] ?? [])
      .filter((item) => item.observation.trim())
      .map((item) => ({
        aspect: item.aspect.trim() || '观察表现',
        observation: item.observation.trim(),
        // 已带观察日期的（来自原记录或导入资料）保留原日期
        status: /观察日期/.test(item.status ?? '') ? item.status! : statusLine(item.status || '尚未观察或评价', today),
        ...(item.support?.trim() ? { support: item.support.trim() } : {})
      }))
    if (!domains[domain].length) {
      domains[domain] = [{ aspect: '观察表现', observation: '暂无记录', status: statusLine('尚未观察或评价', today) }]
    }
  }
  const latestChanged = !existing || existing.latestStatus !== input.latestStatus.trim()

  const record: TongbanCustomChild = {
    id,
    no,
    name,
    custom: true,
    birthDate: input.birthDate,
    ageMonths: months,
    ageDays: days,
    ageText: ageText(months, days),
    baselineDate: today,
    setting: input.setting || '托育活动',
    className: input.className?.trim() || '',
    languageEnv: input.languageEnv.trim(),
    interests: input.interests.map((s) => s.trim()).filter(Boolean),
    goals: input.goals.map((s) => s.trim()).filter(Boolean),
    communication: input.communication.trim(),
    support: input.support.trim(),
    engagement: input.engagement.trim(),
    allergy: input.allergy.trim() || '未知，使用材料或组织相关活动前需向照护者确认。',
    restrictions: input.restrictions.trim() || NOT_REPORTED,
    otherCare: input.otherCare.trim() || NOT_REPORTED,
    latestStatus: input.latestStatus.trim(),
    latestStatusAt: latestChanged || !existing ? `${today} ${pad(now.getHours())}:${pad(now.getMinutes())}` : existing.latestStatusAt,
    domains,
    notes: existing?.notes ?? [],
    avatarDataUrl: input.avatarDataUrl ?? existing?.avatarDataUrl ?? null,
    avatar: null,
    rawText: '',
    createdAt: existing?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString()
  }
  if (input.extraNotes?.length) {
    const seen = new Set(record.notes.map((n) => n.text))
    for (const n of input.extraNotes) {
      if (n.text.trim() && !seen.has(n.text.trim())) {
        record.notes.push({ date: n.date || today, type: n.type || '导入资料', text: n.text.trim() })
        seen.add(n.text.trim())
      }
    }
  }
  if (input.note?.trim()) record.notes = [...record.notes, { date: today, type: input.noteType || '老师观察', text: input.note.trim() }]
  record.rawText = buildRawText(record)

  writeAll(existing ? list.map((c) => (c.id === id ? record : c)) : [...list, record])
  try {
    await indexIntoKnowledgeBase(record)
  } catch (error) {
    logger.error('新增儿童写入知识库失败', error as Error)
  }
  logger.info(existing ? '已更新儿童资料' : '已新增儿童', { id, name })
  return record
}

export async function deleteCustomChild(childId: string): Promise<void> {
  const list = listCustomChildren()
  if (!list.some((c) => c.id === childId)) throw new Error('只能删除老师自己新增的孩子')
  writeAll(list.filter((c) => c.id !== childId))
  try {
    await removeFromKnowledgeBase(childId)
  } catch (error) {
    logger.warn('从知识库移除儿童失败', { childId, error })
  }
}

/** 填写 API Key 之前新增的孩子：知识库建好后补写一次。 */
export async function reindexCustomChildren(): Promise<void> {
  for (const child of listCustomChildren()) {
    try {
      await indexIntoKnowledgeBase(child)
    } catch (error) {
      logger.warn('补写新增儿童到知识库失败', { id: child.id, error })
    }
  }
}

/** 把已保存的记录还原成表单输入（批量修改 / 导入合并时用），observation 日期保留。 */
export function recordToInput(c: TongbanCustomChild): TongbanCustomChildInput {
  const domains: TongbanCustomChildInput['domains'] = {}
  for (const domain of TONGBAN_DOMAINS) {
    domains[domain] = (c.domains[domain] ?? [])
      .filter((i) => i.observation && i.observation !== '暂无记录')
      .map((i) => ({ aspect: i.aspect, observation: i.observation, status: i.status, support: i.support ?? '' }))
  }
  return {
    id: c.id,
    name: c.name,
    birthDate: c.birthDate,
    setting: c.setting,
    className: c.className,
    languageEnv: c.languageEnv,
    interests: c.interests,
    goals: c.goals,
    communication: c.communication,
    support: c.support,
    engagement: c.engagement,
    allergy: c.allergy.startsWith('未知') ? '' : c.allergy,
    restrictions: c.restrictions === NOT_REPORTED ? '' : c.restrictions,
    otherCare: c.otherCare === NOT_REPORTED ? '' : c.otherCare,
    latestStatus: c.latestStatus,
    domains
  }
}

export async function deleteCustomChildren(ids: string[]): Promise<{ deleted: string[]; failed: Array<{ id: string; error: string }> }> {
  const deleted: string[] = []
  const failed: Array<{ id: string; error: string }> = []
  for (const id of ids) {
    try {
      await deleteCustomChild(id)
      deleted.push(id)
    } catch (error) {
      failed.push({ id, error: (error as Error).message })
    }
  }
  return { deleted, failed }
}

export interface ChildPatch {
  setting?: string
  className?: string
  languageEnv?: string
  allergy?: string
  restrictions?: string
  otherCare?: string
  latestStatus?: string
  addInterests?: string[]
  addGoals?: string[]
  note?: string
}

/** 批量修改：填了的字段覆盖，兴趣 / 支持方向追加，观察摘录追加一条。 */
export async function patchCustomChildren(ids: string[], patch: ChildPatch, builtin: Array<{ id: string; name: string }>) {
  const byId = new Map(listCustomChildren().map((c) => [c.id, c]))
  const updated: TongbanCustomChild[] = []
  const failed: Array<{ id: string; error: string }> = []
  for (const id of ids) {
    const current = byId.get(id)
    if (!current) {
      failed.push({ id, error: '只能修改老师自己新增的孩子' })
      continue
    }
    const input = recordToInput(current)
    for (const key of ['setting', 'className', 'languageEnv', 'allergy', 'restrictions', 'otherCare', 'latestStatus'] as const) {
      const v = patch[key]?.trim()
      if (v) input[key] = v
    }
    const union = (a: string[], b?: string[]) => Array.from(new Set([...a, ...(b ?? []).map((x) => x.trim()).filter(Boolean)]))
    input.interests = union(input.interests, patch.addInterests)
    input.goals = union(input.goals, patch.addGoals)
    if (patch.note?.trim()) {
      input.note = patch.note.trim()
      input.noteType = '老师观察（批量记录）'
    }
    try {
      updated.push(await saveCustomChild(input, builtin))
    } catch (error) {
      failed.push({ id, error: (error as Error).message })
    }
  }
  return { updated, failed }
}
