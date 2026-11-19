import { application } from '@application'
import type { TongbanChildConversation } from '@shared/ipc/schemas/tongban'
import { TONGBAN_AGENT_ID } from '@shared/tongban/agent'
import { sql } from 'drizzle-orm'

/**
 * 找出提到某个孩子的师幼互动会话（按名字或 child_NNN 匹配消息文字），给幼儿资料页的“咨询记录”用。
 * 只读查询，按最近活动时间倒序。
 */
export function listChildConversations(childId: string, childName: string): TongbanChildConversation[] {
  const db = application.get('DbService').getDb()
  const name = `%${childName}%`
  const id = `%${childId}%`
  const rows = db.all(sql`
    SELECT s.id AS session_id, s.name AS name, s.last_activity_at AS last_at,
           COUNT(m.id) AS hits,
           (SELECT substr(m2.searchable_text, 1, 160) FROM agent_session_message m2
              WHERE m2.session_id = s.id AND m2.role = 'user'
                AND (m2.searchable_text LIKE ${name} OR m2.searchable_text LIKE ${id})
              ORDER BY m2.created_at DESC LIMIT 1) AS snippet
    FROM agent_session s
    JOIN agent_session_message m ON m.session_id = s.id
    WHERE s.agent_id = ${TONGBAN_AGENT_ID} AND s.deleted_at IS NULL
      AND (m.searchable_text LIKE ${name} OR m.searchable_text LIKE ${id})
    GROUP BY s.id
    ORDER BY s.last_activity_at DESC
    LIMIT 50
  `) as Array<{ session_id: string; name: string; last_at: number; hits: number; snippet: string | null }>
  return rows.map((row) => ({
    sessionId: row.session_id,
    title: row.name || '未命名对话',
    lastActivityAt: new Date(Number(row.last_at)).toISOString(),
    mentions: Number(row.hits),
    snippet: (row.snippet ?? '').replace(/\s+/g, ' ').trim()
  }))
}
