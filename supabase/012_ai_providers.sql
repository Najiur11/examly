-- =====================================================================
-- Examly — several AI providers (Gemini, Grok, Groq, OpenRouter, Mistral,
-- Cerebras, GitHub Models or any OpenAI-compatible service).
-- Run AFTER 011_rich_ai.sql. Safe to run more than once.
-- Keys are tried from top to bottom; when one fails or runs out, the next one is used.
-- =====================================================================

alter table ai_keys add column if not exists provider text not null default 'gemini';
alter table ai_keys add column if not exists model    text check (char_length(model) <= 150);
alter table ai_keys add column if not exists base_url text check (char_length(base_url) <= 300);
alter table ai_keys add column if not exists vision   boolean not null default true;
alter table ai_keys drop constraint if exists ai_keys_provider_check;
alter table ai_keys add constraint ai_keys_provider_check
  check (provider in ('gemini', 'xai', 'groq', 'openrouter', 'mistral', 'cerebras', 'github', 'custom'));
alter table ai_keys alter column api_key type text;
alter table ai_keys drop constraint if exists ai_keys_api_key_check;
alter table ai_keys add constraint ai_keys_api_key_check check (char_length(api_key) between 10 and 500);
