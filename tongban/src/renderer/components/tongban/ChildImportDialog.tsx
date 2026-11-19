import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { TongbanImportDraft } from '@shared/ipc/schemas/tongban'
import { AlertTriangle, ChevronDown, ChevronRight, FileText, FolderOpen, ImageIcon, Loader2, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { BUILTIN_CHILDREN, refreshCustomChildren, TONGBAN_CHILDREN } from './children'

type Mode = 'text' | 'dir'
type Step = 'source' | 'working' | 'preview' | 'saving'

const errText = (e: unknown) =>
  (e as Error).message.replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Error:\s*/, '')

/** 按当前名字重新判断：新增 / 更新已新增的同名孩子 / 与内置孩子重名 / 缺信息。 */
function classify(d: TongbanImportDraft): TongbanImportDraft {
  if (d.key.startsWith('err-')) return d
  const name = d.input.name.trim()
  if (!name) return { ...d, action: 'invalid', message: '缺少名字', existingId: undefined }
  if (BUILTIN_CHILDREN.some((c) => c.name === name))
    return { ...d, action: 'conflict', message: '与内置示例孩子重名，请改个名字', existingId: undefined }
  const custom = TONGBAN_CHILDREN.find((c) => c.custom && c.name === name)
  if (custom) return { ...d, action: 'update', message: `将合并进已有的 ${name}（${custom.id}）`, existingId: custom.id }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.input.birthDate))
    return { ...d, action: 'invalid', message: '资料里没有出生日期或年龄，请补上', existingId: undefined }
  return { ...d, action: 'create', message: undefined, existingId: undefined }
}

const ACTION_LABEL: Record<TongbanImportDraft['action'], [string, string]> = {
  create: ['新增', 'bg-primary/12 text-primary'],
  update: ['更新', 'bg-[var(--tb-apricot-100)] text-[#8a4b12]'],
  conflict: ['重名', 'bg-destructive/10 text-destructive'],
  invalid: ['待补充', 'bg-muted text-muted-foreground']
}

function DraftSummary({ d }: { d: TongbanImportDraft }) {
  const domainCount = Object.values(d.input.domains).reduce((n, items) => n + items.length, 0)
  const rows: Array<[string, string]> = [
    ['场景', [d.input.setting, d.input.className].filter(Boolean).join(' · ')],
    ['语言环境', d.input.languageEnv],
    ['兴趣', d.input.interests.join('、')],
    [
      '发展观察',
      domainCount
        ? Object.entries(d.input.domains)
            .filter(([, v]) => v.length)
            .map(([k, v]) => `${k}：${v.map((i) => i.observation).join('；')}`)
            .join('\n')
        : ''
    ],
    ['沟通方式', d.input.communication],
    ['支持方式', d.input.support],
    ['参与特点', d.input.engagement],
    ['支持方向', d.input.goals.join('；')],
    ['过敏', d.input.allergy],
    ['活动限制', d.input.restrictions],
    ['其他照护', d.input.otherCare],
    ['最近状态', d.input.latestStatus],
    ['观察摘录', (d.input.extraNotes ?? []).map((n) => `${n.date ? `${n.date} ` : ''}${n.type}：${n.text}`).join('\n')]
  ]
  return (
    <div className="mt-2 grid grid-cols-[72px_1fr] gap-x-2 gap-y-1 rounded-lg bg-muted/40 p-2.5 text-xs leading-5">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <div className="text-muted-foreground">{k}</div>
          <div className={`whitespace-pre-wrap ${v ? 'text-foreground' : 'text-muted-foreground'}`}>{v || '—（资料里没有，保存后标为未填写/未知）'}</div>
        </div>
      ))}
      <div className="text-muted-foreground">来源</div>
      <div className="text-muted-foreground">
        {d.sources.join('、')}
        {d.avatarFrom ? ` · 头像：${d.avatarFrom}` : ' · 未匹配到头像'}
      </div>
    </div>
  )
}

/**
 * AI 批量导入：粘贴一段杂乱文字 / 选文件，或直接选一个目录，
 * 由 AI 按幼儿画像的固定格式整理成一个个孩子，预览确认后批量保存（含头像匹配、同名合并更新）。
 */
export function ChildImportDialog({
  open,
  onOpenChange,
  onDone
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone?: (firstId?: string) => void
}) {
  const [mode, setMode] = useState<Mode>('text')
  const [step, setStep] = useState<Step>('source')
  const [text, setText] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [dir, setDir] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<TongbanImportDraft[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!open) return
    setStep('source')
    setDrafts([])
    setError('')
  }, [open])

  useEffect(() => {
    if (step !== 'working') return
    setElapsed(0)
    const t = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [step])

  const run = async () => {
    setError('')
    setStep('working')
    try {
      const raw =
        mode === 'dir'
          ? await ipcApi.request('tongban.child.import_dir', { dir: dir! })
          : await ipcApi.request('tongban.child.import_text', { text, files })
      await refreshCustomChildren()
      const list = raw.map(classify)
      if (!list.length) throw new Error('AI 没有从资料里找到孩子的信息，请检查内容是否包含孩子名字')
      setDrafts(list)
      setPicked(new Set(list.filter((d) => d.action === 'create' || d.action === 'update').map((d) => d.key)))
      setStep('preview')
    } catch (e) {
      setError(errText(e))
      setStep('source')
    }
  }

  const edit = (key: string, patch: Partial<TongbanImportDraft['input']>) =>
    setDrafts((list) =>
      list.map((d) => {
        if (d.key !== key) return d
        const next = classify({ ...d, input: { ...d.input, ...patch } })
        setPicked((s) => {
          const n = new Set(s)
          if (next.action === 'create' || next.action === 'update') n.add(key)
          else n.delete(key)
          return n
        })
        return next
      })
    )

  const selected = useMemo(() => drafts.filter((d) => picked.has(d.key)), [drafts, picked])
  const counts = useMemo(() => {
    const c = { create: 0, update: 0, conflict: 0, invalid: 0 }
    for (const d of drafts) c[d.action]++
    return c
  }, [drafts])

  const save = async () => {
    setStep('saving')
    try {
      const { saved, failed } = await ipcApi.request('tongban.child.import_save', {
        drafts: selected,
        builtin: BUILTIN_CHILDREN.map((c) => ({ id: c.id, name: c.name }))
      })
      await refreshCustomChildren()
      const created = saved.filter((s) => s.action === 'create').length
      const updated = saved.length - created
      if (failed.length) {
        toast.error(`有 ${failed.length} 个没保存：${failed.map((f) => `${f.name}（${f.error}）`).join('；')}`)
        const failedKeys = new Set(failed.map((f) => f.key))
        setDrafts((list) => list.filter((d) => failedKeys.has(d.key)).map((d) => ({ ...d, action: 'invalid', message: failed.find((f) => f.key === d.key)?.error })))
        setPicked(new Set())
        setStep('preview')
      } else {
        onOpenChange(false)
      }
      if (saved.length) {
        toast.success(`已新增 ${created} 个、更新 ${updated} 个孩子，资料页与幼儿档案已同步`)
        onDone?.(saved[0]?.id)
      }
    } catch (e) {
      setError(errText(e))
      setStep('preview')
    }
  }

  const canRun = mode === 'dir' ? !!dir : !!text.trim() || files.length > 0

  return (
    <Dialog open={open} onOpenChange={(v) => step !== 'working' && step !== 'saving' && onOpenChange(v)}>
      <DialogContent className="w-[min(880px,94vw)] max-w-none sm:max-w-none" data-testid="tongban-import-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles size={16} className="text-primary" />
            AI 批量导入孩子
          </DialogTitle>
          <DialogDescription>
            把登记表、观察笔记、聊天记录等任意格式的资料交给 AI，它会按幼儿画像的固定格式逐个整理；你确认后再保存。原文没写的内容不会被编造。
          </DialogDescription>
        </DialogHeader>

        {(step === 'source' || step === 'working') && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
              {(
                [
                  ['text', '粘贴文字 / 选择文件', FileText],
                  ['dir', '读取整个文件夹', FolderOpen]
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  disabled={step === 'working'}
                  data-testid={`tongban-import-mode-${id}`}
                  onClick={() => setMode(id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 ${mode === id ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground'}`}>
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>

            {mode === 'text' ? (
              <>
                <textarea
                  rows={9}
                  value={text}
                  disabled={step === 'working'}
                  data-testid="tongban-import-text"
                  onChange={(e) => setText(e.target.value)}
                  className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm leading-6 outline-none focus:border-primary"
                  placeholder={
                    '把资料直接粘贴进来，一段里有好几个孩子也没关系，例如：\n\n朵朵，2024年3月生，托小一班，喜欢小汽车和玩沙，对芒果过敏。午睡要抱小熊。会说“要”“不要”，听得懂“去洗手”。\n阳阳 2岁8个月，普通话+四川话，爱听儿歌，跑得很稳，搭积木能搭5层，和小朋友抢玩具时需要老师提醒轮流……'
                  }
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="tb-chip-btn"
                    disabled={step === 'working'}
                    onClick={async () => {
                      const paths = await ipcApi.request('tongban.child.pick_files', {})
                      if (paths.length) setFiles((f) => Array.from(new Set([...f, ...paths])))
                    }}>
                    <FileText size={12} className="mr-1" />
                    添加文件
                  </button>
                  <span className="text-muted-foreground text-xs">支持 txt / md / csv / Word / Excel / PDF；一起选的图片会按名字匹配成头像</span>
                </div>
                {files.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {files.map((f) => (
                      <span key={f} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                        {/\.(png|jpe?g|webp)$/i.test(f) ? <ImageIcon size={11} /> : <FileText size={11} />}
                        {f.split(/[\\/]/).at(-1)}
                        <button type="button" aria-label="移除" onClick={() => setFiles((l) => l.filter((x) => x !== f))}>
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-2 rounded-xl border border-border-subtle border-dashed p-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="tb-chip-btn tb-chip-btn--accent"
                    disabled={step === 'working'}
                    data-testid="tongban-import-pick-dir"
                    onClick={async () => {
                      const d = await ipcApi.request('tongban.child.pick_dir', {})
                      if (d) setDir(d)
                    }}>
                    <FolderOpen size={12} className="mr-1" />
                    选择文件夹
                  </button>
                  <span className="min-w-0 truncate text-foreground text-sm" data-testid="tongban-import-dir">
                    {dir ?? '还没选择'}
                  </span>
                </div>
                <ul className="m-0 pl-5 text-muted-foreground text-xs leading-5">
                  <li>每个子文件夹当作一个孩子（例如“001_小芽/资料.txt + 头像.png”），里面的所有文档一起整理；</li>
                  <li>直接放在根目录的文件各自整理（一个 Excel 名册里有多个孩子也可以）；</li>
                  <li>头像自动匹配：同一子文件夹里的图片，或文件名包含孩子名字的图片；</li>
                  <li>最多读取 400 个文件、3 层子文件夹。</li>
                </ul>
              </div>
            )}

            {step === 'working' && (
              <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm" data-testid="tongban-import-working">
                <Loader2 size={14} className="animate-spin text-primary" />
                AI 正在阅读资料并按格式整理…已用 {elapsed} 秒（孩子多时需要一两分钟）
              </div>
            )}
          </div>
        )}

        {(step === 'preview' || step === 'saving') && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-foreground">整理出 {drafts.length} 个孩子：</span>
              {(['create', 'update', 'conflict', 'invalid'] as const).map((a) =>
                counts[a] ? (
                  <span key={a} className={`rounded-full px-2 py-0.5 ${ACTION_LABEL[a][1]}`}>
                    {ACTION_LABEL[a][0]} {counts[a]}
                  </span>
                ) : null
              )}
              <span className="ml-auto text-muted-foreground">可以直接改名字和出生日期；点 ▸ 看整理结果</span>
            </div>
            <div className="max-h-[52vh] overflow-y-auto rounded-xl border border-border-subtle">
              {drafts.map((d) => {
                const ok = d.action === 'create' || d.action === 'update'
                const [label, tone] = ACTION_LABEL[d.action]
                const isErr = d.key.startsWith('err-')
                return (
                  <div key={d.key} className="border-border-subtle border-b px-3 py-2 last:border-b-0" data-testid="tongban-import-draft">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!ok || step === 'saving'}
                        checked={picked.has(d.key)}
                        onChange={(e) =>
                          setPicked((s) => {
                            const n = new Set(s)
                            if (e.target.checked) n.add(d.key)
                            else n.delete(d.key)
                            return n
                          })
                        }
                      />
                      <button type="button" className="text-muted-foreground" onClick={() => setExpanded(expanded === d.key ? null : d.key)}>
                        {expanded === d.key ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      {d.input.avatarDataUrl ? (
                        <img src={d.input.avatarDataUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground text-xs">
                          {d.input.name.slice(-1) || '?'}
                        </span>
                      )}
                      {isErr ? (
                        <span className="min-w-0 flex-1 text-destructive text-xs">{d.message}</span>
                      ) : (
                        <>
                          <input
                            value={d.input.name}
                            onChange={(e) => edit(d.key, { name: e.target.value })}
                            className="w-24 rounded-md border border-border bg-background px-2 py-0.5 text-sm outline-none focus:border-primary"
                          />
                          <input
                            type="date"
                            value={d.input.birthDate}
                            onChange={(e) => edit(d.key, { birthDate: e.target.value })}
                            className="w-36 rounded-md border border-border bg-background px-2 py-0.5 text-sm outline-none focus:border-primary"
                          />
                          {d.estimatedBirthDate && (
                            <span className="text-[#8a4b12] text-[11px]" title="资料里只有年龄，出生日期是推算的">
                              按年龄推算
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs">
                            {d.input.interests.join('、')}
                          </span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${tone}`}>{label}</span>
                        </>
                      )}
                    </div>
                    {!isErr && d.message && (
                      <div className="mt-1 flex items-center gap-1 pl-14 text-muted-foreground text-xs">
                        {!ok && <AlertTriangle size={11} className="text-[var(--tb-apricot-400)]" />}
                        {d.message}
                      </div>
                    )}
                    {expanded === d.key && !isErr && <DraftSummary d={d} />}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="text-destructive text-xs" data-testid="tongban-import-error">
            {error}
          </div>
        )}

        <DialogFooter>
          {step === 'preview' || step === 'saving' ? (
            <>
              <Button variant="outline" disabled={step === 'saving'} onClick={() => setStep('source')}>
                返回修改资料
              </Button>
              <Button disabled={!selected.length || step === 'saving'} onClick={() => void save()} data-testid="tongban-import-save">
                {step === 'saving' ? <Loader2 className="size-3.5 animate-spin" /> : null}
                保存选中的 {selected.length} 个孩子
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={step === 'working'} onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button disabled={!canRun || step === 'working'} onClick={() => void run()} data-testid="tongban-import-run">
                {step === 'working' ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                AI 整理
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ChildImportDialog
