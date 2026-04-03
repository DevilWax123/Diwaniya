/**
 * OpenRouter client for Qwen3.6 Plus with Reasoning support
 * Uses OpenRouter's OpenAI-compatible API to access Alibaba's Qwen3.6 Plus model
 * Docs: https://openrouter.ai/docs
 */

export interface OpenRouterMessage {
  role: "system" | "user" | "assistant";
  content: string;
  reasoning_details?: Array<{
    type: "thinking" | "redacted_thinking";
    thinking?: string;
    data?: string;
  }>;
}

interface OpenRouterChatPayload {
  model: string;
  messages: OpenRouterMessage[];
  temperature?: number;
  max_tokens?: number;
  reasoning?: {
    enabled: boolean;
  };
}

interface OpenRouterChoice {
  message: OpenRouterMessage;
  finish_reason: string;
  index: number;
}

interface OpenRouterResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenRouterChoice[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// Qwen3.6 Plus model ID on OpenRouter (free tier available)
const DEFAULT_MODEL = "qwen/qwen-3.6-plus:free";

export interface QwenChatResponse {
  content: string;
  reasoning_details?: Array<{
    type: "thinking" | "redacted_thinking";
    thinking?: string;
    data?: string;
  }>;
}

/**
 * Chat with Qwen3.6 Plus via OpenRouter with reasoning support
 * Requires OPENROUTER_API_KEY environment variable
 */
export async function qwenChat(params: {
  messages: OpenRouterMessage[];
  model?: string;
  temperature?: number;
  enableReasoning?: boolean;
}): Promise<QwenChatResponse> {
  const { messages, model = DEFAULT_MODEL, temperature = 0.7, enableReasoning = true } = params;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY environment variable is required");
  }

  const payload: OpenRouterChatPayload = {
    model,
    messages,
    temperature,
    max_tokens: 2000, // Increased for reasoning
    reasoning: enableReasoning ? { enabled: true } : undefined,
  };

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
        "X-Title": "OpenCode Go",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000), // 120s timeout for reasoning
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`OpenRouter API error: ${res.status} - ${errorText}`);
    }

    const data: OpenRouterResponse = await res.json();
    const message = data.choices[0]?.message;
    
    return {
      content: message?.content ?? "",
      reasoning_details: message?.reasoning_details,
    };
  } catch (err) {
    if (err instanceof Error) {
      throw new Error(`Qwen chat failed: ${err.message}`);
    }
    throw new Error("Qwen chat failed: Unknown error");
  }
}

export { DEFAULT_MODEL };
