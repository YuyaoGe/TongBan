import { Info, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar, AvatarImage, Button, ColFlex, EmojiAvatar } from '@cherrystudio/ui'
import { usePreference } from '@data/hooks/usePreference'
import { CommandShortcut } from '@renderer/components/command'
import useAvatar from '@renderer/hooks/useAvatar'
import { openSettingsTab } from '@renderer/services/mainWindowNavigation'
import { isEmoji } from '@renderer/utils/naming'

import { AppearanceMenu } from './layout/AppearanceMenu'

const ROW = 'h-8 min-h-8 w-full justify-start gap-2 rounded-md bg-transparent px-2 py-0 text-[13px] text-foreground leading-5'

/**
 * 童伴：头像菜单。只保留老师姓名/头像、外观、关于童伴、设置；
 * 不含 Cherry 账号登录、订阅、用量、通知中心、帮助文档与反馈等任何外部入口。
 */
export function UserAccountPanel({
  onRequestClose,
  children
}: {
  onRequestClose?: () => void
  onNotificationsOpen?: () => void
  children?: ReactNode
}) {
  const [userName] = usePreference('app.user.name')
  const { t } = useTranslation()
  const avatar = useAvatar()

  const open = (route?: string) => {
    onRequestClose?.()
    openSettingsTab(route as never)
  }

  return (
    <ColFlex className="w-56 p-1.5">
      <ColFlex className="pb-1">
        <Button
          type="button"
          variant="ghost"
          aria-label={t('settings.general.user_name.label')}
          className="h-auto min-h-9 w-full items-center justify-start gap-2 px-2 py-1 text-left"
          onClick={() => open('/settings/profile')}
          size="sm">
          <span className="flex w-4 shrink-0 items-center justify-center">
            {isEmoji(avatar) ? (
              <EmojiAvatar size={20} fontSize={12} className="shrink-0">
                {avatar}
              </EmojiAvatar>
            ) : (
              <Avatar className="size-5 shrink-0 rounded-full">
                <AvatarImage src={avatar} className="object-cover" />
              </Avatar>
            )}
          </span>
          <ColFlex className="min-w-0 flex-1 gap-0">
            <span className="truncate font-medium text-[13px] text-foreground leading-[18px]">
              {userName || '老师'}
            </span>
            <span className="truncate text-muted-foreground text-xs leading-4">童伴 · 本机使用，无需登录</span>
          </ColFlex>
        </Button>
      </ColFlex>
      <ColFlex className="border-border-subtle gap-0.5 border-t py-1">
        <AppearanceMenu onRequestClose={onRequestClose} />
        {children}
        <Button className={ROW} onClick={() => open('/settings/about')} size="sm" variant="ghost">
          <Info className="!text-muted-foreground size-4" aria-hidden />
          <span className="min-w-0 flex-1 text-left">关于童伴</span>
        </Button>
      </ColFlex>
      <ColFlex className="border-border-subtle border-t pt-1">
        <Button className={ROW} onClick={() => open()} size="sm" variant="ghost">
          <Settings className="!text-muted-foreground size-4" aria-hidden />
          <span className="min-w-0 flex-1 text-left">{t('common.settings')}</span>
          <CommandShortcut
            command="app.settings.open"
            className="ml-auto h-auto min-w-0 rounded-none bg-transparent p-0 text-[13px] shadow-none"
          />
        </Button>
      </ColFlex>
    </ColFlex>
  )
}
