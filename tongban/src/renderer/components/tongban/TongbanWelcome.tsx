import { useChatBottomOverlayInset } from '@renderer/components/chat/layout/ChatViewportInsetContext'
import tongbanLogo from '@renderer/assets/images/tongban-logo.svg'
import { TONGBAN_WELCOME } from '@shared/tongban/agent'
import { Baby, ClipboardPen, NotebookPen, Sprout } from 'lucide-react'
import { useMemo } from 'react'

import { ChildAvatar } from './ChildFocusBar'
import { ageBandLabel, currentAge, TONGBAN_CHILDREN } from './children'

const SUGGESTION_ICONS = [Baby, Sprout, NotebookPen, ClipboardPen]

interface TongbanWelcomeProps {
  onPick: (text: string) => void
}

/** 童伴空会话欢迎页：品牌 Logo + 引导语 + 四个常用场景卡片（点击直接发送）。 */
export function TongbanWelcome({ onPick }: TongbanWelcomeProps) {
  const inset = useChatBottomOverlayInset()
  const groups = useMemo(() => {
    const map = new Map<string, Array<{ child: (typeof TONGBAN_CHILDREN)[number]; ageText: string }>>()
    for (const child of TONGBAN_CHILDREN) {
      const age = currentAge(child)
      const band = ageBandLabel(age.months)
      if (!map.has(band)) map.set(band, [])
      map.get(band)!.push({ child, ageText: age.text })
    }
    return [...map.entries()]
  }, [])
  return (
    <div
      data-testid="tongban-welcome"
      className="flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center"
      style={{ paddingBottom: inset?.contentBottomPadding ?? 0 }}>
      <img src={tongbanLogo} alt="童伴" className="size-16 drop-shadow-sm" />
      <div className="flex flex-col gap-1.5">
        <h2 className="m-0 font-semibold text-foreground text-xl">{TONGBAN_WELCOME.title}</h2>
        <p className="m-0 text-muted-foreground text-sm">告诉我孩子的月龄和情况，我来帮你排适龄活动、记观察、跟进成长</p>
      </div>
      <div className="pointer-events-auto grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
        {TONGBAN_WELCOME.suggestions.map((text, index) => {
          const Icon = SUGGESTION_ICONS[index % SUGGESTION_ICONS.length]
          return (
            <button key={text} type="button" className="tb-suggestion flex items-start gap-2.5" onClick={() => onPick(text)}>
              <Icon size={16} className="mt-0.5 shrink-0 text-primary" />
              <span>{text}</span>
            </button>
          )
        })}
      </div>
      <div className="pointer-events-auto w-full max-w-3xl text-left">
        <div className="mb-2 text-muted-foreground text-xs">或者，先选一个孩子：</div>
        <div className="flex max-h-[34vh] flex-col gap-1.5 overflow-y-auto pr-1">
          {groups.map(([band, items]) => (
            <div key={band} className="flex items-start gap-2">
              <div className="w-12 shrink-0 pt-3 text-muted-foreground text-xs">{band}</div>
              <div className="flex flex-wrap gap-1">
                {items.map(({ child, ageText }) => (
                  <button
                    key={child.id}
                    type="button"
                    className="tb-child-pick !w-14 !gap-0.5 !py-1"
                    title={`${child.name} · ${ageText} · ${child.setting}`}
                    data-testid={`tongban-pick-${child.id}`}
                    onClick={() =>
                      onPick(`我想咨询${child.name}（${child.id}）的情况：请先查看TA的档案，结合年龄和兴趣，给我今天可以做的 2 个活动。`)
                    }>
                    <ChildAvatar child={child} size={34} />
                    <span className="text-[11px] text-foreground leading-4">{child.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default TongbanWelcome
