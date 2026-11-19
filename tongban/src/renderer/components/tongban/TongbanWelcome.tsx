import { useChatBottomOverlayInset } from '@renderer/components/chat/layout/ChatViewportInsetContext'
import tongbanLogo from '@renderer/assets/images/tongban-logo.svg'
import { TONGBAN_WELCOME } from '@shared/tongban/agent'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { Baby, ClipboardPen, FolderHeart, NotebookPen, Send, Sparkles, Sprout, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { ChildProfileCard } from './ChildFocusBar'
import { ChildFilterBar, ChildGrid, useChildFilter } from './ChildPicker'
import { currentAge, findChild, type TongbanChild } from './children'
import { markWelcomeMounted, onAskChild, takePendingChild } from './pendingChild'
import { ChildFormDialog } from './ChildFormDialog'
import { ChildImportDialog } from './ChildImportDialog'
import { FeedbackDialog } from './FeedbackDialog'
import type { TongbanSend } from './sendToAgent'

const SUGGESTION_ICONS = [Baby, Sprout, NotebookPen, ClipboardPen]

const QUICK_NEEDS = [
  '帮我排今天可以做的 2 个活动',
  'TA 最近的表现怎么样？有哪些进步？',
  '围绕 TA 的支持方向，出一份一周计划',
  '给家长写一段沟通话术，说说 TA 最近的情况'
]

export function buildChildRequest(child: TongbanChild, need: string): string {
  const age = currentAge(child)
  return [
    `【咨询对象】${child.name}（${child.id}，${age.text}，${child.setting}）`,
    `【老师的需求】${need.trim()}`,
    '',
    '请先查看 TA 的档案和过往的观察反馈，再结合需求回答。'
  ].join('\n')
}

interface TongbanWelcomeProps {
  send: TongbanSend
}

/**
 * 童伴空会话欢迎页：
 *  - 选孩子：可搜索、按月龄筛选，孩子再多也在固定高度内滚动；
 *  - 选中后老师自己写需求（可用快捷需求填充），也可以直接记录活动反馈；
 *  - 没选孩子时显示通用场景卡片（点击直接发送）。
 */
export function TongbanWelcome({ send }: TongbanWelcomeProps) {
  const inset = useChatBottomOverlayInset()
  const filter = useChildFilter()
  const [selected, setSelected] = useState<TongbanChild | null>(null)
  const [need, setNeed] = useState('')
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  // 从幼儿资料页点“就 TA 提问”过来时，自动选中该孩子
  useEffect(() => {
    markWelcomeMounted(true)
    const pick = () => {
      const child = findChild(takePendingChild())
      if (child) setSelected(child)
    }
    pick()
    const off = onAskChild(pick)
    return () => {
      off()
      markWelcomeMounted(false)
    }
  }, [])

  const submit = () => {
    if (!selected || !need.trim()) return
    void send(buildChildRequest(selected, need))
  }

  return (
    <div
      data-testid="tongban-welcome"
      className="pointer-events-auto h-full w-full overflow-y-auto px-6"
      style={{ paddingBottom: (inset?.contentBottomPadding ?? 0) + 8 }}>
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-4 py-6">
        <div className="flex items-center justify-center gap-3">
          <img src={tongbanLogo} alt="童伴" className="size-11 drop-shadow-sm" />
          <div className="text-left">
            <h2 className="m-0 font-semibold text-foreground text-lg">{TONGBAN_WELCOME.title}</h2>
            <p className="m-0 text-muted-foreground text-xs">选一个孩子写下你的需求，或直接在下方输入框提问</p>
          </div>
        </div>

        <section className="tb-panel flex flex-col gap-2.5 text-left">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <ChildFilterBar {...filter} />
            </div>
            <button
              type="button"
              className="tb-chip-btn shrink-0"
              data-testid="tongban-welcome-add-child"
              onClick={() => setCreateOpen(true)}>
              <UserPlus size={12} className="mr-1" />
              新增孩子
            </button>
            <button type="button" className="tb-chip-btn shrink-0" onClick={() => setImportOpen(true)}>
              <Sparkles size={12} className="mr-1" />
              AI 导入
            </button>
          </div>
          <ChildGrid
            children={filter.children}
            selectedId={selected?.id}
            onSelect={(child) => setSelected((current) => (current?.id === child.id ? null : child))}
            maxHeight={selected ? '17vh' : '30vh'}
          />

          {selected && (
            <div className="flex flex-col gap-2 border-border-subtle border-t pt-2.5" data-testid="tongban-selected-child">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <ChildProfileCard child={selected} />
                </div>
                <button
                  type="button"
                  className="tb-chip-btn shrink-0"
                  data-testid="tongban-welcome-open-profile"
                  onClick={() => openRoute('/app/children', { childId: selected.id })}>
                  <FolderHeart size={12} className="mr-1" />
                  查看资料页
                </button>
                <button
                  type="button"
                  aria-label="取消选择"
                  onClick={() => setSelected(null)}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted">
                  <X size={14} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_NEEDS.map((text) => (
                  <button key={text} type="button" className="tb-chip-btn" onClick={() => setNeed(text)}>
                    {text}
                  </button>
                ))}
                <button
                  type="button"
                  className="tb-chip-btn tb-chip-btn--accent"
                  data-testid="tongban-open-feedback"
                  onClick={() => setFeedbackOpen(true)}>
                  ＋ 记录活动反馈（文字/照片/视频）
                </button>
              </div>
              <div className="flex items-end gap-2">
                <textarea
                  value={need}
                  onChange={(e) => setNeed(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      submit()
                    }
                  }}
                  rows={2}
                  data-testid="tongban-need-input"
                  placeholder={`写下你想为${selected.name}做什么，例如：明天户外想练轮流，TA 最近不太愿意等待`}
                  className="min-h-14 flex-1 resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6 outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={!need.trim()}
                  onClick={submit}
                  data-testid="tongban-need-send"
                  className="flex h-10 items-center gap-1 rounded-lg bg-primary px-3 text-primary-foreground text-sm disabled:opacity-40">
                  <Send size={14} />
                  发送
                </button>
              </div>
            </div>
          )}
        </section>

        {!selected && (
          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
            {TONGBAN_WELCOME.suggestions.map((text, index) => {
              const Icon = SUGGESTION_ICONS[index % SUGGESTION_ICONS.length]
              return (
                <button
                  key={text}
                  type="button"
                  className="tb-suggestion flex items-start gap-2.5 text-left"
                  onClick={() => void send(text)}>
                  <Icon size={16} className="mt-0.5 shrink-0 text-primary" />
                  <span>{text}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <ChildImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <ChildFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(child) => {
          const found = findChild(child.id)
          if (found) setSelected(found)
        }}
      />
      <FeedbackDialog
        open={feedbackOpen}
        child={selected}
        onOpenChange={setFeedbackOpen}
        onSendToAssistant={({ prompt }) => void send(prompt)}
      />
    </div>
  )
}

export default TongbanWelcome
