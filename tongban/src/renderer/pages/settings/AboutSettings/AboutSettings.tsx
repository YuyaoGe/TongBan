import tongbanLogo from '@renderer/assets/images/tongban-logo.svg'
import { SettingsContentColumn } from '@renderer/components/SettingsPrimitives'
import { ipcApi } from '@renderer/ipc'
import { useEffect, useState } from 'react'

const ROWS: Array<[string, string]> = [
  ['所属课题', '国家重点研发计划 课题三（2025YFC3309703）任务二：基于多模态大语言模型的生成式师幼互动智能体'],
  ['研发单位', '中国科学院计算技术研究所'],
  ['服务对象', '托育机构老师（幼儿不直接使用屏幕）'],
  ['当前阶段', '演示版：画像与课程为模拟/示例数据，未进行模型训练'],
  ['开源许可', '基于开源项目 Cherry Studio 改造，遵循 AGPL-3.0 许可证']
]

/** 童伴“关于”页：只展示童伴自身信息，不含任何外部链接、更新检查与反馈入口。 */
export default function AboutSettings() {
  const [version, setVersion] = useState('')
  useEffect(() => {
    void ipcApi.request('app.get_info').then((info) => setVersion(info.version))
  }, [])

  return (
    <SettingsContentColumn>
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <img src={tongbanLogo} alt="童伴" className="size-20" />
        <div className="font-semibold text-2xl text-foreground">童伴</div>
        <div className="text-muted-foreground text-sm">师幼互动智能体 · 演示版 {version && `v${version}`}</div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {ROWS.map(([label, value]) => (
          <div key={label} className="flex gap-4 border-border-subtle border-b px-5 py-3 text-sm last:border-b-0">
            <div className="w-20 shrink-0 text-muted-foreground">{label}</div>
            <div className="text-foreground leading-6">{value}</div>
          </div>
        ))}
      </div>
    </SettingsContentColumn>
  )
}
