/**
 * SchoolSoul OS — V27.0 Server-Side AI Provider Abstraction
 *
 * - Keeps GEMINI_API_KEY strictly on the server (never sent to browser or logged).
 * - Uses @google/genai Interactions API (`ai.interactions.create`) with `store: false`
 *   so prompts are not retained upstream.
 * - Minimizes / redacts direct PII and excludes safeguarding/medical lines before sending.
 * - Tracks latency, approximate token usage, and estimated cost metadata only.
 * - Never fabricates AI output: when unavailable or failing, returns `aiGenerated: false`
 *   with an honest provider status so routes can return clearly labeled deterministic metrics.
 */

import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

export interface AiProviderHealth {
  provider: 'GOOGLE_GEMINI';
  model: string;
  configured: boolean;
  status: 'CONFIGURED_READY' | 'UNAVAILABLE_NO_API_KEY';
  storeDisabledByDefault: true;
  piiMinimizationEnabled: true;
  autonomousDecisionsAllowed: false;
}

export interface AiCompletionRequest {
  schoolId: string;
  userId: string;
  featureKey: string;
  systemInstruction: string;
  contextText: string;
  userQuery: string;
  timeoutMs?: number;
  forceUnavailable?: boolean;
}

export interface AiCompletionResult {
  ok: boolean;
  aiGenerated: boolean;
  fallbackUsed: boolean;
  provider: string;
  providerStatus: 'OK' | 'UNAVAILABLE_NO_API_KEY' | 'PROVIDER_ERROR' | 'RATE_LIMITED';
  modelName: string;
  text: string | null;
  errorMessage: string | null;
  promptSha256: string;
  latencyMs: number;
  tokenEstimate: number;
  estimatedCostUsd: number;
  piiMinimized: true;
  redactedFieldsCount: number;
}

// Per-user sliding window rate guard (20 requests / minute)
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(bucketKey: string, maxRequests = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxRequests) {
    rateBuckets.set(bucketKey, prev);
    return false;
  }
  prev.push(now);
  rateBuckets.set(bucketKey, prev);
  return true;
}

export function getAiProviderHealth(): AiProviderHealth {
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  return {
    provider: 'GOOGLE_GEMINI',
    model: DEFAULT_AI_MODEL,
    configured,
    status: configured ? 'CONFIGURED_READY' : 'UNAVAILABLE_NO_API_KEY',
    storeDisabledByDefault: true,
    piiMinimizationEnabled: true,
    autonomousDecisionsAllowed: false,
  };
}

/**
 * Strips common direct PII patterns and confidential safeguarding/medical lines
 * before any outbound AI provider request.
 */
export function minimizePromptContext(raw: string): { sanitized: string; redactedCount: number } {
  let redactedCount = 0;
  let text = String(raw || '');

  // Strip explicit safeguarding / confidential medical lines
  const lines = text.split('\n');
  const filteredLines = lines.filter((line) => {
    if (/\b(safeguarding|child protection|confidential medical|hiv status|diagnosis)\b/i.test(line)) {
      redactedCount++;
      return false;
    }
    return true;
  });
  text = filteredLines.join('\n');

  // Redact emails
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, () => {
    redactedCount++;
    return '[REDACTED_EMAIL]';
  });

  // Redact phone numbers (+256..., 07..., generic 9-14 digit numbers with optional separators)
  text = text.replace(/(?:\+?\d{1,3}[\s-]?)?(?:0?\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4})\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 13) {
      redactedCount++;
      return '[REDACTED_PHONE]';
    }
    return match;
  });

  // Redact Uganda NIN-like tokens (CM/CF + 12 alphanum)
  text = text.replace(/\bC[MF][A-Z0-9]{12}\b/gi, () => {
    redactedCount++;
    return '[REDACTED_ID]';
  });

  // Redact explicit credentials / API keys / passwords / payment card hints
  text = text.replace(
    /\b(password|passwd|secret|api[_-]?key|bearer|authorization|consumer[_-]?secret|pin|cvv)\s*[:=]\s*[^\s,;]+/gi,
    (_m, label) => {
      redactedCount++;
      return `${label}=[REDACTED_SECRET]`;
    }
  );
  text = text.replace(/\b(?:\d[ -]*?){13,16}\b/g, () => {
    redactedCount++;
    return '[REDACTED_CARD]';
  });

  return { sanitized: text, redactedCount };
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value || '').digest('hex');
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

export async function runMinimizedAiCompletion(req: AiCompletionRequest): Promise<AiCompletionResult> {
  const startedAt = Date.now();
  const minContext = minimizePromptContext(req.contextText);
  const minQuery = minimizePromptContext(req.userQuery);
  const combinedInput = `Authorized Minimized Context:\n${minContext.sanitized}\n\nRequest:\n${minQuery.sanitized}`;
  const promptSha256 = sha256Hex(`${req.schoolId}:${req.featureKey}:${minQuery.sanitized}`);
  const redactedFieldsCount = minContext.redactedCount + minQuery.redactedCount;
  const inputTokens = estimateTokens(req.systemInstruction + combinedInput);

  if (!checkRateLimit(`${req.schoolId}:${req.userId}`)) {
    return {
      ok: false,
      aiGenerated: false,
      fallbackUsed: true,
      provider: 'GOOGLE_GEMINI',
      providerStatus: 'RATE_LIMITED',
      modelName: DEFAULT_AI_MODEL,
      text: null,
      errorMessage: 'Rate limit exceeded for AI requests. Please retry shortly.',
      promptSha256,
      latencyMs: Date.now() - startedAt,
      tokenEstimate: inputTokens,
      estimatedCostUsd: 0,
      piiMinimized: true,
      redactedFieldsCount,
    };
  }

  const apiKey = req.forceUnavailable ? '' : (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      aiGenerated: false,
      fallbackUsed: true,
      provider: 'GOOGLE_GEMINI',
      providerStatus: 'UNAVAILABLE_NO_API_KEY',
      modelName: DEFAULT_AI_MODEL,
      text: null,
      errorMessage: 'External AI provider is not configured in this environment. Returning deterministic server summary instead.',
      promptSha256,
      latencyMs: Date.now() - startedAt,
      tokenEstimate: inputTokens,
      estimatedCostUsd: 0,
      piiMinimized: true,
      redactedFieldsCount,
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const timeoutMs = req.timeoutMs ?? 12_000;
    const interactionPromise = ai.interactions.create({
      model: DEFAULT_AI_MODEL,
      input: combinedInput,
      system_instruction: req.systemInstruction,
      store: false,
    });

    const interaction = await Promise.race([
      interactionPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AI_PROVIDER_TIMEOUT')), timeoutMs)
      ),
    ]);

    const outputText = (interaction as any)?.output_text?.trim() || '';
    const outTokens = outputText ? estimateTokens(outputText) : 0;
    const totalTokens = inputTokens + outTokens;
    // Indicative metadata estimate only (not billed invoice truth)
    const estimatedCostUsd = Number(((totalTokens / 1_000_000) * 0.5).toFixed(6));

    if (!outputText) {
      return {
        ok: false,
        aiGenerated: false,
        fallbackUsed: true,
        provider: 'GOOGLE_GEMINI',
        providerStatus: 'PROVIDER_ERROR',
        modelName: DEFAULT_AI_MODEL,
        text: null,
        errorMessage: 'AI provider returned an empty response. Returning deterministic server summary instead.',
        promptSha256,
        latencyMs: Date.now() - startedAt,
        tokenEstimate: totalTokens,
        estimatedCostUsd,
        piiMinimized: true,
        redactedFieldsCount,
      };
    }

    return {
      ok: true,
      aiGenerated: true,
      fallbackUsed: false,
      provider: 'GOOGLE_GEMINI',
      providerStatus: 'OK',
      modelName: DEFAULT_AI_MODEL,
      text: outputText,
      errorMessage: null,
      promptSha256,
      latencyMs: Date.now() - startedAt,
      tokenEstimate: totalTokens,
      estimatedCostUsd,
      piiMinimized: true,
      redactedFieldsCount,
    };
  } catch (err: any) {
    return {
      ok: false,
      aiGenerated: false,
      fallbackUsed: true,
      provider: 'GOOGLE_GEMINI',
      providerStatus: 'PROVIDER_ERROR',
      modelName: DEFAULT_AI_MODEL,
      text: null,
      errorMessage: err?.message === 'AI_PROVIDER_TIMEOUT'
        ? 'AI provider request timed out. Returning deterministic server summary instead.'
        : 'AI provider temporarily unavailable. Returning deterministic server summary instead.',
      promptSha256,
      latencyMs: Date.now() - startedAt,
      tokenEstimate: inputTokens,
      estimatedCostUsd: 0,
      piiMinimized: true,
      redactedFieldsCount,
    };
  }
}
