import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ChildAvatar } from './ChildFocusBar'
import { ageBandLabel, currentAge, TONGBAN_CHILDREN, type TongbanChild, useTongbanChildren } from './children'

export const AGE_BANDS = ['全部', '0–1 岁', '1–2 岁', '2–3 岁', '3–6 岁'] as const
export type AgeBand = (typeof AGE_BANDS)[number]

/** 按名字 / 编号 / 兴趣 搜索，按月龄段筛选。孩子再多也只在固定高度内滚动。 */
export function useChildFilter() {
  const [query, setQuery] = useState('')
  const [band, setBand] = useState<AgeBand>('全部')
  const { version } = useTongbanChildren()
  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const child of TONGBAN_CHILDREN) {
      const b = ageBandLabel(currentAge(child).months)
      map.set(b, (map.get(b) ?? 0) + 1)
    }
    return map
  }, [version])
  const children = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TONGBAN_CHILDREN.filter((child) => {
      if (band !== '全部' && ageBandLabel(currentAge(child).months) !== band) return false
      if (!q) return true
      return [child.name, child.id, child.no, child.setting, ...child.interests].some((v) => v.toLowerCase().includes(q))
    })
  }, [band, query, version])
  return { query, setQuery, band, setBand, counts, children }
}

export function ChildFilterBar({
  query,
  setQuery,
  band,
  setBand,
  counts
}: Pick<ReturnType<typeof useChildFilter>, 'query' | 'setQuery' | 'band' | 'setBand' | 'counts'>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex h-8 min-w-44 flex-1 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 focus-within:border-primary">
        <Search size={14} className="shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜名字、编号或兴趣"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-1">
        {AGE_BANDS.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setBand(b)}
            className={`h-7 rounded-full px-2.5 text-xs transition-colors ${band === b ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}>
            {b}
            {b !== '全部' && <span className="ml-1 opacity-70">{counts.get(b) ?? 0}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

/** 头像网格：自适应列数，超出高度滚动。 */
export function ChildGrid({
  children,
  selectedId,
  onSelect,
  maxHeight = '30vh'
}: {
  children: readonly TongbanChild[]
  selectedId?: string | null
  onSelect: (child: TongbanChild) => void
  maxHeight?: string
}) {
  if (children.length === 0) {
    return <div className="py-6 text-center text-muted-foreground text-sm">没有找到符合条件的孩子</div>
  }
  return (
    <div
      className="grid gap-1 overflow-y-auto pr-1"
      style={{ maxHeight, gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))' }}>
      {children.map((child) => {
        const age = currentAge(child)
        return (
          <button
            key={child.id}
            type="button"
            title={`${child.name} · ${age.text} · ${child.setting}`}
            data-testid={`tongban-pick-${child.id}`}
            onClick={() => onSelect(child)}
            className={`tb-child-pick !w-auto ${selectedId === child.id ? 'tb-child-pick--active' : ''}`}>
            <ChildAvatar child={child} size={38} ring={selectedId === child.id} />
            <span className="text-[11px] text-foreground leading-4">{child.name}</span>
            <span className="text-[10px] text-muted-foreground leading-3">{age.months < 1 ? age.text : `${age.months}月`}</span>
          </button>
        )
      })}
    </div>
  )
}
