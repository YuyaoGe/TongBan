/**
 * 童伴：活动反馈的照片 / 视频画面识别。
 *
 * 育儿助手的运行时（pi-durable）只接收文字，图片附件到不了模型。因此在保存反馈时，
 * 由主进程直接调用百炼视觉模型（OpenAI 兼容接口），把照片和视频抽帧转成一段客观的中文描述，
 * 存进反馈记录和知识库，并随反馈一起发给助手。
 */
import { loggerService } from '@logger'
import { providerService } from '@main/data/services/ProviderService'

import { BAILIAN_BASE_URL, BAILIAN_PROVIDER_ID, DEFAULT_CHAT_MODEL } from './TongbanBootstrapService'

const logger = loggerService.withContext('TongbanVision')

const MAX_FRAMES = 10

export interface DescribeInput {
  childName: string
  ageText: string
  activity: string
  teacherText: string
  /** 每项：{ label, base64 }，base64 为 JPEG */
  frames: Array<{ label: string; base64: string }>
}

function apiKey(): string | null {
  try {
    const keys = providerService.getApiKeys(BAILIAN_PROVIDER_ID, { enabled: true })
    return keys[0]?.key ?? null
  } catch {
    return null
  }
}

export async function describeFeedbackMedia(input: DescribeInput): Promise<string> {
  const frames = input.frames.slice(0, MAX_FRAMES)
  if (frames.length === 0) return ''
  const key = apiKey()
  if (!key) {
    logger.warn('未配置百炼 API Key，跳过画面识别')
    return ''
  }

  const instruction = [
    `下面是托育老师在活动后拍的照片或视频截帧，被观察的孩子是「${input.childName}」（${input.ageText}）。`,
    `活动：${input.activity || '未填写'}。老师的文字记录：${input.teacherText || '无'}。`,
    '请用简体中文，客观描述画面里能看到的内容，每张图一行，以“【标签】”开头：',
    '孩子在做什么动作、手部/身体姿势、使用了什么材料、表情与情绪线索、与成人或同伴的互动、环境与安全隐患。',
    '要求：只写看得到的事实，看不清就写“看不清”；不要推断能力水平，不做诊断；画面中如有多个孩子，',
    '只能根据老师记录推测谁是被观察者，不确定时注明“无法确定哪位是该孩子”。最后用一行“【总体】”概括。'
  ].join('\n')

  const content: Array<Record<string, unknown>> = [{ type: 'text', text: instruction }]
  for (const frame of frames) {
    content.push({ type: 'text', text: `【${frame.label}】` })
    content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${frame.base64}` } })
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)
  try {
    const response = await fetch(`${BAILIAN_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: DEFAULT_CHAT_MODEL,
        enable_thinking: false,
        temperature: 0.2,
        messages: [{ role: 'user', content }]
      })
    })
    if (!response.ok) {
      logger.warn('画面识别请求失败', { status: response.status, body: (await response.text()).slice(0, 300) })
      return ''
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
    return data.choices?.[0]?.message?.content?.trim() ?? ''
  } catch (error) {
    logger.warn('画面识别出错', { error })
    return ''
  } finally {
    clearTimeout(timer)
  }
}
