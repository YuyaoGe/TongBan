/**
 * 童伴：长期记忆（摘要线 + 原文线）。
 *
 * 不动原有数据，只在旁边加一层：
 *   原文线：活动反馈（已在“幼儿档案”知识库，标题“观察反馈 …”）
 *           + 对话原文（本模块把提到某个孩子的对话按“孩子 × 日期 × 会话”写进知识库，标题“对话原文 …”）
 *   摘要线：每个孩子每天一条“记忆摘要·日”，每周一条“记忆摘要·周”，都写进“幼儿档案”知识库，
 *           摘要末尾列出所引用原文的标题，助手需要细节时按标题检索原文（kb_search / kb_read）。
 *
 * 助手自己决定走哪条线：问概况、趋势、排方案先看摘要；要原话、具体细节或摘要说不清时查原文。
 *
 * 本地状态：userData/tongban/memory/<childId>.json（记录每段原文的指纹，原文没变就不重复调用模型）。
 * 触发：启动后 20 秒一次、之后每 30 分钟一次、保存活动反馈后 1 分钟一次、资料页手动“立即整理”。
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { knowledgeBaseService } from '@main/data/services/KnowledgeBaseService'
import { providerService } from '@main/data/services/ProviderService'
import type { TongbanFeedbackRecord, TongbanMemoryEntry, TongbanMemoryState } from '@shared/ipc/schemas/tongban'
import { TONGBAN_AGENT_ID } from '@shared/tongban/agent'
import { TONGBAN_BUILTIN_ROSTER } from '@shared/tongban/roster'
import { sql } from 'drizzle-orm'

import { listCustomChildren } from './childStore'
import { feedbackKbSource, feedbackToMarkdown, listFeedback } from './feedbackStore'
import { BAILIAN_BASE_URL, BAILIAN_PROVIDER_ID, DEFAULT_CHAT_MODEL } from './TongbanBootstrapService'

const logger = loggerService.withContext('TongbanMemory')

const CHILDREN_BASE_NAME = '幼儿档案'
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/
const FIRST_RUN_DELAY = 20_000
const INTERVAL = 30 * 60_000
const AFTER_FEEDBACK_DELAY = 60_000
/** 每条消息写进对话原文时的上限（助手的方案通常 2–4 千字） */
const MESSAGE_MAX_CHARS = 6000
/** 一天的原始材料送去摘要时的上限 */
const DAY_INPUT_MAX_CHARS = 24_000

// ── 本地状态 ─────────────────────────────────────────────

interface TranscriptState {
  hash: string
  source: string
  date: string
  synced: boolean
}
interface SummaryState {
  hash: string
  label: string
  summary: string
  sources: string[]
  source: string
  updatedAt: string
  synced: boolean
}
interface ChildMemoryFile {
  version: 1
  childId: string
  childName: string
  transcripts: Record<string, TranscriptState>
  days: Record<string, SummaryState>
  weeks: Record<string, SummaryState>
}

function memoryRoot(): string {
  return path.join(application.getPath('app.userdata'), 'tongban', 'memory')
}

function memoryFile(childId: string): string {
  if (!SAFE_ID.test(childId)) throw new Error(`非法的孩子编号：${childId}`)
  return path.join(memoryRoot(), `${childId}.json`)
}

function readState(childId: string, childName: string): ChildMemoryFile {
  const file = memoryFile(childId)
  if (fs.existsSync(file)) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8')) as ChildMemoryFile
      return { ...data, childName }
    } catch (error) {
      logger.warn('读取记忆状态失败，重新整理', { childId, error })
    }
  }
  return { version: 1, childId, childName, transcripts: {}, days: {}, weeks: {} }
}

function writeState(state: ChildMemoryFile): void {
  const file = memoryFile(state.childId)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

// ── 日期工具（一律按本机时区） ───────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')
function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function localTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 所在周的周一（YYYY-MM-DD） */
function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  const offset = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - offset)
  return localDate(d)
}
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + n)
  return localDate(d)
}
function hashOf(value: unknown): string {
  return createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 16)
}

// ── 原文收集 ─────────────────────────────────────────────

interface ChatRow {
  id: string
  session_id: string
  session_name: string | null
  role: string
  text: string
  created_at: number
}

interface DayTranscript {
  key: string
  date: string
  sessionId: string
  title: string
  source: string
  messages: Array<{ time: string; role: string; text: string }>
}

function loadChatRows(): ChatRow[] {
  const db = application.get('DbService').getDb()
  return db.all(sql`
    SELECT m.id AS id, m.session_id AS session_id, s.name AS session_name, m.role AS role,
           m.searchable_text AS text, m.created_at AS created_at
    FROM agent_session_message m
    JOIN agent_session s ON s.id = m.session_id
    WHERE s.agent_id = ${TONGBAN_AGENT_ID} AND s.deleted_at IS NULL
      AND m.role IN ('user', 'assistant') AND m.status = 'success'
      AND length(m.searchable_text) > 0
    ORDER BY m.created_at ASC
  `) as ChatRow[]
}

function mentions(text: string, child: { id: string; name: string }): boolean {
  return text.includes(child.name) || text.includes(child.id)
}

/** 某个孩子的对话原文：按“会话 × 日期”切段，只收老师在当天提到过这个孩子的段。 */
function transcriptsFor(child: { id: string; name: string }, rows: ChatRow[]): DayTranscript[] {
  const groups = new Map<string, ChatRow[]>()
  for (const row of rows) {
    const date = localDate(new Date(Number(row.created_at)))
    const key = `${date}|${row.session_id}`
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  const out: DayTranscript[] = []
  for (const [key, list] of groups) {
    if (!list.some((r) => r.role === 'user' && mentions(r.text, child))) continue
    const [date, sessionId] = key.split('|')
    const firstUser = list.find((r) => r.role === 'user')?.text ?? ''
    const title = (list[0].session_name || firstUser).replace(/\s+/g, ' ').trim().slice(0, 24) || '未命名对话'
    out.push({
      key,
      date,
      sessionId,
      title,
      source: `对话原文 ${child.name} ${child.id} ${date} ${localTime(new Date(Number(list[0].created_at)))} ${title}`,
      messages: list.map((r) => ({
        time: localTime(new Date(Number(r.created_at))),
        role: r.role === 'user' ? '老师' : '童伴',
        text: r.text.length > MESSAGE_MAX_CHARS ? `${r.text.slice(0, MESSAGE_MAX_CHARS)}……（后文略）` : r.text
      }))
    })
  }
  return out
}

function transcriptMarkdown(child: { id: string; name: string }, t: DayTranscript): string {
  return [
    `# 对话原文：${child.name}（${child.id}）· ${t.date} · ${t.title}`,
    '',
    `检索关键词：${child.name} ${child.id} 对话原文 聊天记录 咨询记录 ${t.date}`,
    '',
    '老师与童伴助手的原始对话（未经压缩，助手回复过长时截断）。',
    '',
    ...t.messages.flatMap((m) => [`### [${m.time}] ${m.role}`, m.text, ''])
  ].join('\n')
}

// ── 知识库读写 ───────────────────────────────────────────

function childrenBaseId(): string | undefined {
  return (
    knowledgeBaseService
      .list({ page: 1, limit: 200 } as never)
      .items.find((b: { name: string }) => b.name === CHILDREN_BASE_NAME) as { id: string } | undefined
  )?.id
}

async function removeNotes(baseId: string, match: (source: string) => boolean): Promise<void> {
  const knowledge = application.get('KnowledgeService')
  const ids = knowledge
    .listRootItems(baseId)
    .filter((item) => match((item as { data?: { source?: string } }).data?.source ?? ''))
    .map((item) => item.id)
  if (ids.length) await knowledge.deleteItems(baseId, ids)
}

async function upsertNote(baseId: string, source: string, content: string, previous?: string): Promise<void> {
  await removeNotes(baseId, (s) => s === source || (!!previous && s === previous))
  await application.get('KnowledgeService').addItems(baseId, [{ type: 'note', data: { source, content } }] as never)
}

// ── 模型调用 ─────────────────────────────────────────────

function apiKey(): string | null {
  try {
    return providerService.getApiKeys(BAILIAN_PROVIDER_ID, { enabled: true })[0]?.key ?? null
  } catch {
    return null
  }
}

async function summarize(system: string, user: string): Promise<string> {
  const key = apiKey()
  if (!key) throw new Error('未配置百炼 API Key')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)
  try {
    const response = await fetch(`${BAILIAN_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: DEFAULT_CHAT_MODEL,
        enable_thinking: false,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    })
    if (!response.ok) throw new Error(`摘要请求失败：${response.status} ${(await response.text()).slice(0, 200)}`)
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const text = data.choices?.[0]?.message?.content?.trim()
    if (!text) throw new Error('模型没有返回摘要')
    return text
  } finally {
    clearTimeout(timer)
  }
}

const SYSTEM_PROMPT = [
  '你是托育机构的记录整理员，负责把老师与“童伴”助手的原始记录压缩成某个孩子的记忆摘要，供以后快速回顾。',
  '规则：只写原始记录里出现过的事实，不推测、不补充、不做诊断；保留关键的具体细节（时长、次数、原话、资源编号）；',
  '涉及孩子发展的描述是情境观察，不是能力评分；一律用简体中文；没有对应信息的栏目写“无”。'
].join('\n')

function dayPrompt(name: string, id: string, date: string, refs: Array<{ tag: string; body: string }>): string {
  let material = refs.map((r) => `===== ${r.tag} =====\n${r.body}`).join('\n\n')
  if (material.length > DAY_INPUT_MAX_CHARS) material = `${material.slice(0, DAY_INPUT_MAX_CHARS)}\n……（材料过长，后文略）`
  return [
    `孩子：${name}（${id}）；日期：${date}。`,
    '下面是当天关于这个孩子的全部原始记录，[F*] 是活动反馈，[C*] 是老师与童伴助手的对话。',
    '请写不超过 350 字的“当日记忆摘要”，严格使用下面的格式，每条要点末尾用 [F1]、[C2] 这样的编号标出处：',
    '【当天概况】一句话',
    '【孩子表现】完成度、接受度、情绪、具体行为',
    '【老师关注】老师提出的问题或担心',
    '【已给建议】助手给出的活动方案或调整要点（带资源编号）',
    '【待跟进】下次要观察或继续的事',
    '',
    material
  ].join('\n')
}

function weekPrompt(name: string, id: string, label: string, days: Array<{ date: string; summary: string }>): string {
  return [
    `孩子：${name}（${id}）；时间：${label}。`,
    '下面是这一周每天的记忆摘要。请合并成不超过 450 字的“本周记忆摘要”，严格使用下面的格式，要点末尾用（11-19）这样的日期标出处：',
    '【本周概况】',
    '【表现与变化】按语言、认知、感统、运动、社会情绪分别写，没有记录的领域不写',
    '【有效的支持】',
    '【反复出现的问题】',
    '【下周建议关注】',
    '',
    ...days.map((d) => `===== ${d.date} =====\n${d.summary}`)
  ].join('\n')
}

// ── 整理一个孩子 ─────────────────────────────────────────

interface ChildRef {
  id: string
  name: string
}

async function consolidateChild(child: ChildRef, rows: ChatRow[], baseId: string | undefined): Promise<number> {
  const state = readState(child.id, child.name)
  let calls = 0

  // 1. 原文线：对话原文写进知识库（反馈原文保存时已经写过）
  const transcripts = transcriptsFor(child, rows)
  const liveKeys = new Set(transcripts.map((t) => t.key))
  for (const t of transcripts) {
    const hash = hashOf(t.messages)
    const prev = state.transcripts[t.key]
    if (prev && prev.hash === hash && prev.synced) continue
    let synced = false
    if (baseId) {
      try {
        await upsertNote(baseId, t.source, transcriptMarkdown(child, t), prev?.source)
        synced = true
      } catch (error) {
        logger.warn('对话原文写入知识库失败', { child: child.id, key: t.key, error })
      }
    }
    state.transcripts[t.key] = { hash, source: t.source, date: t.date, synced }
  }
  // 会话被删除：对应原文也撤掉
  for (const [key, prev] of Object.entries(state.transcripts)) {
    if (liveKeys.has(key)) continue
    if (baseId) await removeNotes(baseId, (s) => s === prev.source).catch(() => undefined)
    delete state.transcripts[key]
  }

  // 2. 摘要线·日
  const feedback = listFeedback(child.id)
  const byDate = new Map<string, { feedback: TongbanFeedbackRecord[]; chats: DayTranscript[] }>()
  const bucket = (date: string) => {
    let b = byDate.get(date)
    if (!b) byDate.set(date, (b = { feedback: [], chats: [] }))
    return b
  }
  for (const record of feedback) bucket(localDate(new Date(record.createdAt))).feedback.push(record)
  for (const t of transcripts) bucket(t.date).chats.push(t)

  for (const [date, b] of byDate) {
    const fb = [...b.feedback].sort((x, y) => x.createdAt.localeCompare(y.createdAt))
    const refs = [
      ...fb.map((r, i) => ({ tag: `[F${i + 1}]`, source: feedbackKbSource(r), body: feedbackToMarkdown(r) })),
      ...b.chats.map((t, i) => ({ tag: `[C${i + 1}]`, source: t.source, body: transcriptMarkdown(child, t) }))
    ]
    const hash = hashOf(refs.map((r) => [r.source, hashOf(r.body)]))
    const prev = state.days[date]
    if (prev && prev.hash === hash && prev.synced) continue
    let summary = prev?.hash === hash ? prev.summary : ''
    if (!summary) {
      summary = await summarize(SYSTEM_PROMPT, dayPrompt(child.name, child.id, date, refs))
      calls++
    }
    const source = `记忆摘要·日 ${child.name} ${child.id} ${date}`
    const sources = refs.map((r) => `${r.tag} ${r.source}`)
    let synced = false
    if (baseId) {
      try {
        await upsertNote(baseId, source, dayMarkdown(child, date, summary, sources))
        synced = true
      } catch (error) {
        logger.warn('日摘要写入知识库失败', { child: child.id, date, error })
      }
    }
    state.days[date] = { hash, label: date, summary, sources, source, updatedAt: new Date().toISOString(), synced }
    writeState(state)
  }
  for (const [date, prev] of Object.entries(state.days)) {
    if (byDate.has(date)) continue
    if (baseId) await removeNotes(baseId, (s) => s === prev.source).catch(() => undefined)
    delete state.days[date]
  }

  // 3. 摘要线·周（由日摘要合并）
  const weeks = new Map<string, string[]>()
  for (const date of Object.keys(state.days).sort()) {
    const w = weekStart(date)
    const list = weeks.get(w)
    if (list) list.push(date)
    else weeks.set(w, [date])
  }
  for (const [w, dates] of weeks) {
    const label = `${w}至${addDays(w, 6)}`
    const days = dates.map((date) => ({ date, summary: state.days[date].summary }))
    const hash = hashOf(dates.map((d) => [d, state.days[d].hash]))
    const prev = state.weeks[w]
    if (prev && prev.hash === hash && prev.synced) continue
    let summary = prev?.hash === hash ? prev.summary : ''
    if (!summary) {
      // 只有一天时周摘要就是那天的摘要，不再多调一次模型
      summary = days.length === 1 ? days[0].summary : await summarize(SYSTEM_PROMPT, weekPrompt(child.name, child.id, label, days))
      if (days.length > 1) calls++
    }
    const source = `记忆摘要·周 ${child.name} ${child.id} ${label}`
    const sources = dates.map((d) => state.days[d].source)
    let synced = false
    if (baseId) {
      try {
        await upsertNote(baseId, source, weekMarkdown(child, label, summary, sources))
        synced = true
      } catch (error) {
        logger.warn('周摘要写入知识库失败', { child: child.id, week: w, error })
      }
    }
    state.weeks[w] = { hash, label, summary, sources, source, updatedAt: new Date().toISOString(), synced }
  }
  for (const [w, prev] of Object.entries(state.weeks)) {
    if (weeks.has(w)) continue
    if (baseId) await removeNotes(baseId, (s) => s === prev.source).catch(() => undefined)
    delete state.weeks[w]
  }

  if (Object.keys(state.transcripts).length || Object.keys(state.days).length || fs.existsSync(memoryFile(child.id))) {
    writeState(state)
  }
  return calls
}

function dayMarkdown(child: ChildRef, date: string, summary: string, sources: string[]): string {
  return [
    `# 记忆摘要（日）：${child.name}（${child.id}）· ${date}`,
    '',
    `检索关键词：${child.name} ${child.id} 记忆摘要 当日小结 ${date}`,
    '',
    '> 由当天原始记录自动压缩，可能遗漏细节。需要原话、具体数字或与摘要有出入时，按下方“原始记录”的标题检索原文，以原文为准。',
    '',
    summary,
    '',
    '## 原始记录',
    ...sources.map((s) => `- ${s}`)
  ].join('\n')
}

function weekMarkdown(child: ChildRef, label: string, summary: string, sources: string[]): string {
  return [
    `# 记忆摘要（周）：${child.name}（${child.id}）· ${label}`,
    '',
    `检索关键词：${child.name} ${child.id} 记忆摘要 周小结 本周 近况 ${label}`,
    '',
    '> 由本周每天的记忆摘要合并而成。想看某一天的经过，检索下方对应的日摘要；需要原话再检索日摘要里列出的原文。',
    '',
    summary,
    '',
    '## 本周各日摘要',
    ...sources.map((s) => `- ${s}`)
  ].join('\n')
}

// ── 调度 ─────────────────────────────────────────────────

let running: Promise<void> | null = null
let lastRunAt: string | null = null
let lastError: string | null = null
let timer: NodeJS.Timeout | null = null
let interval: NodeJS.Timeout | null = null

function allChildren(): ChildRef[] {
  const custom = (() => {
    try {
      return listCustomChildren().map((c) => ({ id: c.id, name: c.name }))
    } catch {
      return []
    }
  })()
  return [...TONGBAN_BUILTIN_ROSTER, ...custom]
}

/** 整理全部孩子（或指定的一个）。同一时间只跑一轮，重复调用会等当前这轮结束。 */
export async function consolidateMemory(onlyChildId?: string): Promise<void> {
  if (running) {
    await running
    if (!onlyChildId) return
  }
  running = (async () => {
    if (!apiKey()) {
      lastError = '尚未配置 API Key，暂不整理'
      return
    }
    const baseId = childrenBaseId()
    const rows = loadChatRows()
    const children = allChildren().filter((c) => !onlyChildId || c.id === onlyChildId)
    let calls = 0
    lastError = null
    for (const child of children) {
      try {
        calls += await consolidateChild(child, rows, baseId)
      } catch (error) {
        lastError = `${child.name}：${(error as Error).message}`
        logger.warn('整理孩子记忆失败', { child: child.id, error })
      }
    }
    lastRunAt = new Date().toISOString()
    if (calls) logger.info('记忆整理完成', { children: children.length, modelCalls: calls })
  })()
  try {
    await running
  } finally {
    running = null
  }
}

export function scheduleMemoryRun(delay = AFTER_FEEDBACK_DELAY): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void consolidateMemory().catch((error) => logger.warn('记忆整理出错', { error }))
  }, delay)
}

export function startMemoryScheduler(): void {
  scheduleMemoryRun(FIRST_RUN_DELAY)
  if (!interval) interval = setInterval(() => scheduleMemoryRun(0), INTERVAL)
}

// ── 给资料页用 ───────────────────────────────────────────

function toEntries(map: Record<string, SummaryState>): TongbanMemoryEntry[] {
  return Object.entries(map)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, s]) => ({ key, label: s.label, summary: s.summary, sources: s.sources, updatedAt: s.updatedAt }))
}

export function getMemoryState(childId: string, childName: string): TongbanMemoryState {
  const state = readState(childId, childName)
  return {
    weeks: toEntries(state.weeks),
    days: toEntries(state.days),
    transcripts: Object.keys(state.transcripts).length,
    running: running !== null,
    lastRunAt,
    lastError
  }
}

/** 删除孩子时一起清掉记忆（知识库里的摘要与对话原文 + 本地状态）。 */
export async function removeChildMemory(childId: string): Promise<void> {
  const baseId = childrenBaseId()
  if (baseId) await removeNotes(baseId, (s) => (s.startsWith('记忆摘要·') || s.startsWith('对话原文 ')) && s.includes(` ${childId} `))
  const file = memoryFile(childId)
  if (fs.existsSync(file)) fs.rmSync(file, { force: true })
}
