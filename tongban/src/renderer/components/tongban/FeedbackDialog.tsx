import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@cherrystudio/ui'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { TongbanFeedbackRecord } from '@shared/ipc/schemas/tongban'
import { ImagePlus, Loader2, Play, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ChildAvatar } from './ChildFocusBar'
import { currentAge, type TongbanChild } from './children'
import { fileToBase64, type PickedMedia, prepareMedia } from './feedbackMedia'

export interface FeedbackSubmitResult {
  record: TongbanFeedbackRecord
  /** 给助手的文字说明（含画面识别结果） */
  prompt: string
}

const COMPLETION = ['完成', '部分完成', '未完成']
const ACCEPTANCE = ['喜欢', '一般', '抗拒']
const MOOD = ['开心', '平静', '烦躁', '哭闹']

function Segmented({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-muted-foreground text-xs">{label}</span>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(value === option ? '' : option)}
            className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${value === option ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}>
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

export function buildFeedbackPrompt(child: TongbanChild, record: TongbanFeedbackRecord): string {
  const images = record.media.filter((m) => m.kind === 'image').length
  const videos = record.media.filter((m) => m.kind === 'video').length
  const lines = [
    `【活动反馈】${child.name}（${child.id}，${currentAge(child).text}）`,
    `活动：${record.activity || '（未填写）'}`,
    `完成度：${record.completion || '未记录'}；接受度：${record.acceptance || '未记录'}；情绪：${record.mood || '未记录'}`,
    `老师记录：${record.text || '（无文字，请主要根据图片判断）'}`
  ]
  if (images + videos > 0) {
    lines.push(`附件：照片 ${images} 张${videos ? `、视频 ${videos} 段（每段均匀抽取 4 帧）` : ''}，原件已存入 TA 的档案。`)
    lines.push(
      record.visualNotes
        ? `【照片 / 视频画面观察（视觉模型自动识别，可能有误，以老师记录为准）】\n${record.visualNotes}`
        : '（画面识别未成功，请只根据老师的文字判断，并提醒老师补充画面里看到的关键细节。）'
    )
  }
  lines.push(
    '',
    '请你：1）先结合 TA 的档案，客观描述从老师记录和画面观察里能确认的表现（只说能确认的，不推断诊断）；',
    '2）对照这次活动的目标，判断哪些达成、哪些还需要支持；',
    '3）给出下一次活动的调整方案（降低/提高难度、换形式或拆分步骤），并说明下次重点观察什么。'
  )
  return lines.join('\n')
}

interface Props {
  open: boolean
  child: TongbanChild | null
  /** 有值时显示“保存并让助手调整方案”按钮 */
  onSendToAssistant?: (result: FeedbackSubmitResult) => void | Promise<void>
  onSaved?: (record: TongbanFeedbackRecord) => void
  onOpenChange: (open: boolean) => void
}

/** 活动反馈弹窗：选完成度/接受度/情绪，写文字，加照片和视频。 */
export function FeedbackDialog({ open, child, onSendToAssistant, onSaved, onOpenChange }: Props) {
  const [activity, setActivity] = useState('')
  const [text, setText] = useState('')
  const [completion, setCompletion] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [mood, setMood] = useState('')
  const [media, setMedia] = useState<PickedMedia[]>([])
  const [preparing, setPreparing] = useState(0)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setActivity('')
    setText('')
    setCompletion('')
    setAcceptance('')
    setMood('')
    setMedia([])
  }, [open, child?.id])

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files)
    setPreparing((n) => n + list.length)
    for (const file of list) {
      try {
        const prepared = await prepareMedia(file)
        setMedia((current) => [...current, prepared])
      } catch (error) {
        toast.error((error as Error).message)
      } finally {
        setPreparing((n) => n - 1)
      }
    }
  }

  const canSave = !!child && !saving && preparing === 0 && (text.trim() || media.length > 0)

  const save = async (sendAfter: boolean) => {
    if (!child || !canSave) return
    setSaving(true)
    try {
      const record = await ipcApi.request('tongban.feedback.add', {
        childId: child.id,
        childName: child.name,
        activity,
        text,
        completion,
        acceptance,
        mood,
        ageText: currentAge(child).text,
        media: await Promise.all(
          media.map(async (item) => ({
            kind: item.kind,
            name: item.file.name,
            mime: item.file.type || (item.kind === 'image' ? 'image/jpeg' : 'video/mp4'),
            dataBase64: await fileToBase64(item.file),
            thumb: item.thumb
          }))
        ),
        frames: (
          await Promise.all(
            media.map((item, i) =>
              Promise.all(
                item.frames.map(async (blob, j) => ({
                  label: item.kind === 'video' ? `视频${i + 1}·第${j + 1}帧` : `照片${i + 1}`,
                  base64: await fileToBase64(blob)
                }))
              )
            )
          )
        )
          .flat()
          .slice(0, 12)
      })
      toast.success(`已保存到${child.name}的档案`)
      onSaved?.(record)
      if (sendAfter && onSendToAssistant) {
        await onSendToAssistant({ record, prompt: buildFeedbackPrompt(child, record) })
      }
      onOpenChange(false)
    } catch (error) {
      toast.error(`保存失败：${(error as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" closeLabel="关闭">
        <DialogHeader>
          <DialogTitle>记录活动反馈</DialogTitle>
          <DialogDescription>记下孩子这次活动的表现，可以加照片或视频；保存后会进入 TA 的档案，助手下次排活动时会参考。</DialogDescription>
        </DialogHeader>

        {child && (
          <div className="flex items-center gap-3 rounded-xl bg-muted/60 px-3 py-2">
            <ChildAvatar child={child} size={36} />
            <div className="text-sm">
              <span className="font-medium text-foreground">{child.name}</span>
              <span className="ml-2 text-muted-foreground">
                {currentAge(child).text} · 编号 {child.no}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <input
            value={activity}
            onChange={(e) => setActivity(e.target.value)}
            placeholder="活动名称，例如：开火车轮流坐 / 大球滚滚"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <Segmented label="完成度" options={COMPLETION} value={completion} onChange={setCompletion} />
          <Segmented label="接受度" options={ACCEPTANCE} value={acceptance} onChange={setAcceptance} />
          <Segmented label="情绪" options={MOOD} value={mood} onChange={setMood} />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="孩子做了什么、说了什么、哪里卡住了、老师怎么支持的……"
            className="resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6 outline-none focus:border-primary"
          />

          <div
            className="flex flex-wrap gap-2 rounded-xl border border-dashed border-border p-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files)
            }}>
            {media.map((item) => (
              <div key={item.id} className="group relative size-20 overflow-hidden rounded-lg bg-muted">
                <img src={item.thumb} alt={item.file.name} className="h-full w-full object-cover" />
                {item.kind === 'video' && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                    <Play size={18} fill="currentColor" />
                  </span>
                )}
                <button
                  type="button"
                  aria-label="移除"
                  onClick={() => setMedia((current) => current.filter((m) => m.id !== item.id))}
                  className="absolute top-1 right-1 hidden rounded-full bg-black/55 p-0.5 text-white group-hover:block">
                  <X size={12} />
                </button>
              </div>
            ))}
            {preparing > 0 && (
              <div className="flex size-20 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Loader2 size={18} className="animate-spin" />
              </div>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg text-muted-foreground text-xs hover:bg-muted">
              <ImagePlus size={18} />
              加照片/视频
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) void addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <div className="w-full px-1 text-[11px] text-muted-foreground">
              可直接拖进来。照片和视频原件保存在档案里；保存时会自动识别画面（视频取 4 帧），把文字描述交给助手。
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={!canSave} onClick={() => void save(false)}>
            仅保存到档案
          </Button>
          {onSendToAssistant && (
            <Button variant="emphasis" disabled={!canSave} onClick={() => void save(true)}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {saving && media.length ? '正在识别画面…' : '保存并让助手调整方案'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default FeedbackDialog
