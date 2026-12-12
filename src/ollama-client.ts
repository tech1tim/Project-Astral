export interface OllamaModel {
  name: string;
  model?: string;
  size?: number;
  modified_at?: string;
  details?: { family?: string; parameter_size?: string; quantization_level?: string };
}
export interface OllamaMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
export interface OllamaChatOptions {
  baseUrl: string;
  model: string;
  messages: OllamaMessage[];
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  options?: { temperature?: number; num_predict?: number };
}
interface OllamaTagsResponse { models?: OllamaModel[] }
interface OllamaChatChunk { message?: { content?: string }; done?: boolean; error?: string }

function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim());
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  if (!isLocal) throw new Error("For privacy, Astral only connects to Ollama on this device (localhost, 127.0.0.1 or ::1).");
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Ollama address must use HTTP or HTTPS.");
  url.username = "";
  url.password = "";
  url.hash = "";
  url.search = "";
  return url.toString().replace(/\/$/, "");
}

async function requestJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers: { Accept: "application/json" }, cache: "no-store", signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Cannot reach Ollama. Start Ollama and check its local address and browser CORS settings.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Ollama returned HTTP ${response.status}.${detail ? ` ${detail.slice(0, 240)}` : ""}`);
  }
  return await response.json() as T;
}

export async function listOllamaModels(baseUrl: string, signal?: AbortSignal): Promise<OllamaModel[]> {
  const base = normalizeBaseUrl(baseUrl);
  const result = await requestJson<OllamaTagsResponse>(`${base}/api/tags`, signal);
  return Array.isArray(result.models) ? result.models : [];
}

export async function streamOllamaChat(options: OllamaChatOptions): Promise<string> {
  const base = normalizeBaseUrl(options.baseUrl);
  if (!options.model.trim()) throw new Error("Choose an installed Ollama model first.");
  let response: Response;
  try {
    response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      cache: "no-store",
      signal: options.signal,
      body: JSON.stringify({ model: options.model, messages: options.messages, stream: true, ...(options.options ? { options: options.options } : {}) })
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Could not connect to Ollama. Make sure it is running and allows requests from this app's origin.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Ollama chat failed (HTTP ${response.status}). ${detail.slice(0, 400)}`);
  }
  if (!response.body) throw new Error("Ollama did not provide a streaming response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let answer = "";
  const consumeLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let chunk: OllamaChatChunk;
    try { chunk = JSON.parse(trimmed) as OllamaChatChunk; }
    catch { throw new Error("Ollama returned an invalid streaming response."); }
    if (chunk.error) throw new Error(chunk.error);
    const token = chunk.message?.content ?? "";
    if (token) { answer += token; options.onToken?.(token); }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
      if (done) break;
    }
    if (pending.trim()) consumeLine(pending);
  } finally {
    reader.releaseLock();
  }
  if (!answer.trim()) throw new Error("The model returned an empty response. Try another prompt or model.");
  return answer;
}

export function formatModelSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "Size unavailable";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[index]}`;
}
