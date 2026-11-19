import { ipcApi } from '@renderer/ipc'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import type { TongbanFeedbackRecord } from '@shared/ipc/schemas/tongban'
import { ClipboardPen, FolderHeart, MessageCircleHeart, Play, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { ChildAvatar, ChildProfileCard } from '@renderer/components/tongban/ChildFocusBar'
import { ChildFilterBar, useChildFilter } from '@renderer/components/tongban/ChildPicker'
import { findChild, TONGBAN_CHILDREN, type TongbanChild } from '@renderer/components/tongban/children'
import { FeedbackDialog } from '@renderer/components/tongban/FeedbackDialog'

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

function ChildDetail({ child }: { child: TongbanChild }) {
  const [records, setRecords] = useState<TongbanFeedbackRecord[]>([])
  const [feedbackOpen, setFeedbackOpen] = useState(false)

  const reload = useCallback(() => {
    void ipcApi
      .request('tongban.feedback.list', { childId: child.id })
      .then(setRecords)
      .catch((error) => toast.error(`读取反馈失败：${(error as Error).message}`))
  }, [child.id])
  useEffect(reload, [reload])

  const remove = async (record: TongbanFeedbackRecord) => {
    if (!window.confirm(`删除 ${formatTime(record.createdAt)} 的这条反馈？照片和视频也会一起删除。`)) return
    await ipcApi.request('tongban.feedback.delete', { childId: child.id, recordId: record.id })
    reload()
  }

  const domains = DOMAIN_ORDER.filter((d) => child.domains?.[d]?.length)

  return (
    <div className="flex flex-col gap-4" data-testid="tongban-child-detail">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <ChildProfileCard child={child} />
        </div>
        <div className="flex shrink-0 flex-col gap-1.5">
          <button
            type="button"
            className="tb-chip-btn tb-chip-btn--accent"
            data-testid="tongban-detail-feedback"
            onClick={() => setFeedbackOpen(true)}>
            <ClipboardPen size={12} className="mr-1" />
            记录反馈
          </button>
          <button
            type="button"
            className="tb-chip-btn"
            onClick={() => openRoute('/app/agents')}
            title="回到师幼互动，在欢迎页选中 TA 写需求">
            <MessageCircleHeart size={12} className="mr-1" />
            去咨询
          </button>
        </div>
      </div>

      <section className="tb-panel">
        <h3 className="m-0 mb-2 font-medium text-foreground text-sm">活动反馈记录（{records.length}）</h3>
        <FeedbackTimeline records={records} onDelete={(r) => void remove(r)} />
      </section>

      <section className="tb-panel">
        <h3 className="m-0 mb-2 font-medium text-foreground text-sm">五大领域观察</h3>
        <p className="m-0 mb-2 text-muted-foreground text-xs">情境化的模拟观察，不是能力分数或诊断。</p>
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

      <section className="tb-panel grid grid-cols-1 gap-2 text-sm leading-6 md:grid-cols-2">
        <div>
          <span className="text-muted-foreground">语言环境：</span>
          {child.languageEnv || '—'}
        </div>
        <div>
          <span className="text-muted-foreground">适合的沟通方式：</span>
          {child.communication || '—'}
        </div>
        <div>
          <span className="text-muted-foreground">有效支持方式：</span>
          {child.support || '—'}
        </div>
        <div>
          <span className="text-muted-foreground">参与特点：</span>
          {child.engagement || '—'}
        </div>
        <div>
          <span className="text-muted-foreground">过敏信息：</span>
          {child.allergy || '—'}
        </div>
        <div>
          <span className="text-muted-foreground">活动限制：</span>
          {child.restrictions || '—'}
        </div>
        <div className="md:col-span-2">
          <span className="text-muted-foreground">最近记录的状态（{child.latestStatusAt || '—'}）：</span>
          {child.latestStatus || '—'}
        </div>
      </section>

      {child.notes?.length > 0 && (
        <section className="tb-panel">
          <h3 className="m-0 mb-2 font-medium text-foreground text-sm">交付资料中的观察摘录</h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm leading-6">
            {child.notes.map((note) => (
              <li key={note.date + note.type}>
                <span className="text-muted-foreground">
                  {note.date} · {note.type}：
                </span>
                {note.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <FeedbackDialog open={feedbackOpen} child={child} onOpenChange={setFeedbackOpen} onSaved={reload} />
    </div>
  )
}

/** 童伴“幼儿档案”页：左侧头像列表（搜索/筛选），右侧完整档案与反馈时间线。 */
export default function ChildrenPage({ childId, onChildChange }: { childId?: string; onChildChange: (id?: string) => void }) {
  const filter = useChildFilter()
  const selected = useMemo(() => findChild(childId) ?? TONGBAN_CHILDREN[0], [childId])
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

  return (
    <div className="flex h-full min-h-0 w-full" data-testid="tongban-children-page">
      <aside className="flex w-[300px] shrink-0 flex-col gap-2.5 border-border-subtle border-r p-3">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <FolderHeart size={16} className="text-primary" />
          幼儿档案
          <span className="text-muted-foreground text-xs">共 {TONGBAN_CHILDREN.length} 人</span>
        </div>
        <ChildFilterBar {...filter} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {filter.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  onClick={() => onChildChange(child.id)}
                  data-testid={`tongban-archive-${child.id}`}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${selected?.id === child.id ? 'bg-primary/12' : 'hover:bg-muted'}`}>
                  <ChildAvatar child={child} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-foreground text-sm">{child.name}</span>
                    <span className="block truncate text-muted-foreground text-xs">
                      {child.no} · {child.interests.join('、')}
                    </span>
                  </span>
                  {counts[child.id] ? <span className="tb-chip text-[11px]">{counts[child.id]} 条反馈</span> : null}
                </button>
              </li>
            ))}
            {filter.children.length === 0 && <li className="py-6 text-center text-muted-foreground text-sm">没有找到</li>}
          </ul>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-3xl">{selected && <ChildDetail key={selected.id} child={selected} />}</div>
      </main>
    </div>
  )
}

