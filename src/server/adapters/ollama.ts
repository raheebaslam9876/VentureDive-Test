import { AppError } from "../domain/errors.js";
import type { LanguageModel } from "../domain/ports.js";

interface OllamaOptions {
  baseUrl: string;
  chatModel: string;
  embedModel: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

export class OllamaClient implements LanguageModel {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: OllamaOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async generate(prompt: string): Promise<string> {
    const payload = await this.request("/api/generate", {
      model: this.options.chatModel,
      prompt,
      stream: false,
      options: {
        temperature: 0.1,
        num_ctx: 4096,
        num_predict: 220
      }
    });
    if (
      !payload ||
      typeof payload !== "object" ||
      typeof (payload as { response?: unknown }).response !== "string"
    ) {
      throw this.invalidResponse();
    }
    const response = (payload as { response: string }).response.trim();
    if (!response) {
      throw this.invalidResponse();
    }
    return response;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (!texts.length) return [];
    const payload = await this.request("/api/embed", {
      model: this.options.embedModel,
      input: texts
    });
    const embeddings = (payload as { embeddings?: unknown })?.embeddings;
    if (
      !Array.isArray(embeddings) ||
      embeddings.length !== texts.length ||
      embeddings.some(
        (vector) =>
          !Array.isArray(vector) ||
          vector.length === 0 ||
          vector.some((value) => typeof value !== "number")
      )
    ) {
      throw this.invalidResponse();
    }
    return embeddings as number[][];
  }

  private async request(path: string, body: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs
    );
    try {
      const response = await this.fetchImpl(
        `${this.options.baseUrl.replace(/\/$/, "")}${path}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body)
        }
      );
      if (!response.ok) {
        const details = await response.text();
        const modelMissing =
          response.status === 404 ||
          details.toLowerCase().includes("not found");
        throw new AppError(
          modelMissing ? "OLLAMA_MODEL_MISSING" : "OLLAMA_UNAVAILABLE",
          modelMissing
            ? "A required Ollama model is not installed."
            : "The local language model is unavailable.",
          503
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof AppError) throw error;
      const timeoutError =
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError");
      throw new AppError(
        timeoutError ? "OLLAMA_TIMEOUT" : "OLLAMA_UNAVAILABLE",
        timeoutError
          ? "The local language model took too long to respond."
          : "The local language model is unavailable.",
        timeoutError ? 504 : 503,
        error instanceof Error ? { cause: error } : undefined
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private invalidResponse(): AppError {
    return new AppError(
      "OLLAMA_INVALID_RESPONSE",
      "The local language model returned an invalid response.",
      502
    );
  }
}
