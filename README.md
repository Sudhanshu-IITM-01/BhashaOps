# BhashaOps

Guardrailed, self-improving vernacular voice operations console for Indian quick-commerce and D2C support teams.

## Key Capabilities

1. **Client-Side 16 kHz Mono WAV Recorder (`src/lib/audio/wavEncoder.ts`)**
   - Captures browser microphone input and resamples directly to 16 kHz mono PCM `.wav` using the Web Audio API.
   - Transcribes via Groq Whisper, OpenAI Whisper, or Gemini multimodal audio, with browser Web Speech API fallback.
2. **Indic Spoken-Numeral & Order ID Normalizer (`src/lib/domain/normalizer.ts`)**
   - Resolves Devanagari digits (`४१५५`), Odia digits (`୪୦୦୩`), and spoken Hindi/Odia/Hinglish words (`क्यू सी चार शून्य दो एक` → `QC-4021`).
3. **Universal Multi-Provider AI Adapter (`src/lib/ai/provider.ts`, `src/lib/security/vault.ts`)**
   - Works out of the box with zero API keys (built-in grounded local policy engine), or plug in **Groq** (`GROQ_API_KEY`), **Local Ollama** (`OLLAMA_MODEL`), **OpenRouter** (`OPENROUTER_API_KEY`), **OpenAI** (`OPENAI_API_KEY`), **any OpenAI-compatible URL** (`LLM_BASE_URL`), or **Gemini** (`GEMINI_API_KEY`).
4. **Pre-Inference PII & Prompt-Injection Shield (`src/lib/security/shield.ts`)**
   - Redacts Indian phone numbers, UPI IDs, Aadhaar, and PAN before inference, and blocks prompt-injection attacks with HTTP `403`.
5. **Ed25519 Audit Receipts & Self-Improving Policy Loop**
   - Signs every decision and block with Ed25519 (`node:crypto`), supports response caching (`X-Bhasha-Cache-Hit`), live benchmark evaluation, and 1-click operator corrections persisted to `.data/store.json` or PostgreSQL (`DATABASE_URL`).

## Quick Start

```bash
pnpm install
cp .env.example .env.local   # optional: configure Groq, Ollama, OpenRouter, OpenAI, or Gemini
pnpm dev
```

## Tests & Verification

```bash
pnpm test
pnpm typecheck
pnpm build
```
