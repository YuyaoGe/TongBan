import { ipcApi } from '@renderer/ipc'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import type { TongbanChildConversation, TongbanFeedbackRecord } from '@shared/ipc/schemas/tongban'
import { TONGBAN_AGENT_ID } from '@shared/tongban/agent'
import { ClipboardPen, FolderHeart, MessageCircleHeart, MessagesSquare, ListChecks, Pencil, Play, ShieldAlert, Sparkles, Trash2, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { ChildAvatar } from '@renderer/components/tongban/ChildFocusBar'
import { ChildFilterBar, useChildFilter } from '@renderer/components/tongban/ChildPicker'
import { currentAge, findChild, refreshCustomChildren, TONGBAN_CHILDREN, type TongbanChild, useTongbanChildren } from '@renderer/components/tongban/children'
import { ChildBatchEditDialog } from '@renderer/components/tongban/ChildBatchEditDialog'
import { ChildFormDialog } from '@renderer/components/tongban/ChildFormDialog'
import { ChildImportDialog } from '@renderer/components/tongban/ChildImportDialog'
import { coursesForAge, type TongbanCourse } from '@renderer/components/tongban/courses'
import { askAboutChild } from '@renderer/components/tongban/pendingChild'
import { FeedbackDialog } from '@renderer/components/tongban/FeedbackDialog'
import { MemoryPanel } from '@renderer/components/tongban/MemoryPanel'

const DOMAIN_ORDER = ['语言', '认知', '感统', '运动', '社会情绪']

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function statusTone(status?: string): string {
  if (!status) return 'text-muted-foreground'
  if (status.startsWith('尚未')) return 'text-muted-foreground'
  if (status.includes('支持下')) return 'text-[#8a4b12]'
  return 'text-primary'
}

function FeedbackTimeline({
  records,
  onDelete
}: {
  records: TongbanFeedbackRecord[]
  onDelete: (record: TongbanFeedbackRecord) => void
}) {
  if (records.length === 0) {
    return <div className="py-4 text-muted-foreground text-sm">还没有记录过活动反馈。点右上角“记录反馈”开始。</div>
  }
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {records.map((record) => (
        <li key={record.id} className="rounded-xl border border-border-subtle bg-background p-3" data-testid="tongban-feedback-item">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-foreground text-sm">{record.activity || '活动反馈'}</span>
            <span className="text-muted-foreground">{formatTime(record.createdAt)}</span>
            {[record.completion, record.acceptance, record.mood].filter(Boolean).map((tag) => (
              <span key={tag} className="tb-chip">
                {tag}
              </span>
            ))}
            <button
              type="button"
              aria-label="删除这条反馈"
              onClick={() => onDelete(record)}
              className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
              <Trash2 size={13} />
            </button>
          </div>
          {record.text && <p className="m-0 mt-1.5 whitespace-pre-wrap text-foreground text-sm leading-6">{record.text}</p>}
          {record.visualNotes && (
            <details className="mt-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs leading-5">
              <summary className="cursor-pointer text-muted-foreground">画面观察（视觉模型自动识别，供参考）</summary>
              <p className="m-0 mt-1 whitespace-pre-wrap text-foreground">{record.visualNotes}</p>
            </details>
          )}
          {record.media.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {record.media.map((media) => (
                <button
                  key={media.file}
                  type="button"
                  title={`打开 ${media.name}`}
                  onClick={() =>
                    void ipcApi
                      .request('tongban.feedback.open_media', { path: media.path })
                      .catch((error) => toast.error((error as Error).message))
                  }
                  className="relative size-20 overflow-hidden rounded-lg bg-muted">
                  {media.thumb ? (
                    <img src={media.thumb} alt={media.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-muted-foreground text-xs">{media.name}</span>
                  )}
                  {media.kind === 'video' && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                      <Play size={18} fill="currentColor" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </li>
      ))}
    </ol>
  )
}

type DetailTab = 'overview' | 'growth' | 'memory' | 'feedback' | 'conversations' | 'materials'

function InfoRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="text-sm leading-6">
      <span className="text-muted-foreground">{label}：</span>
      <span className="text-foreground">{value || '—'}</span>
    </div>
  )
}

function CourseCard({ course }: { course: TongbanCourse }) {
  return (
    <details className="rounded-xl border border-border-subtle bg-background px-3 py-2" data-testid="tongban-course-card">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-foreground">{course.title}</span>
        <span className="text-muted-foreground text-xs">
          {course.id} · {course.age[0]}–{course.age[1]} 月龄 · {course.minutes} 分钟 · {course.place}
        </span>
        {course.domains.map((d) => (
          <span key={d} className="tb-chip text-[11px]">
            {d}
          </span>
        ))}
      </summary>
      <div className="mt-2 space-y-1.5 text-sm leading-6">
        <InfoRow label="材料" value={course.materials} />
        <InfoRow label="目标" value={course.goals.join('；')} />
        <div>
          <span className="text-muted-foreground">步骤：</span>
          <ol className="m-0 mt-0.5 pl-5">
            {course.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <InfoRow label="观察要点" value={course.observe.join('；')} />
        <InfoRow label="安全提示" value={course.safety.join('；')} />
        <InfoRow label="降低难度" value={course.easier} />
        <InfoRow label="提高难度" value={course.harder} />
      </div>
    </details>
  )
}

function ChildDetail({ child, onDeleted }: { child: TongbanChild; onDeleted: () => void }) {
  const [tab, setTab] = useState<DetailTab>('overview')
  const [editOpen, setEditOpen] = useState(false)
  const [records, setRecords] = useState<TongbanFeedbackRecord[]>([])
  const [conversations, setConversations] = useState<TongbanChildConversation[]>([])
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const age = currentAge(child)

  const reload = useCallback(() => {
    void ipcApi
      .request('tongban.feedback.list', { childId: child.id })
      .then(setRecords)
      .catch((error) => toast.error(`读取反馈失败：${(error as Error).message}`))
    void ipcApi
      .request('tongban.child.conversations', { childId: child.id, childName: child.name })
      .then(setConversations)
      .catch(() => setConversations([]))
  }, [child.id, child.name])
  useEffect(reload, [reload])

  const remove = async (record: TongbanFeedbackRecord) => {
    if (!window.confirm(`删除 ${formatTime(record.createdAt)} 的这条反馈？照片和视频也会一起删除。`)) return
    await ipcApi.request('tongban.feedback.delete', { childId: child.id, recordId: record.id })
    reload()
  }

  const removeChild = async () => {
    if (!window.confirm(`删除 ${child.name} 的资料？资料页和“幼儿档案”里的内容会一起删除（已记录的活动反馈保留在本机）。`)) return
    try {
      await ipcApi.request('tongban.child.delete', { childId: child.id })
      await refreshCustomChildren()
      toast.success(`已删除 ${child.name}`)
      onDeleted()
    } catch (error) {
      toast.error((error as Error).message)
    }
  }

  const domains = DOMAIN_ORDER.filter((d) => child.domains?.[d]?.length)
  const courses = useMemo(() => coursesForAge(age.months), [age.months])
  const latest = records[0]
  const allergyUnknown = !child.allergy || child.allergy.startsWith('未知')

  const tabs: Array<[DetailTab, string]> = [
    ['overview', '概览'],
    ['growth', '成长观察'],
    ['memory', '成长记忆'],
    ['feedback', `活动反馈（${records.length}）`],
    ['conversations', `咨询记录（${conversations.length}）`],
    ['materials', '相关资料']
  ]

  return (
    <div className="flex flex-col gap-4" data-testid="tongban-child-detail">
      {/* 头部：头像 + 基本信息 + 操作 */}
      <div className="tb-child-card flex items-center gap-4">
        <ChildAvatar child={child} size={76} ring />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-semibold text-foreground text-xl">{child.name}</span>
            <span className="text-foreground">{age.text}</span>
            <span className="text-muted-foreground text-xs">
              编号 {child.no} · {child.setting}
              {child.className ? ` · ${child.className}` : ''}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            {child.interests.map((interest) => (
              <span key={interest} className="tb-chip">
                {interest}
              </span>
            ))}
          </div>
          <div className="mt-1 text-muted-foreground text-xs">
            语言环境：{child.languageEnv || '—'} · 年龄基准日 {child.baselineDate}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5">
          <button
            type="button"
            className="tb-chip-btn tb-chip-btn--accent"
            data-testid="tongban-detail-ask"
            onClick={() => {
              askAboutChild(child.id)
              openRoute('/app/agents')
            }}>
            <MessageCircleHeart size={12} className="mr-1" />
            就 TA 提问
          </button>
          <button
            type="button"
            className="tb-chip-btn"
            data-testid="tongban-detail-feedback"
            onClick={() => setFeedbackOpen(true)}>
            <ClipboardPen size={12} className="mr-1" />
            记录反馈
          </button>
          {child.custom && (
            <div className="flex gap-1">
              <button type="button" className="tb-chip-btn flex-1" data-testid="tongban-detail-edit" onClick={() => setEditOpen(true)}>
                <Pencil size={12} className="mr-1" />
                编辑
              </button>
              <button
                type="button"
                className="tb-chip-btn"
                aria-label="删除这个孩子"
                data-testid="tongban-detail-delete"
                onClick={() => void removeChild()}>
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 标签页 */}
      <div className="flex flex-wrap gap-1 border-border-subtle border-b" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`tongban-tab-${id}`}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm transition-colors ${tab === id ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <section className="tb-panel md:col-span-2">
            <h3 className="m-0 mb-1.5 flex items-center gap-1.5 font-medium text-foreground text-sm">
              <ShieldAlert size={14} className="text-[var(--tb-apricot-400)]" />
              照护提醒
            </h3>
            <InfoRow label="过敏信息" value={child.allergy} />
            <InfoRow label="活动限制" value={child.restrictions} />
            <InfoRow label="其他照护" value={child.otherCare} />
            {allergyUnknown && (
              <div className="mt-1 text-[#8a4b12] text-xs">过敏信息未知：用食物、颜料、植物等材料前，请先向照护者确认。</div>
            )}
          </section>
          <section className="tb-panel">
            <h3 className="m-0 mb-1.5 font-medium text-foreground text-sm">支持方向（待老师确认）</h3>
            {child.goals.length ? (
              <ul className="m-0 pl-5 text-sm leading-6">
                {child.goals.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
            ) : (
              <div className="text-muted-foreground text-sm">—</div>
            )}
          </section>
          <section className="tb-panel">
            <h3 className="m-0 mb-1.5 font-medium text-foreground text-sm">最近状态</h3>
            <div className="text-sm leading-6">{child.latestStatus || '—'}</div>
            <div className="text-muted-foreground text-xs">记录于 {child.latestStatusAt || '—'}</div>
            {latest && (
              <button
                type="button"
                onClick={() => setTab('feedback')}
                className="mt-2 block w-full rounded-lg bg-muted/60 px-2.5 py-1.5 text-left text-xs leading-5 hover:bg-muted">
                最近一次反馈：{formatTime(latest.createdAt)} · {latest.activity || '活动'} ·{' '}
                {[latest.completion, latest.acceptance, latest.mood].filter(Boolean).join(' / ')}
              </button>
            )}
          </section>
          <section className="tb-panel md:col-span-2">
            <h3 className="m-0 mb-1.5 font-medium text-foreground text-sm">怎么和 TA 互动</h3>
            <InfoRow label="适合的沟通方式" value={child.communication} />
            <InfoRow label="有效支持方式" value={child.support} />
            <InfoRow label="参与特点" value={child.engagement} />
          </section>
        </div>
      )}

      {tab === 'growth' && (
        <>
          <section className="tb-panel">
            <h3 className="m-0 mb-1 font-medium text-foreground text-sm">五大领域观察</h3>
            <p className="m-0 mb-2 text-muted-foreground text-xs">情境化的观察记录，不是能力分数或诊断。</p>
            <div className="flex flex-col gap-2.5">
              {domains.map((domain) => (
                <div key={domain} className="flex gap-3">
                  <div className="w-16 shrink-0 font-medium text-primary text-sm">{domain}</div>
                  <ul className="m-0 flex flex-1 list-none flex-col gap-1 p-0">
                    {child.domains[domain].map((item) => (
                      <li key={item.aspect + item.observation} className="text-sm leading-6">
                        <span className="text-muted-foreground">{item.aspect}：</span>
                        <span className="text-foreground">{item.observation}</span>
                        {item.status && <div className={`text-xs ${statusTone(item.status)}`}>{item.status}</div>}
                        {item.support && <div className="text-muted-foreground text-xs">支持条件：{item.support}</div>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
          {child.notes?.length > 0 && (
            <section className="tb-panel">
              <h3 className="m-0 mb-2 font-medium text-foreground text-sm">观察与反馈摘录</h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm leading-6">
                {child.notes.map((note) => (
                  <li key={note.date + note.type + note.text.slice(0, 8)}>
                    <span className="text-muted-foreground">
                      {note.date} · {note.type}：
                    </span>
                    {note.text}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {tab === 'memory' && <MemoryPanel childId={child.id} childName={child.name} />}

      {tab === 'feedback' && (
        <section className="tb-panel">
          <div className="mb-2 flex items-center">
            <h3 className="m-0 font-medium text-foreground text-sm">活动反馈记录</h3>
            <button type="button" className="tb-chip-btn ml-auto" onClick={() => setFeedbackOpen(true)}>
              <ClipboardPen size={12} className="mr-1" />
              记录反馈
            </button>
          </div>
          <FeedbackTimeline records={records} onDelete={(r) => void remove(r)} />
        </section>
      )}

      {tab === 'conversations' && (
        <section className="tb-panel">
          <h3 className="m-0 mb-2 font-medium text-foreground text-sm">提到 {child.name} 的咨询</h3>
          {conversations.length === 0 ? (
            <div className="py-4 text-muted-foreground text-sm">还没有关于 TA 的咨询。点右上角“就 TA 提问”开始。</div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {conversations.map((c) => (
                <li key={c.sessionId}>
                  <button
                    type="button"
                    data-testid="tongban-child-conversation"
                    onClick={() => openRoute('/app/agents', { agentId: TONGBAN_AGENT_ID, sessionId: c.sessionId })}
                    className="w-full rounded-xl border border-border-subtle bg-background px-3 py-2 text-left hover:border-primary">
                    <div className="flex items-center gap-2 text-sm">
                      <MessagesSquare size={14} className="shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{c.title}</span>
                      <span className="shrink-0 text-muted-foreground text-xs">{formatTime(c.lastActivityAt)}</span>
                    </div>
                    {c.snippet && <div className="mt-0.5 line-clamp-2 text-muted-foreground text-xs leading-5">{c.snippet}</div>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'materials' && (
        <>
          <section className="tb-panel">
            <h3 className="m-0 mb-1 font-medium text-foreground text-sm">适合 {age.text} 的课程活动</h3>
            <p className="m-0 mb-2 text-muted-foreground text-xs">来自课程资源库，按当前月龄匹配；点开看步骤和观察要点。</p>
            {courses.fit.length === 0 && courses.near.length === 0 ? (
              <div className="py-2 text-muted-foreground text-sm">
                课程资源库暂时没有这个年龄段的活动卡片（目前覆盖 6–36 月龄），可以直接向育儿助手提问。
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {courses.fit.map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
                {courses.near.length > 0 && (
                  <div className="pt-1 text-muted-foreground text-xs">月龄相近，可适当调整难度：</div>
                )}
                {courses.near.map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            )}
          </section>
          <section className="tb-panel">
            <details>
              <summary className="cursor-pointer font-medium text-foreground text-sm">{child.custom ? '完整画像资料（按画像格式生成，与幼儿档案一致）' : '原始画像资料（资料.txt）'}</summary>
              <pre className="mt-2 max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-lg bg-muted/60 p-3 font-sans text-xs leading-5">
                {child.rawText}
              </pre>
            </details>
          </section>
        </>
      )}

      <FeedbackDialog open={feedbackOpen} child={child} onOpenChange={setFeedbackOpen} onSaved={reload} />
      {child.custom && <ChildFormDialog open={editOpen} child={child} onOpenChange={setEditOpen} />}
    </div>
  )
}

/** 童伴“幼儿档案”页：左侧头像列表（搜索/筛选），右侧是选中孩子的资料页（概览/成长观察/活动反馈/咨询记录/相关资料）。 */
export default function ChildrenPage({ childId, onChildChange }: { childId?: string; onChildChange: (id?: string) => void }) {
  const filter = useChildFilter()
  const { version } = useTongbanChildren()
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [batchEditOpen, setBatchEditOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selected = useMemo(() => findChild(childId) ?? TONGBAN_CHILDREN[0], [childId, version])
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    void ipcApi
      .request('tongban.feedback.list', {})
      .then((all) => {
        const map: Record<string, number> = {}
        for (const r of all) map[r.childId] = (map[r.childId] ?? 0) + 1
        setCounts(map)
      })
      .catch(() => {})
  }, [childId])

  // 列表变化后去掉已不存在的勾选
  useEffect(() => {
    setChecked((s) => new Set([...s].filter((id) => TONGBAN_CHILDREN.some((c) => c.id === id && c.custom))))
  }, [version])

  const visibleCustom = filter.children.filter((c) => c.custom)
  const checkedChildren = TONGBAN_CHILDREN.filter((c) => checked.has(c.id))
  const toggle = (id: string) =>
    setChecked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const batchDelete = async () => {
    if (!checkedChildren.length) return
    if (
      !window.confirm(
        `删除这 ${checkedChildren.length} 个孩子？\n${checkedChildren.map((c) => c.name).join('、')}\n\n资料页和“幼儿档案”里的内容会一起删除（已记录的活动反馈保留在本机）。`
      )
    )
      return
    const { deleted, failed } = await ipcApi.request('tongban.child.delete_many', { ids: checkedChildren.map((c) => c.id) })
    await refreshCustomChildren()
    if (deleted.length) toast.success(`已删除 ${deleted.length} 个孩子`)
    if (failed.length) toast.error(`${failed.length} 个没删掉：${failed.map((f) => f.error).join('；')}`)
    setChecked(new Set())
    if (selected && deleted.includes(selected.id)) onChildChange(undefined)
  }

  return (
    <div className="flex h-full min-h-0 w-full" data-testid="tongban-children-page">
      <aside className="flex w-[320px] shrink-0 flex-col gap-2.5 border-border-subtle border-r p-3">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <FolderHeart size={16} className="text-primary" />
          幼儿档案
          <span className="text-muted-foreground text-xs">共 {TONGBAN_CHILDREN.length} 人</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="tb-chip-btn tb-chip-btn--accent" data-testid="tongban-add-child" onClick={() => setCreateOpen(true)}>
            <UserPlus size={12} className="mr-1" />
            新增孩子
          </button>
          <button type="button" className="tb-chip-btn" data-testid="tongban-import-children" onClick={() => setImportOpen(true)}>
            <Sparkles size={12} className="mr-1" />
            AI 批量导入
          </button>
          <button
            type="button"
            className={`tb-chip-btn ${batchMode ? '!border-primary !bg-primary/10' : ''}`}
            data-testid="tongban-batch-mode"
            onClick={() => {
              setBatchMode((v) => !v)
              setChecked(new Set())
            }}>
            <ListChecks size={12} className="mr-1" />
            {batchMode ? '退出批量' : '批量管理'}
          </button>
        </div>
        {batchMode && (
          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-2 text-xs" data-testid="tongban-batch-bar">
            <div className="flex items-center gap-2">
              <span className="text-foreground">已选 {checkedChildren.length} 个</span>
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() =>
                  setChecked((s) =>
                    visibleCustom.every((c) => s.has(c.id)) ? new Set() : new Set([...s, ...visibleCustom.map((c) => c.id)])
                  )
                }>
                {visibleCustom.length && visibleCustom.every((c) => checked.has(c.id)) ? '取消全选' : `全选新增的（${visibleCustom.length}）`}
              </button>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!checkedChildren.length}
                className="tb-chip-btn disabled:opacity-50"
                data-testid="tongban-batch-edit-open"
                onClick={() => setBatchEditOpen(true)}>
                <Pencil size={12} className="mr-1" />
                批量修改
              </button>
              <button
                type="button"
                disabled={!checkedChildren.length}
                className="tb-chip-btn !text-destructive disabled:opacity-50"
                data-testid="tongban-batch-delete"
                onClick={() => void batchDelete()}>
                <Trash2 size={12} className="mr-1" />
                批量删除
              </button>
            </div>
            <span className="text-muted-foreground">内置的 30 个示例孩子只读，只能勾选老师新增的孩子。</span>
          </div>
        )}
        <ChildFilterBar {...filter} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {filter.children.map((child) => (
              <li key={child.id} className="flex items-center gap-1">
                {batchMode && (
                  <input
                    type="checkbox"
                    aria-label={`选择${child.name}`}
                    data-testid={`tongban-check-${child.id}`}
                    disabled={!child.custom}
                    checked={checked.has(child.id)}
                    onChange={() => toggle(child.id)}
                    className="ml-1 shrink-0 disabled:opacity-30"
                  />
                )}
                <button
                  type="button"
                  onClick={() => (batchMode && child.custom ? toggle(child.id) : onChildChange(child.id))}
                  data-testid={`tongban-archive-${child.id}`}
                  className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${selected?.id === child.id && !batchMode ? 'bg-primary/12' : 'hover:bg-muted'}`}>
                  <ChildAvatar child={child} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-foreground text-sm">{child.name}</span>
                    <span className="block truncate text-muted-foreground text-xs">
                      {child.no} · {child.interests.join('、')}
                    </span>
                  </span>
                  {child.custom ? <span className="rounded-full bg-primary/12 px-1.5 text-[11px] text-primary">新增</span> : null}
                  {counts[child.id] ? <span className="tb-chip text-[11px]">{counts[child.id]} 条反馈</span> : null}
                </button>
              </li>
            ))}
            {filter.children.length === 0 && <li className="py-6 text-center text-muted-foreground text-sm">没有找到</li>}
          </ul>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-3xl">{selected && <ChildDetail key={selected.id} child={selected} onDeleted={() => onChildChange(undefined)} />}</div>
      </main>
      <ChildFormDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={(child) => onChildChange(child.id)} />
      <ChildImportDialog open={importOpen} onOpenChange={setImportOpen} onDone={(id) => id && onChildChange(id)} />
      <ChildBatchEditDialog open={batchEditOpen} children={checkedChildren} onOpenChange={setBatchEditOpen} />
    </div>
  )
}
