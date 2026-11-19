import '@renderer/assets/styles/index.css'
import '@renderer/assets/styles/tailwind.css'
// 童伴主题：必须在 tailwind/ui 令牌之后加载，覆盖其表面色
import '@renderer/assets/styles/tongban.css'
import { createRoot } from 'react-dom/client'

import { prepareWindow } from '@renderer/windows/prepareWindow'

import MainApp from './MainApp'

await prepareWindow({ preference: 'all' })

const root = createRoot(document.getElementById('root') as HTMLElement)
root.render(<MainApp />)
