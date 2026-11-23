import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { TongbanMemoryEntry, TongbanMemoryState } from '@shared/ipc/schemas/tongban'
import { Brain, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

function formatTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function Entry({ entry, open }: { entry: TongbanMemoryEntry; open?: boolean }) {
  return (
    <details open={open} className="rounded-xl border border-border-subtle bg-background px-3 py-2" data-testid="tongban-memory-entry">
      <summary className="cursor-pointer text-sm">
        <span className="font-medium text-foreground">{entry.label}</span>
        <span className="ml-2 text-muted-foreground text-xs">更新于 {formatTime(entry.updatedAt)}</span>
      </summary>
      <div className="mt-2 whitespace-pre-wrap text-foreground text-sm leading-6">{entry.summary}</div>
      {entry.sources.length > 0 && (
        <div className="mt-2 border-border-subtle border-t pt-1.5 text-muted-foreground text-xs leading-5">
          <div className="mb-0.5">引用的原始记录：</div>
          {entry.sources.map((s) => (
            <div key={s} className="truncate">
              · {s}
            </div>
          ))}
        </div>
      )}
    </details>
  )
}

/** 资料页“成长记忆”：按周 / 按天的记忆摘要（由对话与反馈自动压缩，原文仍完整保留）。 */
export function MemoryPanel({ childId, childName }: { childId: string; childName: string }) {
  const [state, setState] = useState<TongbanMemoryState | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    void ipcApi
      .request('tongban.memory.get', { childId, childName })
      .then(setState)
      .catch(() => setState(null))
  }, [childId, childName])
  useEffect(load, [load])

  const rebuild = async () => {
    setBusy(true)
    try {
      const next = await ipcApi.request('tongban.memory.rebuild', { childId, childName })
      setState(next)
      if (next.lastError) toast.error(`整理时出错：${next.lastError}`)
      else toast.success('记忆已整理')
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="tb-panel" data-testid="tongban-memory-panel">
      <div className="mb-1 flex items-center gap-2">
        <Brain size={15} className="text-primary" />
        <h3 className="m-0 flex-1 font-medium text-foreground text-sm">{childName} 的成长记忆</h3>
        <button type="button" className="tb-chip-btn" disabled={busy} onClick={() => void rebuild()} data-testid="tongban-memory-rebuild">
          <RefreshCw size={12} className={`mr-1 ${busy ? 'animate-spin' : ''}`} />
          {busy ? '整理中…' : '立即整理'}
        </button>
      </div>
      <p className="m-0 mb-3 text-muted-foreground text-xs leading-5">
        咨询对话和活动反馈会自动压缩成每天、每周的摘要（约每半小时整理一次）；原始记录完整保留。助手回顾时先看摘要，需要原话或细节时再查原文。
        {state && ` 已收录对话 ${state.transcripts} 段，上次整理 ${formatTime(state.lastRunAt)}。`}
      </p>
      {!state || (state.weeks.length === 0 && state.days.length === 0) ? (
        <div className="py-4 text-muted-foreground text-sm">还没有可整理的记录。就 TA 提问或记录一次活动反馈后，这里会出现摘要。</div>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-1.5 font-medium text-muted-foreground text-xs">按周</div>
            <div className="flex flex-col gap-2">
              {state.weeks.map((w, i) => (
                <Entry key={w.key} entry={w} open={i === 0} />
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 font-medium text-muted-foreground text-xs">按天</div>
            <div className="flex flex-col gap-2">
              {state.days.map((d) => (
                <Entry key={d.key} entry={d} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
