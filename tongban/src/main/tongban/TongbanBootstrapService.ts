import fs from 'node:fs'
import { app } from 'electron'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import { BaseService, DependsOn, Injectable, Phase, ServicePhase } from '@main/core/lifecycle'
import { agentService } from '@main/data/services/AgentService'
import { agentSessionService } from '@main/data/services/AgentSessionService'
import { assistantDataService } from '@main/data/services/AssistantService'
import { knowledgeBaseService } from '@main/data/services/KnowledgeBaseService'
import { modelService } from '@main/data/services/ModelService'
import { providerRegistryService } from '@main/data/services/ProviderRegistryService'
import { providerService } from '@main/data/services/ProviderService'
import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID } from '@shared/data/presets/cherryai'
import { createUniqueModelId } from '@shared/data/types/model'
import { AGENT_WORKSPACE_TYPE } from '@shared/data/api/schemas/agentWorkspaces'
import {
  TONGBAN_AGENT_AVATAR,
  TONGBAN_AGENT_DESCRIPTION,
  TONGBAN_AGENT_ID,
  TONGBAN_AGENT_INSTRUCTIONS,
  TONGBAN_AGENT_NAME
} from '@shared/tongban/agent'
import { LATEST_PRIVACY_POLICY_VERSION } from '@shared/utils/constants'

const logger = loggerService.withContext('TongbanBootstrap')

/** 童伴默认使用阿里云百炼（北京）OpenAI 兼容接口。 */
export const BAILIAN_PROVIDER_ID = 'dashscope'
export const BAILIAN_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'

interface TongbanModelSpec {
  modelId: string
  name: string
  capabilities: string[]
  inputModalities?: string[]
  embedding?: boolean
}

/** 默认对话模型选便宜的 flash；qwen4-max 保留为可选的高质量模型。 */
const MODELS: TongbanModelSpec[] = [
  {
    modelId: 'qwen3.8-flash',
    name: 'Qwen3.8 Flash（默认）',
    capabilities: ['function-call', 'image-recognition', 'structured-output'],
    inputModalities: ['text', 'image']
  },
  {
    modelId: 'qwen3.7-plus',
    name: 'Qwen3.7 Plus',
    capabilities: ['function-call', 'image-recognition', 'structured-output'],
    inputModalities: ['text', 'image']
  },
  {
    modelId: 'qwen4-max',
    name: 'Qwen4 Max（高质量，较贵）',
    capabilities: ['function-call', 'image-recognition', 'structured-output', 'reasoning'],
    inputModalities: ['text', 'image', 'video']
  },
  { modelId: 'text-embedding-v4', name: 'Text Embedding v4', capabilities: ['embedding'], embedding: true }
]

export const DEFAULT_CHAT_MODEL = 'qwen3.8-flash'
export const DEFAULT_EMBEDDING_MODEL = 'text-embedding-v4'

/** 童伴：老师用的智能体不需要命令行、改文件、写脚本，这些工具会把代码和审批弹窗暴露给老师。 */
export const TONGBAN_DISABLED_TOOLS = ['bash', 'powershell', 'edit', 'write', 'read', 'codemode']

export const TONGBAN_KNOWLEDGE_BASES = [
  { name: '课程资源库', seedSubdir: 'courses' },
  { name: '幼儿档案', seedSubdir: 'children' }
] as const

/**
 * 读取百炼 API Key：优先环境变量，其次用户数据目录下的 tongban.config.json。
 * Key 只存在本机，不进代码仓库。
 */
function readApiKey(): string | null {
  const fromEnv = process.env.TONGBAN_DASHSCOPE_API_KEY || process.env.DASHSCOPE_API_KEY
  if (fromEnv?.trim()) return fromEnv.trim()
  try {
    const file = path.join(application.getPath('app.userdata'), 'tongban.config.json')
    if (!fs.existsSync(file)) return null
    const config = JSON.parse(fs.readFileSync(file, 'utf8')) as { dashscopeApiKey?: string }
    return config.dashscopeApiKey?.trim() || null
  } catch (error) {
    logger.warn('读取 tongban.config.json 失败', { error })
    return null
  }
}

/**
 * 童伴首次启动配置：把百炼设为默认服务商、注册模型、设默认模型、跳过 Cherry 的引导页、关闭数据收集。
 * 幂等：每次启动都会校正一遍，已存在的配置不会重复写入。
 */
@Injectable('TongbanBootstrapService')
@ServicePhase(Phase.WhenReady)
@DependsOn(['DbService', 'PreferenceService'])
export class TongbanBootstrapService extends BaseService {
  // onInit 在主窗口加载前完成，避免先闪出 Cherry 的引导页
  protected async onInit(): Promise<void> {
    try {
      await this.bootstrap()
    } catch (error) {
      logger.error('童伴初始化失败', error as Error)
    }
  }

  /** 知识库依赖 KnowledgeService，放在全部服务就绪后执行，不阻塞窗口加载。 */
  protected async onAllReady(): Promise<void> {
    try {
      await this.ensureKnowledgeBases()
    } catch (error) {
      logger.error('童伴知识库初始化失败', error as Error)
    }
  }

  /**
   * 确保“课程资源库”“幼儿档案”两个知识库存在，首次创建时导入种子数据目录，并绑定到童伴智能体。
   * 种子目录：开发期用 TONGBAN_SEED_DIR 指向项目根 data/kb；安装包内用 Resources/kb。
   */
  private async ensureKnowledgeBases(): Promise<void> {
    const seedDir =
      process.env.TONGBAN_SEED_DIR ?? (app.isPackaged ? path.join(process.resourcesPath, 'kb') : null)
    const existing = knowledgeBaseService.list({ page: 1, limit: 200 } as never).items
    const ids: string[] = []
    for (const spec of TONGBAN_KNOWLEDGE_BASES) {
      let base = existing.find((b) => b.name === spec.name)
      if (!base) {
        const created = await application.get('KnowledgeService').createBase({
          name: spec.name,
          embeddingModelId: createUniqueModelId(BAILIAN_PROVIDER_ID, DEFAULT_EMBEDDING_MODEL),
          dimensions: 1024
        })
        base = created as never
        await this.seedBase(created.id, spec, seedDir, '已创建知识库并导入种子数据')
      } else if ((base as { itemCount?: number }).itemCount === 0) {
        // 之前创建过但没导进数据（例如开发期还没准备种子目录），这里补导一次
        await this.seedBase((base as { id: string }).id, spec, seedDir, '知识库为空，补导种子数据')
      }
      ids.push((base as { id: string }).id)
    }
    const agent = agentService.getAgent(TONGBAN_AGENT_ID)
    if (agent && ids.some((id) => !agent.knowledgeBaseIds?.includes(id))) {
      const merged = Array.from(new Set([...(agent.knowledgeBaseIds ?? []), ...ids]))
      agentService.updateAgent(TONGBAN_AGENT_ID, { knowledgeBaseIds: merged } as never)
      logger.info('已为童伴智能体绑定知识库', { knowledgeBaseIds: merged })
    }
  }

  private async seedBase(
    baseId: string,
    spec: (typeof TONGBAN_KNOWLEDGE_BASES)[number],
    seedDir: string | null,
    message: string
  ): Promise<void> {
    if (!seedDir) return
    const dir = path.join(seedDir, spec.seedSubdir)
    if (!fs.existsSync(dir)) {
      logger.warn('未找到种子目录，跳过导入', { name: spec.name, dir })
      return
    }
    await application.get('KnowledgeService').addItems(baseId, [{ type: 'directory', data: { source: dir } }] as never)
    logger.info(message, { name: spec.name, dir })
  }

  private async bootstrap(): Promise<void> {
    const preferences = application.get('PreferenceService')

    // 儿童数据场景：一律关闭产品数据收集，并视为已同意当前隐私协议版本，避免弹窗。
    await preferences.setMultiple({
      'app.privacy.data_collection.enabled': false,
      'app.privacy.policy_version': LATEST_PRIVACY_POLICY_VERSION
    })

    // 童伴只保留“工作”和“课程资源库”两个入口；旧配置里残留的翻译、绘画等入口一并清掉
    const shortcuts = preferences.get('ui.sidebar_shortcut') ?? []
    const allowed = new Set(['agents', 'children', 'knowledge'])
    const resourceOf = (item: unknown) =>
      (item as { target?: { locator?: { providerId?: string; resourceId?: string } } }).target?.locator
    const pruned = shortcuts.filter((item) => {
      const locator = resourceOf(item)
      return locator?.providerId !== 'core.app' || allowed.has(locator.resourceId ?? '')
    })
    // 老版本没有“幼儿档案”入口：插到“师幼互动”后面
    if (!pruned.some((item) => resourceOf(item)?.resourceId === 'children')) {
      const at = pruned.findIndex((item) => resourceOf(item)?.resourceId === 'agents')
      pruned.splice(at + 1, 0, {
        id: 'sidebar-shortcut:core.app:children',
        target: { kind: 'resource', locator: { providerId: 'core.app', resourceId: 'children' } },
        type: 'shortcut'
      } as never)
    }
    if (JSON.stringify(pruned) !== JSON.stringify(shortcuts)) await preferences.set('ui.sidebar_shortcut', pruned)

    // 童伴主色：旧数据仍是 Cherry 绿时改为童伴青绿
    if (preferences.get('ui.theme_user.color_primary') === '#00b96b')
      await preferences.set('ui.theme_user.color_primary', '#2F9C8A')

    // 童伴：关闭自动更新、官方公告推送（均会连接 Cherry 服务器）
    for (const key of ['app.dist.auto_update.enabled', 'app.notification.center.official.enabled'] as const) {
      if (preferences.get(key) !== false) await preferences.set(key, false as never)
    }

    const apiKey = readApiKey()
    if (!apiKey) {
      logger.warn('未找到百炼 API Key（TONGBAN_DASHSCOPE_API_KEY 或 tongban.config.json），保留引导页让用户手动配置')
      return
    }

    this.configureProvider(apiKey)
    this.ensureModels()

    const chatModel = createUniqueModelId(BAILIAN_PROVIDER_ID, DEFAULT_CHAT_MODEL)
    const current = preferences.get('chat.default_model_id')
    const updates: Record<string, unknown> = {}
    if (!current || current === CHERRYAI_DEFAULT_UNIQUE_MODEL_ID) updates['chat.default_model_id'] = chatModel
    // Cherry 默认把会话命名指向 CherryAI 免费模型，未登录时会报 “CherryAI client secret is not configured”，
    // 这里统一改指百炼模型。
    const quickModel = preferences.get('feature.quick_assistant.model_id')
    if (!quickModel || String(quickModel).startsWith('cherryai')) updates['feature.quick_assistant.model_id'] = chatModel
    if (!preferences.get('feature.translate.model_id')) updates['feature.translate.model_id'] = chatModel
    if (!preferences.get('chat.context_settings.compress.model_id'))
      updates['chat.context_settings.compress.model_id'] = chatModel
    if (preferences.get('app.onboarding.provider_setup.status') === 'pending')
      updates['app.onboarding.provider_setup.status'] = 'completed'
    if (Object.keys(updates).length > 0) await preferences.setMultiple(updates as never)

    this.retargetSeededAssistants(chatModel)
    this.ensureTeacherAgent(chatModel)
    logger.info('童伴初始化完成', { provider: BAILIAN_PROVIDER_ID, defaultModel: chatModel })
  }

  private configureProvider(apiKey: string): void {
    const provider = providerService.getByProviderId(BAILIAN_PROVIDER_ID)
    const baseUrlOk = provider.endpointConfigs?.['openai-chat-completions']?.baseUrl === BAILIAN_BASE_URL
    if (!baseUrlOk || !provider.isEnabled || provider.name !== '阿里云百炼') {
      providerService.update(BAILIAN_PROVIDER_ID, {
        name: '阿里云百炼',
        defaultChatEndpoint: 'openai-chat-completions',
        endpointConfigs: {
          'openai-chat-completions': { baseUrl: BAILIAN_BASE_URL },
          'openai-responses': { baseUrl: BAILIAN_BASE_URL }
        },
        isEnabled: true
      } as never)
    }
    const keys = providerService.getApiKeys(BAILIAN_PROVIDER_ID)
    if (!keys.some((entry) => entry.key === apiKey)) {
      providerService.addApiKey(BAILIAN_PROVIDER_ID, apiKey, '童伴默认')
    }
    // 童伴：停用 Cherry 自带的 CherryAI 免费/订阅服务商，模型选择器里不再出现
    for (const id of ['cherryai', 'cherryai-subscription', 'cherryin']) {
      try {
        if (providerService.getByProviderId(id).isEnabled) providerService.update(id, { isEnabled: false } as never)
      } catch {
        // 不存在则忽略
      }
    }
  }

  private ensureModels(): void {
    const existing = new Set(modelService.list({ providerId: BAILIAN_PROVIDER_ID }).map((m) => m.apiModelId ?? m.id))
    const missing = MODELS.filter(
      (spec) => !existing.has(spec.modelId) && !existing.has(createUniqueModelId(BAILIAN_PROVIDER_ID, spec.modelId))
    )
    if (missing.length === 0) return
    modelService.create(
      missing.map((spec) => {
        let registryData
        try {
          registryData = providerRegistryService.lookupModel(BAILIAN_PROVIDER_ID, spec.modelId)
        } catch {
          registryData = undefined
        }
        return {
          dto: {
            providerId: BAILIAN_PROVIDER_ID,
            modelId: spec.modelId,
            name: spec.name,
            group: spec.embedding ? '向量模型' : '对话模型',
            capabilities: spec.capabilities,
            inputModalities: spec.inputModalities,
            endpointTypes: [spec.embedding ? 'openai-embeddings' : 'openai-chat-completions'],
            supportsStreaming: !spec.embedding
          },
          registryData
        } as never
      })
    )
  }

  /** 童伴唯一的内置智能体：师幼互动助手。已存在时同步名称、头像和提示词（提示词以代码为准）。 */
  private ensureTeacherAgent(modelId: string): void {
    // 童伴只有一个内置的师幼互动助手：清掉以前误建的空智能体（菜单已不提供“新增育儿助手”）
    for (const other of agentService.listAgents({ limit: 200 }).agents ?? []) {
      if (other.id !== TONGBAN_AGENT_ID) {
        try {
          agentService.deleteAgent(other.id, { deleteSessions: true, permanent: true })
          logger.info('已清理多余的育儿助手', { id: other.id, name: other.name })
        } catch (error) {
          logger.warn('清理多余育儿助手失败', { id: other.id, error })
        }
      }
    }

    const agent = agentService.getAgent(TONGBAN_AGENT_ID)
    if (agent) {
      // 老师把会话都删掉后，列表会变成“暂无任务”，这里保证至少留一个空白会话
      const sessions = agentSessionService.listAddressableByCursor({ agentId: TONGBAN_AGENT_ID, limit: 1 })
      if (sessions.items.length === 0) {
        agentSessionService.create({
          agentId: TONGBAN_AGENT_ID,
          name: '',
          workspace: { type: AGENT_WORKSPACE_TYPE.SYSTEM }
        } as never)
      }
    }
    if (!agent) {
      agentService.createAgentWithId(TONGBAN_AGENT_ID, {
        type: 'pi-durable',
        name: TONGBAN_AGENT_NAME,
        description: TONGBAN_AGENT_DESCRIPTION,
        instructions: TONGBAN_AGENT_INSTRUCTIONS,
        model: modelId,
        disabledTools: TONGBAN_DISABLED_TOOLS,
        configuration: { avatar: TONGBAN_AGENT_AVATAR, permission_mode: 'default', bootstrap_completed: true }
      } as never)
      agentSessionService.create({
        agentId: TONGBAN_AGENT_ID,
        name: '',
        workspace: { type: AGENT_WORKSPACE_TYPE.SYSTEM }
      } as never)
      logger.info('已创建童伴师幼互动助手')
      return
    }
    const disabled = new Set(agent.disabledTools ?? [])
    const toolsOk = TONGBAN_DISABLED_TOOLS.every((name) => disabled.has(name))
    if (agent.instructions !== TONGBAN_AGENT_INSTRUCTIONS || agent.name !== TONGBAN_AGENT_NAME || !toolsOk) {
      agentService.updateAgent(TONGBAN_AGENT_ID, {
        disabledTools: Array.from(new Set([...disabled, ...TONGBAN_DISABLED_TOOLS])),
        name: TONGBAN_AGENT_NAME,
        description: TONGBAN_AGENT_DESCRIPTION,
        instructions: TONGBAN_AGENT_INSTRUCTIONS
      } as never)
    }
  }

  /** Cherry 内置的默认助手指向 cherryai::qwen（需要登录 Cherry 云），改为百炼模型。 */
  private retargetSeededAssistants(modelId: string): void {
    const { items } = assistantDataService.list({ limit: 500, page: 1 } as never)
    for (const assistant of items) {
      if (!assistant.modelId || assistant.modelId === CHERRYAI_DEFAULT_UNIQUE_MODEL_ID) {
        assistantDataService.update(assistant.id, { modelId } as never)
      }
    }
  }
}
