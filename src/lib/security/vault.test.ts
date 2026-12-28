import { afterEach, describe, expect, it } from "vitest";
import { getResolvedProviderConfig } from "@/lib/security/vault";

const ENV_KEYS = [
  "AI_PROVIDER",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL",
  "OLLAMA_BASE_URL",
  "OLLAMA_MODEL",
  "GEMINI_API_KEY",
] as const;

const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe("Multi-provider AI Vault Config", () => {
  it("falls back to local policy engine when no keys are configured", () => {
    for (const key of ENV_KEYS) delete process.env[key];
    const cfg = getResolvedProviderConfig();
    expect(cfg.provider).toBe("local");
  });

  it("auto-detects Groq when GROQ_API_KEY is set", () => {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.GROQ_API_KEY = "gsk_test_123";
    const cfg = getResolvedProviderConfig();
    expect(cfg.provider).toBe("groq");
    expect(cfg.baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(cfg.supportsAudioStt).toBe(true);
  });

  it("supports local Ollama without any API key", () => {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.OLLAMA_MODEL = "qwen2.5:7b";
    const cfg = getResolvedProviderConfig();
    expect(cfg.provider).toBe("ollama");
    expect(cfg.model).toBe("qwen2.5:7b");
    expect(cfg.baseUrl).toBe("http://localhost:11434/v1");
  });

  it("supports arbitrary OpenAI-compatible endpoints via LLM_BASE_URL", () => {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.LLM_BASE_URL = "https://api.together.xyz/v1/";
    process.env.LLM_API_KEY = "tok_123";
    process.env.LLM_MODEL = "meta-llama/Llama-3.3-70B-Instruct-Turbo";
    const cfg = getResolvedProviderConfig();
    expect(cfg.provider).toBe("custom-openai");
    expect(cfg.baseUrl).toBe("https://api.together.xyz/v1");
    expect(cfg.model).toBe("meta-llama/Llama-3.3-70B-Instruct-Turbo");
  });
});
