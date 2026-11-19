import type { CherryUIMessage } from '@shared/data/types/message'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { AlertTriangle, ClipboardPen, FolderHeart, Sparkles, Target } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { childAvatarUrl, currentAge, findChildrenInText, type TongbanChild, useTongbanChildren } from './children'
import { FeedbackDialog } from './FeedbackDialog'
import type { TongbanSend } from './sendToAgent'

function messageText(message: CherryUIMessage): string {
  return (message.parts ?? [])
    .map((part) => (part.type === 'text' ? (part as { text?: string }).text ?? '' : ''))
    .join('\n')
}

/** 本次会话正在咨询的孩子：优先取老师最近一条提到孩子的消息；老师没点名时退回助手回复里提到的孩子。 */
export function useFocusedChildren(messages: readonly CherryUIMessage[]): TongbanChild[] {
  const { version } = useTongbanChildren()
  return useMemo(() => {
    const users = messages.filter((m) => m.role === 'user')
    for (let i = users.length - 1; i >= 0; i--) {
      const found = findChildrenInText(messageText(users[i]))
      if (found.length) return found
    }
    const assistants = messages.filter((m) => m.role === 'assistant')
    for (let i = assistants.length - 1; i >= 0; i--) {
      const found = findChildrenInText(messageText(assistants[i]))
      if (found.length) return found.slice(0, 6)
    }
    return []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, version])
}

export function ChildAvatar({ child, size = 40, ring = false }: { child: TongbanChild; size?: number; ring?: boolean }) {
  const url = childAvatarUrl(child)
  return (
    <span
      className={`tb-child-avatar inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted ${ring ? 'tb-child-avatar--ring' : ''}`}
      style={{ width: size, height: size }}>
      {url ? (
        <img src={url} alt={child.name} className="h-full w-full object-cover" draggable={false} />
      ) : (
        <span className="font-medium text-muted-foreground" style={{ fontSize: size * 0.4 }}>
          {child.name.slice(-1)}
        </span>
      )}
    </span>
  )
}

/** 单个孩子的基础信息卡：头像、名字、当前年龄、场景、兴趣、支持方向、过敏提醒。 */
export function ChildProfileCard({ child, linkToProfile = true }: { child: TongbanChild; linkToProfile?: boolean }) {
  const age = currentAge(child)
  const openProfile = linkToProfile ? () => openRoute('/app/children', { childId: child.id }) : undefined
  const allergyUnknown = !child.allergy || child.allergy.startsWith('未知')
  return (
    <div className="tb-child-card flex items-start gap-3" data-testid="tongban-child-card">
      <button
        type="button"
        disabled={!openProfile}
        onClick={openProfile}
        title={openProfile ? `打开${child.name}的资料页` : undefined}
        className="shrink-0 rounded-full disabled:cursor-default">
        <ChildAvatar child={child} size={52} ring />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {openProfile ? (
            <button
              type="button"
              onClick={openProfile}
              className="font-semibold text-base text-foreground underline-offset-4 hover:text-primary hover:underline">
              {child.name}
            </button>
          ) : (
            <span className="font-semibold text-base text-foreground">{child.name}</span>
          )}
          <span className="text-foreground text-sm">{age.text}</span>
          <span className="text-muted-foreground text-xs">
            编号 {child.no} · {child.setting}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <Sparkles size={13} className="text-[var(--tb-apricot-400)]" />
          {child.interests.map((interest) => (
            <span key={interest} className="tb-chip">
              {interest}
            </span>
          ))}
        </div>
        {child.goals.length > 0 && (
          <div className="mt-1 flex items-start gap-1.5 text-muted-foreground text-xs leading-5">
            <Target size={13} className="mt-0.5 shrink-0 text-primary" />
            <span>支持方向（待老师确认）：{child.goals.join('；')}</span>
          </div>
        )}
        {allergyUnknown && (
          <div className="mt-0.5 flex items-start gap-1.5 text-muted-foreground text-xs leading-5">
            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[var(--tb-apricot-400)]" />
            <span>过敏信息未知，使用食物、颜料、植物等材料前请先向照护者确认</span>
          </div>
        )}
      </div>
    </div>
  )
}

/** 会话顶部的“当前咨询”条：一个孩子直接展开卡片；多个孩子显示头像列表，点击切换。 */
export function ChildFocusBar({ messages, send }: { messages: readonly CherryUIMessage[]; send?: TongbanSend }) {
  const children = useFocusedChildren(messages)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  useEffect(() => setActiveId(children[0]?.id ?? null), [children])
  if (children.length === 0) return null
  const active = children.find((c) => c.id === activeId) ?? children[0]
  return (
    <div className="tb-focus-bar shrink-0 px-4 pt-3" data-testid="tongban-child-focus">
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-1.5 flex items-center gap-2 text-muted-foreground text-xs">
          <span>当前咨询</span>
          {children.length > 1 && (
            <div className="flex items-center gap-1">
              {children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  title={child.name}
                  onClick={() => setActiveId(child.id)}
                  className={`flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 transition-colors ${child.id === active.id ? 'bg-primary/15 text-foreground' : 'hover:bg-muted'}`}>
                  <ChildAvatar child={child} size={20} />
                  <span>{child.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <ChildProfileCard child={active} />
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button
              type="button"
              className="tb-chip-btn tb-chip-btn--accent"
              data-testid="tongban-focus-feedback"
              onClick={() => setFeedbackOpen(true)}>
              <ClipboardPen size={12} className="mr-1 inline" />
              记录反馈
            </button>
            <button
              type="button"
              className="tb-chip-btn"
              onClick={() => openRoute('/app/children', { childId: active.id })}>
              <FolderHeart size={12} className="mr-1 inline" />
              资料页
            </button>
          </div>
        </div>
      </div>
      <FeedbackDialog
        open={feedbackOpen}
        child={active}
        onOpenChange={setFeedbackOpen}
        onSendToAssistant={send ? ({ prompt }) => void send(prompt) : undefined}
      />
    </div>
  )
}

export default ChildFocusBar
