import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { TongbanCustomChild, TongbanCustomChildInput } from '@shared/ipc/schemas/tongban'
import { Camera, Loader2, Plus, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import { BUILTIN_CHILDREN, refreshCustomChildren, type TongbanChild } from './children'

const SETTINGS = ['托育活动', '幼儿园活动', '家庭亲子活动', '家庭照护'] as const
const STATUSES = ['该情境下独立或自发表现', '在支持下表现', '尚未观察或评价'] as const
const DOMAIN_ASPECTS: Record<string, string[]> = {
  语言: ['语言理解', '语言表达'],
  认知: ['观察表现'],
  感统: ['观察表现'],
  运动: ['大运动', '精细动作'],
  社会情绪: ['观察表现']
}
const DOMAIN_HINTS: Record<string, string> = {
  语言: '例如：能听懂“把杯子放桌上”；会用两三个词的短句表达需要',
  认知: '例如：会把积木按颜色分开；会用积木当电话玩假装游戏',
  感统: '例如：愿意摸沙子和水；对突然的大声音会捂耳朵',
  运动: '例如：能扶栏杆上下台阶；会用拇指和食指捏起小豆子',
  社会情绪: '例如：主动邀请同伴玩；被拒绝时需要老师安慰'
}

type DomainDraft = { aspect: string; observation: string; status: string; support: string }

interface Draft {
  name: string
  birthDate: string
  setting: string
  className: string
  languageEnv: string
  interests: string
  goals: string
  communication: string
  support: string
  engagement: string
  allergy: string
  restrictions: string
  otherCare: string
  latestStatus: string
  note: string
  domains: Record<string, DomainDraft[]>
}

function emptyDraft(): Draft {
  const domains: Record<string, DomainDraft[]> = {}
  for (const [d, aspects] of Object.entries(DOMAIN_ASPECTS)) {
    domains[d] = aspects.map((aspect) => ({ aspect, observation: '', status: STATUSES[0], support: '' }))
  }
  return {
    name: '',
    birthDate: '',
    setting: SETTINGS[0],
    className: '',
    languageEnv: '普通话',
    interests: '',
    goals: '',
    communication: '',
    support: '',
    engagement: '',
    allergy: '',
    restrictions: '',
    otherCare: '',
    latestStatus: '',
    note: '',
    domains
  }
}

const unknownAllergy = (s: string) => s.startsWith('未知')
const notReported = (s: string) => s.startsWith('本资料未报告')

function draftFrom(child: TongbanChild): Draft {
  const draft = emptyDraft()
  for (const d of Object.keys(DOMAIN_ASPECTS)) {
    const items = (child.domains[d] ?? []).filter((i) => i.observation !== '暂无记录')
    if (items.length) {
      draft.domains[d] = items.map((i) => ({
        aspect: i.aspect,
        observation: i.observation,
        status: STATUSES.find((s) => i.status?.startsWith(s)) ?? STATUSES[0],
        support: i.support ?? ''
      }))
    }
  }
  return {
    ...draft,
    name: child.name,
    birthDate: child.birthDate ?? '',
    setting: child.setting,
    className: child.className ?? '',
    languageEnv: child.languageEnv,
    interests: child.interests.join('、'),
    goals: child.goals.join('\n'),
    communication: child.communication,
    support: child.support,
    engagement: child.engagement,
    allergy: unknownAllergy(child.allergy) ? '' : child.allergy,
    restrictions: notReported(child.restrictions) ? '' : child.restrictions,
    otherCare: notReported(child.otherCare) ? '' : child.otherCare,
    latestStatus: child.latestStatus
  }
}

const splitList = (s: string) =>
  s
    .split(/[、,，;；\n]/)
    .map((x) => x.trim())
    .filter(Boolean)

/** 选图 → 居中裁成正方形 → 缩到 256px JPEG（和内置头像同规格）。 */
async function toAvatarDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('图片读取失败，请换一张 JPG/PNG'))
      el.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

const inputCls =
  'w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary'

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-foreground text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
        {hint && <span className="ml-1.5 text-muted-foreground">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-border-subtle p-3">
      <div>
        <h4 className="m-0 font-medium text-foreground text-sm">{title}</h4>
        {desc && <p className="m-0 text-muted-foreground text-xs">{desc}</p>}
      </div>
      {children}
    </section>
  )
}

/**
 * 新增 / 编辑孩子。字段与交付的儿童画像一一对应：基本信息、五大领域情境观察、兴趣与互动支持、
 * 支持方向、照护要求、最近状态。保存后写入本机并进入“幼儿档案”知识库。
 */
export function ChildFormDialog({
  open,
  child,
  onOpenChange,
  onSaved
}: {
  open: boolean
  /** 传入表示编辑（只能编辑老师新增的孩子） */
  child?: TongbanChild
  onOpenChange: (open: boolean) => void
  onSaved?: (child: TongbanCustomChild) => void
}) {
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [avatar, setAvatar] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setDraft(child ? draftFrom(child) : emptyDraft())
    setAvatar(child?.avatarDataUrl ?? null)
    setError('')
  }, [open, child])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const setDomain = (domain: string, index: number, patch: Partial<DomainDraft>) =>
    setDraft((d) => ({
      ...d,
      domains: { ...d.domains, [domain]: d.domains[domain].map((item, i) => (i === index ? { ...item, ...patch } : item)) }
    }))
  const addAspect = (domain: string) =>
    setDraft((d) => ({
      ...d,
      domains: {
        ...d.domains,
        [domain]: [...d.domains[domain], { aspect: '观察表现', observation: '', status: STATUSES[0], support: '' }]
      }
    }))
  const removeAspect = (domain: string, index: number) =>
    setDraft((d) => ({ ...d, domains: { ...d.domains, [domain]: d.domains[domain].filter((_, i) => i !== index) } }))

  const pickAvatar = async (file?: File) => {
    if (!file) return
    try {
      setAvatar(await toAvatarDataUrl(file))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const today = new Date().toISOString().slice(0, 10)

  const submit = async () => {
    if (!draft.name.trim()) return setError('请填写孩子的名字')
    if (!draft.birthDate) return setError('请选择出生日期')
    setSaving(true)
    setError('')
    try {
      const input: TongbanCustomChildInput = {
        ...(child ? { id: child.id } : {}),
        name: draft.name.trim(),
        birthDate: draft.birthDate,
        setting: draft.setting,
        className: draft.className,
        languageEnv: draft.languageEnv,
        interests: splitList(draft.interests),
        goals: draft.goals
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        communication: draft.communication,
        support: draft.support,
        engagement: draft.engagement,
        allergy: draft.allergy,
        restrictions: draft.restrictions,
        otherCare: draft.otherCare,
        latestStatus: draft.latestStatus,
        domains: Object.fromEntries(
          Object.entries(draft.domains).map(([d, items]) => [
            d,
            items.map((i) => ({
              aspect: i.aspect,
              observation: i.observation,
              status: i.status,
              support: i.status === '在支持下表现' ? i.support : ''
            }))
          ])
        ),
        ...(draft.note.trim() ? { note: draft.note.trim(), noteType: '老师观察' } : {}),
        ...(avatar !== (child?.avatarDataUrl ?? null) ? { avatarDataUrl: avatar } : {})
      }
      const saved = await ipcApi.request('tongban.child.save', {
        child: input,
        builtin: BUILTIN_CHILDREN.map((c) => ({ id: c.id, name: c.name }))
      })
      await refreshCustomChildren()
      toast.success(child ? `已更新 ${saved.name} 的资料` : `已新增 ${saved.name}（编号 ${saved.no}）`)
      onSaved?.(saved)
      onOpenChange(false)
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Error:\s*/, ''))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="w-[min(860px,94vw)] max-w-none sm:max-w-none" data-testid="tongban-child-form">
        <DialogHeader>
          <DialogTitle>{child ? `编辑 ${child.name} 的资料` : '新增孩子'}</DialogTitle>
          <DialogDescription>
            按照幼儿画像的格式填写，只有名字和出生日期必填，其余可以以后再补。资料只保存在这台电脑上，并进入“幼儿档案”供育儿助手参考。
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 flex max-h-[64vh] flex-col gap-3 overflow-y-auto px-1">
          <Section title="一、基本信息">
            <div className="flex gap-4">
              <div className="flex shrink-0 flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  data-testid="tongban-child-form-avatar"
                  className="relative flex size-24 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--tb-sage-100)] border-dashed bg-muted hover:border-primary">
                  {avatar ? (
                    <img src={avatar} alt="头像" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-muted-foreground text-xs">
                      <Camera size={20} />
                      上传头像
                    </span>
                  )}
                </button>
                {avatar && (
                  <button type="button" className="text-muted-foreground text-xs hover:text-destructive" onClick={() => setAvatar(null)}>
                    移除头像
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  data-testid="tongban-child-form-avatar-input"
                  onChange={(e) => {
                    void pickAvatar(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>
              <div className="grid flex-1 grid-cols-2 gap-2.5">
                <Field label="名字" required hint="建议用小名或化名">
                  <input
                    className={inputCls}
                    value={draft.name}
                    maxLength={20}
                    data-testid="tongban-child-form-name"
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="例如：小禾"
                  />
                </Field>
                <Field label="出生日期" required>
                  <input
                    type="date"
                    className={inputCls}
                    max={today}
                    value={draft.birthDate}
                    data-testid="tongban-child-form-birth"
                    onChange={(e) => set('birthDate', e.target.value)}
                  />
                </Field>
                <Field label="照护或活动场景">
                  <select className={inputCls} value={draft.setting} onChange={(e) => set('setting', e.target.value)}>
                    {SETTINGS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
                <Field label="班级" hint="可不填">
                  <input className={inputCls} value={draft.className} onChange={(e) => set('className', e.target.value)} placeholder="例如：托小一班" />
                </Field>
                <Field label="语言环境">
                  <input className={inputCls} value={draft.languageEnv} onChange={(e) => set('languageEnv', e.target.value)} placeholder="例如：普通话 + 粤语" />
                </Field>
                <Field label="兴趣偏好" hint="用顿号或逗号分隔">
                  <input
                    className={inputCls}
                    value={draft.interests}
                    data-testid="tongban-child-form-interests"
                    onChange={(e) => set('interests', e.target.value)}
                    placeholder="例如：积木、儿歌、玩水"
                  />
                </Field>
              </div>
            </div>
          </Section>

          <Section title="二、发展表现（五大领域）" desc="写具体情境里看到的表现，不写分数或诊断；没观察过的可以留空。">
            {Object.keys(DOMAIN_ASPECTS).map((domain) => (
              <div key={domain} className="flex gap-3">
                <div className="w-14 shrink-0 pt-1.5 font-medium text-primary text-sm">{domain}</div>
                <div className="flex flex-1 flex-col gap-2">
                  {draft.domains[domain].map((item, index) => (
                    <div key={index} className="flex flex-col gap-1.5 rounded-lg bg-muted/40 p-2">
                      <div className="flex items-center gap-2">
                        <input
                          className={`${inputCls} !w-28 !py-1 text-xs`}
                          value={item.aspect}
                          onChange={(e) => setDomain(domain, index, { aspect: e.target.value })}
                        />
                        <select
                          className={`${inputCls} !w-auto !py-1 text-xs`}
                          value={item.status}
                          onChange={(e) => setDomain(domain, index, { status: e.target.value })}>
                          {STATUSES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                        {draft.domains[domain].length > 1 && (
                          <button
                            type="button"
                            aria-label="删除这一项"
                            onClick={() => removeAspect(domain, index)}
                            className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
                            <X size={13} />
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        className={`${inputCls} resize-y`}
                        value={item.observation}
                        data-testid={`tongban-child-form-domain-${domain}`}
                        placeholder={DOMAIN_HINTS[domain]}
                        onChange={(e) => setDomain(domain, index, { observation: e.target.value })}
                      />
                      {item.status === '在支持下表现' && (
                        <input
                          className={`${inputCls} text-xs`}
                          value={item.support}
                          placeholder="支持条件：例如老师先示范一次、给出两个选择"
                          onChange={(e) => setDomain(domain, index, { support: e.target.value })}
                        />
                      )}
                    </div>
                  ))}
                  <button type="button" className="self-start text-primary text-xs hover:underline" onClick={() => addAspect(domain)}>
                    <Plus size={12} className="mr-0.5 inline" />
                    再加一项观察
                  </button>
                </div>
              </div>
            ))}
          </Section>

          <Section title="三、兴趣与互动支持">
            <Field label="适合的沟通方式">
              <textarea rows={2} className={`${inputCls} resize-y`} value={draft.communication} onChange={(e) => set('communication', e.target.value)} placeholder="例如：蹲下来平视，用短句，留出回应时间" />
            </Field>
            <Field label="有效的支持方式">
              <textarea rows={2} className={`${inputCls} resize-y`} value={draft.support} onChange={(e) => set('support', e.target.value)} placeholder="例如：先示范再邀请，用图片卡提示下一步" />
            </Field>
            <Field label="参与特点">
              <textarea rows={2} className={`${inputCls} resize-y`} value={draft.engagement} onChange={(e) => set('engagement', e.target.value)} placeholder="例如：喜欢先在旁边看，熟悉后会主动加入" />
            </Field>
          </Section>

          <Section title="四、拟议支持方向" desc="每行一条，作为老师后续讨论的参考。">
            <textarea rows={2} className={`${inputCls} resize-y`} value={draft.goals} data-testid="tongban-child-form-goals" onChange={(e) => set('goals', e.target.value)} placeholder={'例如：支持和同伴轮流使用玩具\n鼓励用词语表达需要'} />
          </Section>

          <Section title="五、活动约束与照护要求" desc="不清楚可以留空，系统会标记为“未知，需向照护者确认”。">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              <Field label="过敏信息">
                <input className={inputCls} value={draft.allergy} data-testid="tongban-child-form-allergy" onChange={(e) => set('allergy', e.target.value)} placeholder="例如：花生过敏" />
              </Field>
              <Field label="活动限制">
                <input className={inputCls} value={draft.restrictions} onChange={(e) => set('restrictions', e.target.value)} placeholder="例如：避免剧烈跑跳" />
              </Field>
              <Field label="其他照护要求">
                <input className={inputCls} value={draft.otherCare} onChange={(e) => set('otherCare', e.target.value)} placeholder="例如：午睡需要安抚巾" />
              </Field>
            </div>
          </Section>

          <Section title="六、最近状态与观察">
            <Field label="最近一次记录的状态">
              <textarea rows={2} className={`${inputCls} resize-y`} value={draft.latestStatus} onChange={(e) => set('latestStatus', e.target.value)} placeholder="例如：这周入园分离时哭闹减少，能在老师陪伴下吃完早餐" />
            </Field>
            <Field label={child ? '追加一条观察摘录' : '观察摘录'} hint="可不填，会带上今天的日期">
              <textarea rows={2} className={`${inputCls} resize-y`} value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="例如：户外活动时主动捡树叶给老师看" />
            </Field>
          </Section>
        </div>

        {error && <div className="text-destructive text-xs" data-testid="tongban-child-form-error">{error}</div>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            取消
          </Button>
          <Button onClick={() => void submit()} disabled={saving} data-testid="tongban-child-form-save">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {child ? '保存修改' : '保存并建立资料页'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ChildFormDialog
