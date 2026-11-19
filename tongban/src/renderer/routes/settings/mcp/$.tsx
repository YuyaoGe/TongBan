import { createFileRoute, redirect } from '@tanstack/react-router'

import { MCP_PROVIDER_ENTRIES } from '@renderer/utils/mcpDiscovery'

export function redirectToMcpProvider(providerKey: string | undefined) {
  const provider = MCP_PROVIDER_ENTRIES.find(({ key }) => key === providerKey)
  if (!provider) throw redirect({ to: '/settings/mcp/servers' })
  // 童伴：已移除市场页，统一回到 MCP 服务器列表
  throw redirect({ to: '/settings/mcp/servers' })
}

export const Route = createFileRoute('/settings/mcp/$')({
  beforeLoad: ({ params }) => redirectToMcpProvider(params._splat)
})
