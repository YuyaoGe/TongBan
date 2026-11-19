/**
 * 童伴：AI 批量导入儿童资料。
 *
 * 两种来源：
 *  1. 老师粘贴的一段文字 + 选择的若干文件（txt/md/csv/json/docx/xlsx/pptx/pdf/doc，图片作为头像）；
 *  2. 一个目录：每个子文件夹视为一个孩子（如交付格式 001_小芽/资料.txt + 头像.png），
 *     目录里的散文件按单个文件解析；图片按“同文件夹”或“文件名包含孩子名字”匹配为头像。
 *
 * 文字交给百炼模型按幼儿画像的固定结构抽取（不编造，没写的留空），得到“草稿”。
 * 草稿只用于预览，老师确认后才通过 saveImportDrafts 写入（新增或合并更新已新增的孩子）。
 */
import fs from 'node:fs'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { providerService } from '@main/data/services/ProviderService'
import { extractLegacyDocText } from '@main/utils/legacyDoc'
import { extractPdfText } from '@main/utils/pdf'
import type { TongbanCustomChildInput, TongbanImportDraft } from '@shared/ipc/schemas/tongban'
import { nativeImage } from 'electron'

import { listCustomChildren, recordToInput, saveCustomChild, TONGBAN_DOMAINS } from './childStore'
import { BAILIAN_BASE_URL, BAILIAN_PROVIDER_ID, DEFAULT_CHAT_MODEL } from './TongbanBootstrapService'

const logger = loggerService.withContext('TongbanChildImport')

const TEXT_EXTS = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.text'])
const OFFICE_EXTS = new Set(['.docx', '.xlsx', '.xls', '.pptx', '.odt', '.ods', '.odp'])
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.heic'])
const MAX_FILES = 400
const MAX_CHARS_PER_CALL = 14000
const STATUSES = ['该情境下独立或自发表现', '在支持下表现', '尚未观察或评价']
const SETTINGS = ['托育活动', '幼儿园活动', '家庭亲子活动', '家庭照护']

export const isImage = (p: string) => IMAGE_EXTS.has(path.extname(p).toLowerCase())
export const isDocument = (p: string) => {
  const ext = path.extname(p).toLowerCase()
  return TEXT_EXTS.has(ext) || OFFICE_EXTS.has(ext) || ext === '.pdf' || ext === '.doc'
}

/** 读取一个资料文件的纯文本。 */
export async function readDocumentText(file: string): Promise<string> {
  const ext = path.extname(file).toLowerCase()
  const buf = fs.readFileSync(file)
  if (TEXT_EXTS.has(ext)) return buf.toString('utf8').replace(/^\uFEFF/, '')
  if (ext === '.pdf') return (await extractPdfText(new Uint8Array(buf))).trim()
  if (ext === '.doc') return (await extractLegacyDocText(buf)).trim()
  if (OFFICE_EXTS.has(ext)) {
    const { default: officeParser } = await import('officeparser')
    return (await officeParser.parseOfficeAsync(buf, { tempFilesLocation: application.getPath('app.temp') })).trim()
  }
  return ''
}

/** 头像：居中裁成正方形，缩到 256px JPEG（与内置头像同规格）。 */
export function imageToAvatar(file: string): string | null {
  try {
    const img = nativeImage.createFromPath(file)
    if (img.isEmpty()) return null
    const { width, height } = img.getSize()
    const side = Math.min(width, height)
    const square = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side })
    const jpeg = square.resize({ width: 256, height: 256, quality: 'best' }).toJPEG(85)
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch (error) {
    logger.warn('头像处理失败', { file, error })
    return null
  }
}

function apiKey(): string {
  const key = providerService.getApiKeys(BAILIAN_PROVIDER_ID, { enabled: true })[0]?.key
  if (!key) throw new Error('还没有配置百炼 API Key，无法使用 AI 整理')
  return key
}

const SYSTEM_PROMPT = `你是托育机构的资料整理助手。老师会给你一段杂乱的文字（可能来自登记表、聊天记录、观察笔记、表格、Word 文档），
里面包含一个或多个孩子的信息。请把每个孩子整理成固定结构的 JSON。

严格要求：
1. 只提取原文里有的信息，不要编造、不要推测；原文没写的字段留空字符串或空数组。
2. 不做诊断，不打分；发展表现写成“具体情境里看到的表现”，尽量保留原话。
3. 一个孩子只输出一条；同一个孩子在文中多次出现要合并。没有名字的片段不要输出。
4. 名字用原文里的称呼（小名、化名都可以），不要加“（虚构）”等后缀。
5. 日期统一写成 YYYY-MM-DD；只给了年龄（如“2岁3个月”“27个月”“3岁”）时填 ageMonths（整数月），birthDate 留空。
6. setting 只能是：托育活动、幼儿园活动、家庭亲子活动、家庭照护 之一；判断不出就填“托育活动”。
7. 五大领域 domains 的键固定为：语言、认知、感统、运动、社会情绪。每项 {aspect, observation, status, support}：
   - aspect：语言里用“语言理解”“语言表达”，运动里用“大运动”“精细动作”，其他用“观察表现”；
   - status 只能是：该情境下独立或自发表现、在支持下表现、尚未观察或评价；原文说需要成人帮助/提示/陪伴才能做到的，用“在支持下表现”并把条件写进 support；
   - 原文完全没提到的领域给空数组。
8. 过敏、身体限制、照护要求（午睡、安抚物、饮食禁忌、用药、身体不适等需要成人照顾的事项）原文提到才写；“无过敏”也照写。
   孩子自己会做的事（自己穿脱衣服、自己吃饭、如厕、收拾玩具）是发展表现，放进 domains（动作类放“运动·精细动作/大运动”，其他放“社会情绪·观察表现”），不要放进照护要求。
   临时状况（今天咳嗽、这周刚入园）放 latestStatus 或 notes。
9. notes 放原文里带日期或可单独成条的观察/反馈记录：{date, type, text}，type 例如“观察记录”“家长反馈”“活动反馈”。
10. avatarHint：原文里提到的头像/照片文件名（没有就空）。

只输出 JSON：{"children":[{"name":"","birthDate":"","ageMonths":null,"setting":"","className":"","languageEnv":"","interests":[],"goals":[],
"communication":"","support":"","engagement":"","allergy":"","restrictions":"","otherCare":"","latestStatus":"",
"domains":{"语言":[],"认知":[],"感统":[],"运动":[],"社会情绪":[]},"notes":[],"avatarHint":""}]}`

interface RawChild {
  name?: string
  birthDate?: string
  ageMonths?: number | null
  setting?: string
  className?: string
  languageEnv?: string
  interests?: string[]
  goals?: string[]
  communication?: string
  support?: string
  engagement?: string
  allergy?: string
  restrictions?: string
  otherCare?: string
  latestStatus?: string
  domains?: Record<string, Array<{ aspect?: string; observation?: string; status?: string; support?: string }>>
  notes?: Array<{ date?: string; type?: string; text?: string }>
  avatarHint?: string
}

async function callModel(text: string, context: string): Promise<RawChild[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 180_000)
  try {
    const response = await fetch(`${BAILIAN_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: DEFAULT_CHAT_MODEL,
        enable_thinking: false,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `${context ? `【资料来源】${context}\n` : ''}今天是 ${new Date().toISOString().slice(0, 10)}。\n【资料原文】\n${text}` }
        ]
      })
    })
    if (!response.ok) throw new Error(`百炼返回 ${response.status}：${(await response.text()).slice(0, 200)}`)
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const content = data.choices?.[0]?.message?.content ?? '{}'
    const json = JSON.parse(content.replace(/^```(json)?\s*|\s*```$/g, '')) as { children?: RawChild[] }
    return Array.isArray(json.children) ? json.children : []
  } finally {
    clearTimeout(timer)
  }
}

/** 长文本按空行切块，每块不超过上限。 */
function chunkText(text: string): string[] {
  if (text.length <= MAX_CHARS_PER_CALL) return [text]
  const paras = text.split(/\n\s*\n/)
  const chunks: string[] = []
  let cur = ''
  for (const p of paras) {
    if (cur && cur.length + p.length > MAX_CHARS_PER_CALL) {
      chunks.push(cur)
      cur = ''
    }
    cur = cur ? `${cur}\n\n${p}` : p
    while (cur.length > MAX_CHARS_PER_CALL) {
      chunks.push(cur.slice(0, MAX_CHARS_PER_CALL))
      cur = cur.slice(MAX_CHARS_PER_CALL)
    }
  }
  if (cur) chunks.push(cur)
  return chunks
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const arr = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const pad = (n: number) => String(n).padStart(2, '0')

function birthFromMonths(months: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - months)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function normalize(raw: RawChild): { input: TongbanCustomChildInput; estimated: boolean; avatarHint: string } {
  let birthDate = /^\d{4}-\d{2}-\d{2}$/.test(str(raw.birthDate)) ? str(raw.birthDate) : ''
  let estimated = false
  if (!birthDate && typeof raw.ageMonths === 'number' && raw.ageMonths >= 0 && raw.ageMonths < 96) {
    birthDate = birthFromMonths(Math.round(raw.ageMonths))
    estimated = true
  }
  const domains: TongbanCustomChildInput['domains'] = {}
  for (const d of TONGBAN_DOMAINS) {
    domains[d] = (raw.domains?.[d] ?? [])
      .filter((i) => str(i?.observation))
      .map((i) => ({
        aspect: str(i.aspect) || '观察表现',
        observation: str(i.observation),
        status: STATUSES.find((s) => str(i.status).startsWith(s)) ?? STATUSES[0],
        support: str(i.support)
      }))
  }
  const notes = (raw.notes ?? [])
    .filter((n) => str(n?.text))
    .map((n) => ({ date: /^\d{4}-\d{2}-\d{2}$/.test(str(n.date)) ? str(n.date) : '', type: str(n.type) || '导入资料', text: str(n.text) }))
  if (estimated) notes.push({ date: '', type: '导入说明', text: `出生日期按导入资料中的月龄（${raw.ageMonths} 个月）推算，可能有误差，请向照护者确认。` })
  return {
    estimated,
    avatarHint: str(raw.avatarHint),
    input: {
      name: str(raw.name).replace(/[（(]虚构[)）]/g, '').slice(0, 20),
      birthDate,
      setting: SETTINGS.includes(str(raw.setting)) ? str(raw.setting) : '托育活动',
      className: str(raw.className),
      languageEnv: str(raw.languageEnv),
      interests: arr(raw.interests).slice(0, 12),
      goals: arr(raw.goals).slice(0, 8),
      communication: str(raw.communication),
      support: str(raw.support),
      engagement: str(raw.engagement),
      allergy: str(raw.allergy),
      restrictions: str(raw.restrictions),
      otherCare: str(raw.otherCare),
      latestStatus: str(raw.latestStatus),
      domains,
      extraNotes: notes.slice(0, 50)
    }
  }
}

/** 同名草稿合并：标量字段取先出现的非空值，列表合并去重。 */
function mergeInputs(a: TongbanCustomChildInput, b: TongbanCustomChildInput): TongbanCustomChildInput {
  const out = { ...a }
  for (const k of ['birthDate', 'className', 'languageEnv', 'communication', 'support', 'engagement', 'allergy', 'restrictions', 'otherCare', 'latestStatus'] as const) {
    if (!out[k] && b[k]) out[k] = b[k]
  }
  if (out.setting === '托育活动' && b.setting) out.setting = b.setting
  out.interests = Array.from(new Set([...a.interests, ...b.interests]))
  out.goals = Array.from(new Set([...a.goals, ...b.goals]))
  out.domains = { ...a.domains }
  for (const d of TONGBAN_DOMAINS) {
    const seen = new Set((out.domains[d] ?? []).map((i) => i.observation))
    out.domains[d] = [...(out.domains[d] ?? []), ...(b.domains[d] ?? []).filter((i) => !seen.has(i.observation))]
  }
  out.extraNotes = [...(a.extraNotes ?? []), ...(b.extraNotes ?? [])]
  return out
}

interface Group {
  label: string
  docs: string[]
  images: string[]
  text?: string
}

async function parseGroups(groups: Group[], allImages: string[]): Promise<TongbanImportDraft[]> {
  const results: Array<{ draft: ReturnType<typeof normalize>; sources: string[]; groupImages: string[] }> = []
  const errors: TongbanImportDraft[] = []
  let cursor = 0
  const worker = async () => {
    while (cursor < groups.length) {
      const g = groups[cursor++]
      try {
        const parts: string[] = []
        if (g.text?.trim()) parts.push(g.text.trim())
        for (const f of g.docs) {
          const t = await readDocumentText(f).catch((error) => {
            logger.warn('读取文件失败', { f, error })
            return ''
          })
          if (t.trim()) parts.push(`【文件：${path.basename(f)}】\n${t.trim()}`)
        }
        const full = parts.join('\n\n')
        if (!full.trim()) continue
        for (const chunk of chunkText(full)) {
          for (const raw of await callModel(chunk, g.label)) {
            const draft = normalize(raw)
            if (draft.input.name) results.push({ draft, sources: [g.label], groupImages: g.images })
          }
        }
      } catch (error) {
        errors.push({
          key: `err-${g.label}`,
          action: 'invalid',
          message: `“${g.label}”整理失败：${(error as Error).message}`,
          sources: [g.label],
          estimatedBirthDate: false,
          input: emptyInput('')
        })
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])

  // 同名合并
  const merged = new Map<string, (typeof results)[number]>()
  for (const r of results) {
    const prev = merged.get(r.draft.input.name)
    if (!prev) merged.set(r.draft.input.name, r)
    else {
      prev.draft.input = mergeInputs(prev.draft.input, r.draft.input)
      prev.draft.estimated = prev.draft.estimated && r.draft.estimated
      prev.sources = Array.from(new Set([...prev.sources, ...r.sources]))
      prev.groupImages = Array.from(new Set([...prev.groupImages, ...r.groupImages]))
      prev.draft.avatarHint ||= r.draft.avatarHint
    }
  }

  const drafts: TongbanImportDraft[] = []
  let i = 0
  for (const { draft, sources, groupImages } of merged.values()) {
    const name = draft.input.name
    // 头像：资料里点名的文件 > 同文件夹唯一的图 / 名为“头像” > 文件名含孩子名字
    const byHint = draft.avatarHint ? allImages.find((p) => path.basename(p).includes(draft.avatarHint)) : undefined
    const inGroup = groupImages.length === 1 ? groupImages[0] : groupImages.find((p) => /头像|avatar|photo|照片/i.test(path.basename(p)) || path.basename(p).includes(name))
    const byName = allImages.find((p) => path.basename(p, path.extname(p)).includes(name))
    const avatarFile = byHint ?? inGroup ?? byName
    const avatar = avatarFile ? imageToAvatar(avatarFile) : null
    drafts.push({
      key: `d${i++}-${name}`,
      action: 'create',
      sources,
      estimatedBirthDate: draft.estimated,
      avatarFrom: avatar && avatarFile ? path.basename(avatarFile) : undefined,
      input: { ...draft.input, ...(avatar ? { avatarDataUrl: avatar } : {}) }
    })
  }
  return [...drafts, ...errors]
}

function emptyInput(name: string): TongbanCustomChildInput {
  return {
    name,
    birthDate: '',
    setting: '托育活动',
    languageEnv: '',
    interests: [],
    goals: [],
    communication: '',
    support: '',
    engagement: '',
    allergy: '',
    restrictions: '',
    otherCare: '',
    latestStatus: '',
    domains: {}
  }
}

/** 粘贴文字 + 选择的文件：文字和每个文件分别整理；图片只用于头像匹配。 */
export async function importFromText(text: string, files: string[]): Promise<TongbanImportDraft[]> {
  const images = files.filter(isImage)
  const docs = files.filter(isDocument)
  const groups: Group[] = []
  if (text.trim()) groups.push({ label: '粘贴的文字', docs: [], images: [], text })
  for (const f of docs) groups.push({ label: path.basename(f), docs: [f], images: [] })
  if (!groups.length) throw new Error('请粘贴文字或选择资料文件')
  return parseGroups(groups, images)
}

function walk(dir: string, depth: number, out: string[]): void {
  if (out.length >= MAX_FILES || depth > 3) return
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith('.') || name.startsWith('~$')) continue
    const p = path.join(dir, name)
    const st = fs.statSync(p)
    if (st.isDirectory()) walk(p, depth + 1, out)
    else if (st.isFile() && (isImage(p) || isDocument(p))) out.push(p)
    if (out.length >= MAX_FILES) return
  }
}

/** 读一个目录：每个直接子文件夹是一个孩子；根目录下的散文件各自整理。 */
export async function importFromDirectory(dir: string): Promise<TongbanImportDraft[]> {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('目录不存在')
  const files: string[] = []
  walk(dir, 0, files)
  if (!files.length) throw new Error('目录里没有找到资料文件（支持 txt/md/csv/json/Word/Excel/PDF 和图片）')
  const groups = new Map<string, Group>()
  for (const f of files) {
    const rel = path.relative(dir, f)
    const top = rel.split(path.sep)[0]
    const isRootFile = top === rel
    const key = isRootFile ? `file:${rel}` : `dir:${top}`
    if (!groups.has(key)) groups.set(key, { label: isRootFile ? rel : top, docs: [], images: [] })
    const g = groups.get(key)!
    if (isImage(f)) g.images.push(f)
    else g.docs.push(f)
  }
  const docGroups = [...groups.values()].filter((g) => g.docs.length)
  logger.info('目录导入', { dir, files: files.length, groups: docGroups.length })
  return parseGroups(docGroups, files.filter(isImage))
}

/** 确认后写入：create 新建；update 合并进已新增的同名孩子（已有内容保留，新内容补充/覆盖）。 */
export async function saveImportDrafts(drafts: TongbanImportDraft[], builtin: Array<{ id: string; name: string }>) {
  const saved: Array<{ key: string; id: string; name: string; action: 'create' | 'update' }> = []
  const failed: Array<{ key: string; name: string; error: string }> = []
  for (const d of drafts) {
    try {
      if (d.action === 'update' && d.existingId) {
        const current = listCustomChildren().find((c) => c.id === d.existingId)
        if (!current) throw new Error('要更新的孩子已不存在')
        const merged = mergeInputs(d.input, recordToInput(current))
        // 合并：新资料优先，已有的补空
        const input: TongbanCustomChildInput = { ...merged, id: current.id, name: current.name }
        if (!d.input.birthDate) input.birthDate = current.birthDate
        const r = await saveCustomChild(input, builtin)
        saved.push({ key: d.key, id: r.id, name: r.name, action: 'update' })
      } else {
        const { id: _drop, ...rest } = d.input
        void _drop
        const r = await saveCustomChild(rest, builtin)
        saved.push({ key: d.key, id: r.id, name: r.name, action: 'create' })
      }
    } catch (error) {
      failed.push({ key: d.key, name: d.input.name, error: (error as Error).message })
    }
  }
  return { saved, failed }
}
