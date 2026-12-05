import { AppSettings } from '../../shared/types';

export interface ScreenChatResult {
  answer: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
}

export async function askVisionModel(params: {
  question: string;
  screenshotJpegBase64: string | null;
  settings: AppSettings;
}): Promise<ScreenChatResult> {
  const { question, screenshotJpegBase64, settings } = params;
  const provider = settings.visionProvider || 'gemini';
  const apiKey = (settings.visionApiKey || (provider === 'openrouter' ? settings.openRouterApiKey : '')).trim();

  if (!apiKey) {
    throw new Error(
      `API key untuk ${provider} belum diisi. Buka Settings di Dynamic Island → bagian Ask Screen AI untuk memasukkan API key.`,
    );
  }

  const systemPrompt =
    'You are Nexo, a concise, practical developer desktop assistant embedded in a Dynamic Island on Windows. Answer directly, accurately, and briefly based on the user question and attached screen capture (if provided). Respond in the same language as the user.';

  if (provider === 'gemini') {
    const model = settings.visionModel.trim() || 'gemini-2.5-flash';
    const parts: any[] = [{ text: question }];
    if (screenshotJpegBase64) {
      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: screenshotJpegBase64,
        },
      });
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts }],
        }),
      },
    );

    const json = (await res.json()) as any;
    if (!res.ok) {
      throw new Error(json?.error?.message || `Gemini API error (${res.status})`);
    }
    const answer =
      json?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('')
        .trim() || '(No response)';
    return {
      answer,
      model,
      provider: 'Gemini API',
      inputTokens: Number(json?.usageMetadata?.promptTokenCount ?? 0),
      outputTokens: Number(json?.usageMetadata?.candidatesTokenCount ?? 0),
    };
  }

  if (provider === 'anthropic') {
    const model = settings.visionModel.trim() || 'claude-sonnet-4-20250514';
    const content: any[] = [];
    if (screenshotJpegBase64) {
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: screenshotJpegBase64 },
      });
    }
    content.push({ type: 'text', text: question });

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content }],
      }),
    });
    const json = (await res.json()) as any;
    if (!res.ok) {
      throw new Error(json?.error?.message || `Anthropic API error (${res.status})`);
    }
    const answer = (json?.content ?? [])
      .map((c: { text?: string }) => c.text ?? '')
      .join('')
      .trim();
    return {
      answer: answer || '(No response)',
      model,
      provider: 'Anthropic API',
      inputTokens: Number(json?.usage?.input_tokens ?? 0),
      outputTokens: Number(json?.usage?.output_tokens ?? 0),
    };
  }

  // OpenAI or OpenRouter (OpenAI-compatible Vision Chat)
  const isOpenRouter = provider === 'openrouter';
  const endpoint = isOpenRouter
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.openai.com/v1/chat/completions';
  const model = settings.visionModel.trim() || (isOpenRouter ? 'google/gemini-2.5-flash' : 'gpt-4o-mini');

  const userContent: any[] = [{ type: 'text', text: question }];
  if (screenshotJpegBase64) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${screenshotJpegBase64}` },
    });
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  const json = (await res.json()) as any;
  if (!res.ok) {
    throw new Error(json?.error?.message || `${provider} API error (${res.status})`);
  }

  const answer = String(json?.choices?.[0]?.message?.content ?? '').trim() || '(No response)';
  return {
    answer,
    model,
    provider: isOpenRouter ? 'OpenRouter' : 'OpenAI API',
    inputTokens: Number(json?.usage?.prompt_tokens ?? 0),
    outputTokens: Number(json?.usage?.completion_tokens ?? 0),
  };
}
