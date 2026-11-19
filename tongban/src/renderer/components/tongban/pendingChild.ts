/**
 * 童伴：从幼儿资料页“就 TA 提问”跳回师幼互动时，记下要预选的孩子。
 * - 欢迎页挂载/收到事件时取走它并选中该孩子；
 * - 如果当前会话已经有消息（欢迎页没显示），AgentPage 负责新开一个空会话。
 */
const EVENT = 'tongban:ask-child'
let pending: string | null = null
let welcomeMounted = 0

export function askAboutChild(childId: string): void {
  pending = childId
  window.dispatchEvent(new CustomEvent(EVENT))
}

export function peekPendingChild(): string | null {
  return pending
}

export function takePendingChild(): string | null {
  const id = pending
  pending = null
  return id
}

export function onAskChild(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}

export function markWelcomeMounted(mounted: boolean): void {
  welcomeMounted += mounted ? 1 : -1
}

export function isWelcomeMounted(): boolean {
  return welcomeMounted > 0
}
