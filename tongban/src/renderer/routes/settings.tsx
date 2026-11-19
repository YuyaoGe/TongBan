import { createFileRoute, redirect } from '@tanstack/react-router'

import { TONGBAN_SETTINGS_ROUTES } from '@renderer/components/settingsMenu'
import SettingsPage from '@renderer/pages/settings/SettingsPage'

const ALLOWED = new Set<string>([...TONGBAN_SETTINGS_ROUTES, '/settings', '/settings/'])

// 布局路由：SettingsPage 作为布局组件，使用 Outlet 渲染子路由
// 童伴：不在白名单里的 Cherry 设置页（MCP、技能、订阅、语音等）一律重定向到个人信息
export const Route = createFileRoute('/settings')({
  beforeLoad: ({ location }) => {
    const path = location.pathname
    const allowed = ALLOWED.has(path) || TONGBAN_SETTINGS_ROUTES.some((route) => path.startsWith(`${route}/`))
    if (!allowed) throw redirect({ to: '/settings/profile' })
  },
  component: SettingsPage
})
