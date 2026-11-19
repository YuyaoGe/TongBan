/**
 * 童伴：幼儿基础信息（头像卡片用）。
 * 数据由 scripts/import_children.py 从吕姗珊交付的画像生成：assets/children/children.json + avatars/*.jpg。
 * 完整档案在“幼儿档案”知识库里，由智能体检索；这里只放界面展示需要的字段。
 */
import rawChildren from '@renderer/assets/children/children.json'

export interface TongbanChild {
  id: string
  no: string
  name: string
  ageMonths: number | null
  ageDays: number | null
  ageText: string
  baselineDate: string
  setting: string
  interests: string[]
  goals: string[]
  allergy: string
  latestStatus: string
  latestStatusAt: string
  languageEnv: string
  communication: string
  support: string
  engagement: string
  restrictions: string
  otherCare: string
  /** 五大领域的情境观察：领域 → [{ aspect, observation, status?, support? }] */
  domains: Record<string, Array<{ aspect: string; observation: string; status?: string; support?: string }>>
  /** 交付资料里的观察与反馈摘录 */
  notes: Array<{ date: string; type: string; text: string }>
  /** 交付的原始资料.txt 全文 */
  rawText: string
  avatar: string | null
}

export function findChild(id: string | undefined | null): TongbanChild | undefined {
  return id ? TONGBAN_CHILDREN.find((c) => c.id === id) : undefined
}

const avatarUrls = import.meta.glob('../../assets/children/avatars/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

export const TONGBAN_CHILDREN: readonly TongbanChild[] = rawChildren as TongbanChild[]

export function childAvatarUrl(child: TongbanChild): string | undefined {
  if (!child.avatar) return undefined
  return avatarUrls[`../../assets/children/avatars/${child.avatar}`]
}

const DAY = 24 * 3600 * 1000

/** 以年龄基准日的月龄为起点，推算到今天的年龄。 */
export function currentAge(child: TongbanChild, today = new Date()): { months: number; text: string } {
  const base = new Date(`${child.baselineDate}T00:00:00+08:00`)
  const elapsedDays = Number.isNaN(base.getTime()) ? 0 : Math.max(0, Math.floor((today.getTime() - base.getTime()) / DAY))
  const baseDays = (child.ageMonths ?? 0) * 30.44 + (child.ageDays ?? 0)
  const totalDays = baseDays + elapsedDays
  const months = Math.floor(totalDays / 30.44)
  if (months < 1) return { months: 0, text: `${Math.round(totalDays)} 天` }
  const years = Math.floor(months / 12)
  const rest = months % 12
  const human = years > 0 ? `${years}岁${rest > 0 ? `${rest}个月` : ''}` : `${months}个月`
  return { months, text: years > 0 ? `${months} 个月（${human}）` : human }
}

export function ageBandLabel(months: number): string {
  if (months < 12) return '0–1 岁'
  if (months < 24) return '1–2 岁'
  if (months < 36) return '2–3 岁'
  return '3–6 岁'
}

/** 在一段文字里找出提到的孩子（按姓名或 child_NNN），按首次出现的位置排序。 */
export function findChildrenInText(text: string): TongbanChild[] {
  const hits: Array<{ child: TongbanChild; index: number }> = []
  for (const child of TONGBAN_CHILDREN) {
    const byName = text.indexOf(child.name)
    const byId = text.indexOf(child.id)
    const index = [byName, byId].filter((i) => i >= 0).sort((a, b) => a - b)[0]
    if (index !== undefined) hits.push({ child, index })
  }
  return hits.sort((a, b) => a.index - b.index).map((h) => h.child)
}
