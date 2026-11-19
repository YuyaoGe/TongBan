import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'

import ChildrenPage from '@renderer/pages/tongban/ChildrenPage'

// 童伴：幼儿档案页。?childId=child_016 直接打开某个孩子
export const Route = createFileRoute('/app/children')({
  validateSearch: (search: Record<string, unknown>): { childId?: string } =>
    typeof search.childId === 'string' ? { childId: search.childId } : {},
  component: ChildrenRoute
})

function ChildrenRoute() {
  const { childId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const onChildChange = useCallback(
    (id?: string) => void navigate({ search: id ? { childId: id } : {}, replace: true }),
    [navigate]
  )
  return <ChildrenPage childId={childId} onChildChange={onChildChange} />
}
