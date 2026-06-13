import { AppError } from "../domain/errors.js";
import type { ArticleSource } from "../domain/ports.js";

const ALLOWED_HOST = "en.wikipedia.org";
const ARTICLE_PATH = /^\/wiki\/[^/:#?]+(?:[^:#?]*)$/;

export function canonicalizeWikipediaUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new AppError(
      "INVALID_WIKIPEDIA_URL",
      "Enter a valid English Wikipedia article URL.",
      400
    );
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== ALLOWED_HOST ||
    url.port ||
    url.username ||
    url.password ||
    !ARTICLE_PATH.test(url.pathname)
  ) {
    throw new AppError(
      "UNSUPPORTED_WIKIPEDIA_URL",
      "Only HTTPS English Wikipedia article URLs are supported.",
      400
    );
  }

  const articleName = decodeURIComponent(url.pathname.slice("/wiki/".length));
  if (!articleName || articleName.includes(":")) {
    throw new AppError(
      "UNSUPPORTED_WIKIPEDIA_URL",
      "Wikipedia special pages and non-article URLs are not supported.",
      400
    );
  }

  url.search = "";
  url.hash = "";
  return url.toString();
}

export interface WikipediaClientOptions {
  timeoutMs: number;
  maxBytes: number;
  fetchImpl?: typeof fetch;
}

export class WikipediaClient implements ArticleSource {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: WikipediaClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async fetch(input: string): Promise<{ canonicalUrl: string; html: string }> {
    const canonicalUrl = canonicalizeWikipediaUrl(input);
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs
    );

    try {
      const response = await this.fetchImpl(canonicalUrl, {
        signal: controller.signal,
        redirect: "error",
        headers: {
          accept: "text/html",
          "user-agent":
            "LocalWikipediaRAG/1.0 (educational take-home; contact repository owner)"
        }
      });

      if (!response.ok) {
        throw new AppError(
          "ARTICLE_FETCH_FAILED",
          `Wikipedia returned HTTP ${response.status}.`,
          502
        );
      }

      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (contentLength > this.options.maxBytes) {
        throw this.tooLarge();
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > this.options.maxBytes) {
        throw this.tooLarge();
      }

      return {
        canonicalUrl,
        html: new TextDecoder().decode(bytes)
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        throw new AppError(
          "ARTICLE_FETCH_TIMEOUT",
          "Wikipedia took too long to respond.",
          504,
          { cause: error }
        );
      }
      throw new AppError(
        "ARTICLE_FETCH_FAILED",
        "The Wikipedia article could not be downloaded.",
        502,
        error instanceof Error ? { cause: error } : undefined
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private tooLarge(): AppError {
    return new AppError(
      "ARTICLE_TOO_LARGE",
      "The Wikipedia article is too large to process.",
      413
    );
  }
}
