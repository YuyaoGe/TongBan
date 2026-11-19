import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import tongbanLogo from '@renderer/assets/images/tongban-logo.svg'
import { ipcApi } from '@renderer/ipc'
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'

/**
 * 童伴首次启动：没有配置百炼 API Key 时，第一件事就是弹窗请老师填写。
 * Key 只保存在本机（用户数据目录的 tongban.config.json），不随安装包分发，也不会上传到别处。
 */
export function ApiKeyGate() {
  const [open, setOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void ipcApi
      .request('tongban.apikey.status', {})
      .then(({ configured }) => setOpen(!configured))
      .catch(() => setOpen(false))
  }, [])

  const submit = async () => {
    if (!apiKey.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      await ipcApi.request('tongban.apikey.set', { apiKey: apiKey.trim() })
      setOpen(false)
      // 刷新界面，让模型、育儿助手和知识库状态重新加载
      window.location.reload()
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Error:\s*/, ''))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        data-testid="tongban-apikey-gate"
        className="max-w-md"
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <img src={tongbanLogo} alt="童伴" className="size-9" />
            <DialogTitle>欢迎使用童伴</DialogTitle>
          </div>
          <DialogDescription>
            童伴通过阿里云百炼的大模型生成活动方案。开始之前，请先填写你自己的百炼 API Key。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 focus-within:border-primary">
            <KeyRound size={16} className="shrink-0 text-muted-foreground" />
            <input
              autoFocus
              type="password"
              value={apiKey}
              placeholder="sk-..."
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              data-testid="tongban-apikey-input"
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void submit()}
            />
          </label>
          {error && <div className="text-destructive text-xs leading-5">{error}</div>}
          <div className="rounded-xl bg-muted/60 px-3 py-2 text-muted-foreground text-xs leading-5">
            获取方式：登录阿里云百炼控制台（bailian.console.aliyun.com，北京地域）→「API Key」→ 创建，复制以 sk- 开头的字符串。
            注意：这里要的不是阿里云账号的 AccessKey（LTAI 开头）。
          </div>
          <div className="flex items-start gap-1.5 text-muted-foreground text-xs leading-5">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-primary" />
            Key 只保存在这台电脑上；以后可以在「设置 → 模型服务 → 阿里云百炼」里修改。
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => void submit()} disabled={!apiKey.trim() || saving} data-testid="tongban-apikey-save">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {saving ? '正在验证…' : '验证并开始使用'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ApiKeyGate
