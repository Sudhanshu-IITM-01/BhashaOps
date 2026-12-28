import crypto from "node:crypto";

/**
 * Server-only AES-256-GCM Secret Vault & Multi-Provider Config Resolver.
 * Keeps all provider keys strictly on the server; never imported in client components.
 */

export type AIProviderKind =
  | "groq"
  | "openrouter"
  | "openai"
  | "ollama"
  | "custom-openai"
  | "gemini"
  | "local";

export interface ResolvedProviderConfig {
  provider: AIProviderKind;
  providerLabel: string;
  model: string;
  baseUrl: string | null;
  apiKey: string | null;
  supportsAudioStt: boolean;
  custodyMode: "aes-256-gcm-envelope" | "server-env-isolated" | "local-no-key" | "local-fallback";
}

export function encryptSecret(plaintext: string, hexMasterKey: string): string {
  const key = Buffer.from(hexMasterKey, "hex");
  if (key.length !== 32) {
    throw new Error("VAULT_MASTER_KEY must be a 64-character hex string (32 bytes).");
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(envelope: string, hexMasterKey: string): string {
  const parts = envelope.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret envelope format.");
  }
  const key = Buffer.from(hexMasterKey, "hex");
  if (key.length !== 32) {
    throw new Error("VAULT_MASTER_KEY must be a 64-character hex string (32 bytes).");
  }
  const iv = Buffer.from(parts[0], "base64url");
  const authTag = Buffer.from(parts[1], "base64url");
  const ciphertext = Buffer.from(parts[2], "base64url");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function getGeminiApiKey(): string | null {
  const direct = process.env.GEMINI_API_KEY?.trim();
  if (direct) return direct;

  const encrypted = process.env.ENCRYPTED_GEMINI_API_KEY?.trim();
  const masterKey = process.env.VAULT_MASTER_KEY?.trim();
  if (encrypted && masterKey) {
    return decryptSecret(encrypted, masterKey);
  }
  return null;
}

export function getResolvedProviderConfig(): ResolvedProviderConfig {
  const preferred = (process.env.AI_PROVIDER?.trim().toLowerCase() || "auto") as
    | AIProviderKind
    | "auto";

  const groqKey = process.env.GROQ_API_KEY?.trim() || null;
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim() || null;
  const openAiKey = process.env.OPENAI_API_KEY?.trim() || null;
  const customBaseUrl = process.env.LLM_BASE_URL?.trim() || null;
  const customKey = process.env.LLM_API_KEY?.trim() || null;
  const customModel = process.env.LLM_MODEL?.trim() || null;
  const ollamaBaseUrl = process.env.OLLAMA_BASE_URL?.trim() || null;
  const ollamaModel = process.env.OLLAMA_MODEL?.trim() || null;
  const geminiKey = getGeminiApiKey();

  const pickGroq = (): ResolvedProviderConfig | null =>
    groqKey
      ? {
          provider: "groq",
          providerLabel: "Groq Live",
          model: customModel || process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b",
          baseUrl: "https://api.groq.com/openai/v1",
          apiKey: groqKey,
          supportsAudioStt: true,
          custodyMode: "server-env-isolated",
        }
      : null;

  const pickOpenRouter = (): ResolvedProviderConfig | null =>
    openRouterKey
      ? {
          provider: "openrouter",
          providerLabel: "OpenRouter Live",
          model:
            customModel ||
            process.env.OPENROUTER_MODEL?.trim() ||
            "meta-llama/llama-3.3-70b-instruct:free",
          baseUrl: "https://openrouter.ai/api/v1",
          apiKey: openRouterKey,
          supportsAudioStt: false,
          custodyMode: "server-env-isolated",
        }
      : null;

  const pickOpenAi = (): ResolvedProviderConfig | null =>
    openAiKey
      ? {
          provider: "openai",
          providerLabel: "OpenAI Live",
          model: customModel || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
          baseUrl: "https://api.openai.com/v1",
          apiKey: openAiKey,
          supportsAudioStt: true,
          custodyMode: "server-env-isolated",
        }
      : null;

  const pickCustomOpenAi = (): ResolvedProviderConfig | null =>
    customBaseUrl
      ? {
          provider: "custom-openai",
          providerLabel: "OpenAI-Compatible Live",
          model: customModel || "gpt-4o-mini",
          baseUrl: customBaseUrl.replace(/\/+$/, ""),
          apiKey: customKey,
          supportsAudioStt: Boolean(customKey),
          custodyMode: customKey ? "server-env-isolated" : "local-no-key",
        }
      : null;

  const pickOllama = (): ResolvedProviderConfig | null =>
    ollamaBaseUrl || ollamaModel || preferred === "ollama"
      ? {
          provider: "ollama",
          providerLabel: "Ollama Local",
          model: ollamaModel || customModel || "llama3.2",
          baseUrl: (ollamaBaseUrl || "http://localhost:11434/v1").replace(/\/+$/, ""),
          apiKey: "ollama",
          supportsAudioStt: false,
          custodyMode: "local-no-key",
        }
      : null;

  const pickGemini = (): ResolvedProviderConfig | null => {
    if (!geminiKey) return null;
    const isEnvelope = Boolean(
      !process.env.GEMINI_API_KEY?.trim() &&
        process.env.ENCRYPTED_GEMINI_API_KEY?.trim() &&
        process.env.VAULT_MASTER_KEY?.trim()
    );
    return {
      provider: "gemini",
      providerLabel: "Gemini Live",
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKey: geminiKey,
      supportsAudioStt: true,
      custodyMode: isEnvelope ? "aes-256-gcm-envelope" : "server-env-isolated",
    };
  };

  if (preferred === "groq") return pickGroq() ?? getLocalFallbackConfig();
  if (preferred === "openrouter") return pickOpenRouter() ?? getLocalFallbackConfig();
  if (preferred === "openai") return pickOpenAi() ?? getLocalFallbackConfig();
  if (preferred === "custom-openai") return pickCustomOpenAi() ?? getLocalFallbackConfig();
  if (preferred === "ollama") return pickOllama() ?? getLocalFallbackConfig();
  if (preferred === "gemini") return pickGemini() ?? getLocalFallbackConfig();
  if (preferred === "local") return getLocalFallbackConfig();

  return (
    pickGroq() ??
    pickOpenRouter() ??
    pickOpenAi() ??
    pickCustomOpenAi() ??
    pickOllama() ??
    pickGemini() ??
    getLocalFallbackConfig()
  );
}

function getLocalFallbackConfig(): ResolvedProviderConfig {
  return {
    provider: "local",
    providerLabel: "Local Policy Engine",
    model: "bhasha-policy-engine",
    baseUrl: null,
    apiKey: null,
    supportsAudioStt: false,
    custodyMode: "local-fallback",
  };
}

export function getVaultStatus(): {
  hasLiveProvider: boolean;
  hasGeminiKey: boolean;
  provider: AIProviderKind;
  providerLabel: string;
  activeModel: string;
  custodyMode: ResolvedProviderConfig["custodyMode"];
  geminiModel: string;
} {
  const resolved = getResolvedProviderConfig();
  return {
    hasLiveProvider: resolved.provider !== "local",
    hasGeminiKey: resolved.provider === "gemini",
    provider: resolved.provider,
    providerLabel: resolved.providerLabel,
    activeModel: resolved.model,
    custodyMode: resolved.custodyMode,
    geminiModel: resolved.model,
  };
}
