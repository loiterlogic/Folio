import type { AiSettings, WordInsight } from '../types/ai';
import type { AgentBrief, AgentPassagePayload, AgentGradePayload } from '../types/agent';
import { sanitizeAiSettings } from './aiStorage';
import {
  requestAgentGrade as requestDeepSeekAgentGrade,
  requestAgentPassage as requestDeepSeekAgentPassage,
  requestWordInsight as requestDeepSeekWordInsight,
} from '../../server/aiService';

const AI_DIRECT = import.meta.env.VITE_AI_DIRECT === 'true';

export class AiClientError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'AiClientError';
    this.status = status;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function postJson<T>(
  path: string,
  body: Record<string, unknown>,
  options: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException('AI 请求超时', 'TimeoutError')),
    options.timeoutMs ?? 90000,
  );
  const abortFromCaller = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => null)) as
      | { error?: string; message?: string }
      | null;

    if (!response.ok) {
      throw new AiClientError(
        payload?.error || payload?.message || `AI 服务返回 ${response.status}`,
        response.status,
      );
    }

    if (!payload) {
      throw new AiClientError('AI 服务返回了空响应');
    }

    return payload as T;
  } catch (error) {
    if (error instanceof AiClientError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiClientError('AI 生成已取消');
    }
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new AiClientError('AI 生成超时，请稍后重试');
    }
    throw new AiClientError(
      error instanceof Error ? error.message : '网络异常，无法连接 AI 服务',
    );
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function generateWordInsight(
  params: {
    settings: AiSettings;
    word: { id: string; word: string; meaning: string };
    bookName: string;
  },
  options?: RequestOptions,
): Promise<WordInsight> {
  const settings = sanitizeAiSettings(params.settings).deepseek;
  if (!settings.apiKey) {
    throw new AiClientError('请先在设置中填写 DeepSeek API Key', 401);
  }

  if (AI_DIRECT) {
    return requestDeepSeekWordInsight({
      settings,
      word: { word: params.word.word, meaning: params.word.meaning },
      bookName: params.bookName,
    });
  }

  return postJson<WordInsight>(
    '/api/ai/word-insight',
    {
      settings,
      word: params.word,
      bookName: params.bookName,
    },
    options,
  );
}

export async function generateAgentPassage(
  params: {
    settings: AiSettings;
    level: string;
    topic: string;
    passageIndex: number;
    passageCount: number;
    minWords: number;
    maxWords: number;
    avoidTopics: string[];
    words: Array<{ id: string; word: string; pos: string; meaning: string }>;
    brief?: AgentBrief;
    mode?: 'generate' | 'repair';
    missed?: string[];
    difficultyIssues?: string[];
  },
  options?: RequestOptions,
): Promise<AgentPassagePayload> {
  const settings = sanitizeAiSettings(params.settings).deepseek;
  if (!settings.apiKey) {
    throw new AiClientError('请先在设置中填写 DeepSeek API Key', 401);
  }

  const body = { ...params, settings };

  if (AI_DIRECT) {
    const { payload } = await requestDeepSeekAgentPassage(body);
    return payload as unknown as AgentPassagePayload;
  }

  return postJson<AgentPassagePayload>('/api/ai/agent-passage', body, {
    ...options,
    timeoutMs: options?.timeoutMs ?? 120000,
  });
}

export async function generateAgentGrade(
  params: {
    settings: AiSettings;
    level: string;
    passage: string;
    coverage: Array<{ word: string; meaning: string }>;
    sentences: Array<{ original: string; userTranslation: string }>;
  },
  options?: RequestOptions,
): Promise<AgentGradePayload> {
  const settings = sanitizeAiSettings(params.settings).deepseek;
  if (!settings.apiKey) {
    throw new AiClientError('请先在设置中填写 DeepSeek API Key', 401);
  }

  const body = { ...params, settings };

  if (AI_DIRECT) {
    const { payload } = await requestDeepSeekAgentGrade(body);
    return payload as unknown as AgentGradePayload;
  }

  return postJson<AgentGradePayload>('/api/ai/agent-grade', body, {
    ...options,
    timeoutMs: options?.timeoutMs ?? 120000,
  });
}

export function describeAiError(error: unknown): string {
  if (error instanceof AiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'AI 生成失败，请稍后重试';
}
