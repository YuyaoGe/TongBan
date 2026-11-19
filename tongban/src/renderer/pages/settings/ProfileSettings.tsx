import { SettingsContentColumn } from '@renderer/components/SettingsPrimitives'
import { UserProfileEditor } from '@renderer/components/UserProfileEditor'
import { ShieldCheck } from 'lucide-react'

/** 童伴：个人信息只保留老师的姓名与头像；不含任何账号、订阅、用量内容。 */
export function ProfileSettings() {
  return (
    <SettingsContentColumn>
      <div className="space-y-6">
        <div id="setting-profile-profile">
          <UserProfileEditor />
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-2 flex items-center gap-2 font-medium text-foreground text-sm">
            <ShieldCheck size={16} className="text-primary" />
            数据与隐私
          </div>
          <ul className="m-0 list-disc space-y-1 pl-5 text-muted-foreground text-sm leading-6">
            <li>童伴无需注册登录，所有幼儿档案、观察记录、对话都只保存在这台电脑上。</li>
            <li>只有你发出的对话内容会发送到所配置的大模型服务（默认：阿里云百炼）用于生成回复。</li>
            <li>请使用幼儿化名与编号，不要录入身份证号、住址等真实身份信息。</li>
          </ul>
        </div>
      </div>
    </SettingsContentColumn>
  )
}
