import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { Loader2 } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { BUILTIN_CHILDREN, refreshCustomChildren, type TongbanChild } from './children'

const SETTINGS = ['', '托育活动', '幼儿园活动', '家庭亲子活动', '家庭照护']
const inputCls =
  'w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary'

function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[96px_1fr] items-start gap-2">
      <span className="pt-1.5 text-foreground text-xs">
        {label}
        <span className="block text-[11px] text-muted-foreground">{hint}</span>
      </span>
      {children}
    </label>
  )
}

const split = (s: string) =>
  s
    .split(/[、,，;；\n]/)
    .map((x) => x.trim())
    .filter(Boolean)

/** 批量修改选中的（老师新增的）孩子：填了的字段统一覆盖，兴趣 / 支持方向 / 观察摘录为追加。 */
export function ChildBatchEditDialog({
  open,
  children,
  onOpenChange,
  onDone
}: {
  open: boolean
  children: TongbanChild[]
  onOpenChange: (open: boolean) => void
  onDone?: () => void
}) {
  const [f, setF] = useState({
    setting: '',
    className: '',
    languageEnv: '',
    allergy: '',
    restrictions: '',
    otherCare: '',
    latestStatus: '',
    addInterests: '',
    addGoals: '',
    note: ''
  })
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (open)
      setF({ setting: '', className: '', languageEnv: '', allergy: '', restrictions: '', otherCare: '', latestStatus: '', addInterests: '', addGoals: '', note: '' })
  }, [open])
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }))
  const empty = Object.values(f).every((v) => !v.trim())

  const submit = async () => {
    setSaving(true)
    try {
      const { updated, failed } = await ipcApi.request('tongban.child.patch_many', {
        ids: children.map((c) => c.id),
        patch: {
          ...Object.fromEntries(
            (['setting', 'className', 'languageEnv', 'allergy', 'restrictions', 'otherCare', 'latestStatus', 'note'] as const)
              .filter((k) => f[k].trim())
              .map((k) => [k, f[k].trim()])
          ),
          addInterests: split(f.addInterests),
          addGoals: f.addGoals
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        },
        builtin: BUILTIN_CHILDREN.map((c) => ({ id: c.id, name: c.name }))
      })
      await refreshCustomChildren()
      if (failed.length) toast.error(`${failed.length} 个没改成功：${failed.map((x) => x.error).join('；')}`)
      if (updated.length) toast.success(`已修改 ${updated.length} 个孩子，资料页与幼儿档案已同步`)
      onDone?.()
      onOpenChange(false)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="w-[min(620px,94vw)] max-w-none sm:max-w-none" data-testid="tongban-batch-edit">
        <DialogHeader>
          <DialogTitle>批量修改 {children.length} 个孩子</DialogTitle>
          <DialogDescription className="line-clamp-2">
            {children.map((c) => c.name).join('、')}。只改填了的项，留空的保持原样。
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-2.5 overflow-y-auto pr-1">
          <Row label="场景" hint="覆盖">
            <select className={inputCls} value={f.setting} onChange={(e) => set('setting', e.target.value)}>
              {SETTINGS.map((s) => (
                <option key={s} value={s}>
                  {s || '（不修改）'}
                </option>
              ))}
            </select>
          </Row>
          <Row label="班级" hint="覆盖">
            <input className={inputCls} data-testid="tongban-batch-class" value={f.className} onChange={(e) => set('className', e.target.value)} placeholder="例如：托小一班" />
          </Row>
          <Row label="语言环境" hint="覆盖">
            <input className={inputCls} value={f.languageEnv} onChange={(e) => set('languageEnv', e.target.value)} />
          </Row>
          <Row label="追加兴趣" hint="顿号分隔">
            <input className={inputCls} value={f.addInterests} onChange={(e) => set('addInterests', e.target.value)} placeholder="例如：户外探索" />
          </Row>
          <Row label="追加支持方向" hint="每行一条">
            <textarea rows={2} className={`${inputCls} resize-y`} value={f.addGoals} onChange={(e) => set('addGoals', e.target.value)} />
          </Row>
          <Row label="过敏信息" hint="覆盖">
            <input className={inputCls} value={f.allergy} onChange={(e) => set('allergy', e.target.value)} />
          </Row>
          <Row label="活动限制" hint="覆盖">
            <input className={inputCls} value={f.restrictions} onChange={(e) => set('restrictions', e.target.value)} />
          </Row>
          <Row label="其他照护" hint="覆盖">
            <input className={inputCls} value={f.otherCare} onChange={(e) => set('otherCare', e.target.value)} />
          </Row>
          <Row label="最近状态" hint="覆盖，记今天">
            <textarea rows={2} className={`${inputCls} resize-y`} value={f.latestStatus} onChange={(e) => set('latestStatus', e.target.value)} />
          </Row>
          <Row label="追加观察摘录" hint="每人加一条">
            <textarea
              rows={2}
              className={`${inputCls} resize-y`}
              data-testid="tongban-batch-note"
              value={f.note}
              onChange={(e) => set('note', e.target.value)}
              placeholder="例如：今天集体参加秋游，在草地上捡树叶"
            />
          </Row>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            取消
          </Button>
          <Button onClick={() => void submit()} disabled={saving || empty} data-testid="tongban-batch-edit-save">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            应用到 {children.length} 个孩子
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ChildBatchEditDialog
