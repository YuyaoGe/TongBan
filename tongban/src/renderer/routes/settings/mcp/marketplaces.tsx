import { createFileRoute, redirect } from '@tanstack/react-router'

export function redirectToMcpSources() {
  throw redirect({ to: '/settings/mcp/servers' })
}

export const Route = createFileRoute('/settings/mcp/marketplaces')({ beforeLoad: redirectToMcpSources })
