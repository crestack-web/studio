/**
 * OpenAI-compatible chat completions client for self-hosted open models
 * (e.g. gpt-oss-20b served by vLLM on a dedicated GPU VM).
 *
 * Activated only when MO_AI_BASE_URL is set. Mistral stays the default and
 * automatic fallback so existing deployments keep working unchanged.
 */

export type ReasoningEffort = 'low' | 'medium' | 'high';

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; imageUrl?: string; image_url?: { url: string } }
      >;
}

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort: ReasoningEffort;
}

export function getOpenAICompatibleConfig(): OpenAICompatibleConfig {
  const effort = process.env.MO_AI_REASONING_EFFORT?.toLowerCase();
  const reasoningEffort: ReasoningEffort =
    effort === 'medium' || effort === 'high' ? effort : 'low';

  return {
    baseUrl: (process.env.MO_AI_BASE_URL || '').trim().replace(/\/+$/, ''),
    apiKey: (process.env.MO_AI_API_KEY || '').trim(),
    model: (process.env.MO_AI_MODEL || 'openai/gpt-oss-20b').trim(),
    reasoningEffort,
  };
}

export function isOpenAICompatibleConfigured(): boolean {
  return Boolean(getOpenAICompatibleConfig().baseUrl);
}

function completionUrl(baseUrl: string): string {
  return baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;
}

/** Convert Mistral SDK content parts to OpenAI chat-completions format. */
function normalizeMessages(messages: OpenAIChatMessage[]): Array<{
  role: string;
  content: unknown;
}> {
  return messages.map((message) => {
    if (typeof message.content === 'string') {
      return { role: message.role, content: message.content };
    }
    return {
      role: message.role,
      content: message.content.map((part) => {
        if (part.type === 'text') {
          return { type: 'text', text: part.text };
        }
        const url =
          part.image_url?.url ||
          (part.imageUrl ? `data:image/jpeg;base64,${part.imageUrl}` : '');
        return { type: 'image_url', image_url: { url } };
      }),
    };
  });
}

function extractText(data: any): string {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (part?.type === 'text' ? part.text : ''))
      .join('');
  }
  return typeof data?.output_text === 'string' ? data.output_text : '';
}

export async function completeWithOpenAICompatible(params: {
  messages: OpenAIChatMessage[];
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<{ text: string; model: string; provider: 'openai-compatible' }> {
  const config = getOpenAICompatibleConfig();
  if (!config.baseUrl) {
    throw new Error('MO_AI_BASE_URL is not configured');
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 45000
  );

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    const response = await fetch(completionUrl(config.baseUrl), {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        messages: normalizeMessages(params.messages),
        reasoning_effort: config.reasoningEffort,
        stream: false,
        ...(params.maxTokens ? { max_tokens: params.maxTokens } : {}),
      }),
    });

    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 400);
      throw new Error(
        `Self-hosted AI returned ${response.status}: ${detail || response.statusText}`
      );
    }

    const data = await response.json();
    return {
      text: extractText(data),
      model: data?.model || config.model,
      provider: 'openai-compatible',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** Lightweight reachability probe used by the AI health endpoint. */
export async function probeOpenAICompatible(): Promise<{
  ok: boolean;
  model: string;
  latencyMs: number;
  error?: string;
}> {
  const config = getOpenAICompatibleConfig();
  const started = Date.now();
  try {
    const result = await completeWithOpenAICompatible({
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      timeoutMs: 10000,
      maxTokens: 16,
    });
    return {
      ok: true,
      model: result.model,
      latencyMs: Date.now() - started,
    };
  } catch (error: any) {
    return {
      ok: false,
      model: config.model,
      latencyMs: Date.now() - started,
      error: error?.name === 'AbortError'
        ? 'Request timed out'
        : String(error?.message || error).slice(0, 300),
    };
  }
}
