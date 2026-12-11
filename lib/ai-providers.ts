// AI services Examly can use. All except Gemini speak the OpenAI "chat completions" format.
// Model names change often: the Super admin can load the current list on the AI settings page.
export type ProviderId = "gemini" | "xai" | "groq" | "openrouter" | "mistral" | "cerebras" | "github" | "custom";

export type Provider = {
  id: ProviderId;
  name: string;
  baseUrl: string; // OpenAI-compatible base (not used for Gemini)
  model: string; // suggested model
  keyUrl: string; // where to get a key
  vision: boolean; // can usually read pictures
  free: string; // short note about the free tier
};

export const PROVIDERS: Provider[] = [
  { id: "gemini", name: "Google Gemini", baseUrl: "", model: "gemini-flash-latest", keyUrl: "https://aistudio.google.com/apikey", vision: true, free: "Free tier. Best at reading PDFs and scans." },
  { id: "xai", name: "xAI Grok", baseUrl: "https://api.x.ai/v1", model: "grok-4", keyUrl: "https://console.x.ai", vision: true, free: "Paid; new accounts sometimes get free credits." },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", keyUrl: "https://console.groq.com/keys", vision: false, free: "Free tier, very fast. Text only for most models." },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openrouter/free", keyUrl: "https://openrouter.ai/keys", vision: true, free: "Many free models (names end in :free)." },
  { id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest", keyUrl: "https://console.mistral.ai/api-keys", vision: true, free: "Free “Experiment” plan." },
  { id: "cerebras", name: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", model: "gpt-oss-120b", keyUrl: "https://cloud.cerebras.ai", vision: false, free: "Free tier, very fast. Text only." },
  { id: "github", name: "GitHub Models", baseUrl: "https://models.github.ai/inference", model: "openai/gpt-4.1-mini", keyUrl: "https://github.com/settings/tokens", vision: true, free: "Free with a GitHub token (models:read)." },
  { id: "custom", name: "Other (OpenAI-compatible)", baseUrl: "", model: "", keyUrl: "", vision: false, free: "Any service with an OpenAI-compatible API." },
];

export const providerById = (id: string) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
