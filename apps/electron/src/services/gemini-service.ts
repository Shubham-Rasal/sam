/**
 * Gemini API service for parsing natural language prompts into structured JSON.
 * Set GEMINI_API_KEY in .env (see .env.example). Override with env var for production.
 */

export interface ParsedPrompt {
  searchQuery: string;
  action: 'add_clip' | 'search_only' | 'remove_clip';
  /** Short user-facing summary of how the model interpreted the prompt (UI only). */
  explanation?: string;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    searchQuery: {
      type: 'string',
      description: 'The search terms to find matching video clips (e.g. "cats", "sunset beach")',
    },
    action: {
      type: 'string',
      enum: ['add_clip', 'search_only', 'remove_clip'],
      description: 'add_clip = user wants to add a clip to timeline, search_only = just search, remove_clip = remove a clip',
    },
    explanation: {
      type: 'string',
      description:
        'One or two clear sentences for the UI explaining how you interpreted the user request (visible to the user).',
    },
  },
  required: ['searchQuery', 'action'],
};

export async function parsePromptToJson(prompt: string): Promise<ParsedPrompt> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('This needs a Gemini API key. Add one in Settings → API Keys.');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `You are a video editor assistant. Parse the user's natural language prompt into structured JSON.

User prompt: "${prompt}"

Extract the search query (keywords to find video clips) and the action. If the user says "add", "insert", "put" a clip, use action "add_clip". Otherwise use "search_only".
Also set "explanation" to a brief human-readable summary of your interpretation (always include it).
Return valid JSON only.`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errText}`);
  }

  interface GeminiResponse {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }
  const data = (await response.json()) as GeminiResponse;

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('No response from Gemini');
  }

  const parsed = JSON.parse(text) as ParsedPrompt;
  if (!parsed.searchQuery || typeof parsed.searchQuery !== 'string') {
    parsed.searchQuery = prompt;
  }
  if (!parsed.action) {
    parsed.action = 'add_clip';
  }
  if (typeof parsed.explanation !== 'string' || !parsed.explanation.trim()) {
    parsed.explanation = `Search: "${parsed.searchQuery}". Action: ${parsed.action}.`;
  }
  return parsed;
}