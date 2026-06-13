import { AppError } from "../domain/errors.js";
import type { EmbeddedChunk, SearchHit } from "../domain/models.js";
import type { VectorStore } from "../domain/ports.js";

interface QdrantOptions {
  baseUrl: string;
  collection: string;
  fetchImpl?: typeof fetch;
}

interface QdrantPoint {
  id: string;
  score?: number;
  payload?: Partial<SearchHit>;
}

export class QdrantStore implements VectorStore {
  private readonly fetchImpl: typeof fetch;
  private initializedDimension?: number;

  constructor(private readonly options: QdrantOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async replaceArticle(chunks: EmbeddedChunk[]): Promise<void> {
    if (!chunks.length) return;
    const dimension = chunks[0].vector.length;
    if (
      !dimension ||
      chunks.some((chunk) => chunk.vector.length !== dimension)
    ) {
      throw new AppError(
        "INVALID_EMBEDDINGS",
        "Article embeddings have inconsistent dimensions.",
        500
      );
    }

    await this.ensureCollection(dimension);
    const articleId = chunks[0].articleId;
    await this.request(
      `/collections/${this.options.collection}/points/delete?wait=true`,
      {
        method: "POST",
        body: {
          filter: {
            must: [{ key: "articleId", match: { value: articleId } }]
          }
        }
      }
    );
    await this.request(
      `/collections/${this.options.collection}/points?wait=true`,
      {
        method: "PUT",
        body: {
          points: chunks.map(({ vector, ...payload }) => ({
            id: payload.id,
            vector,
            payload
          }))
        }
      }
    );
  }

  async search(
    articleId: string,
    vector: number[],
    limit: number
  ): Promise<SearchHit[]> {
    const response = (await this.request(
      `/collections/${this.options.collection}/points/search`,
      {
        method: "POST",
        body: {
          vector,
          limit,
          with_payload: true,
          filter: {
            must: [{ key: "articleId", match: { value: articleId } }]
          }
        }
      }
    )) as { result?: QdrantPoint[] };

    if (!Array.isArray(response.result)) {
      throw this.invalidResponse();
    }

    return response.result.map((point) => {
      const payload = point.payload;
      if (
        !payload ||
        typeof payload.articleId !== "string" ||
        typeof payload.title !== "string" ||
        typeof payload.url !== "string" ||
        typeof payload.section !== "string" ||
        typeof payload.index !== "number" ||
        typeof payload.text !== "string" ||
        typeof point.score !== "number"
      ) {
        throw this.invalidResponse();
      }
      return {
        id: String(point.id),
        articleId: payload.articleId,
        title: payload.title,
        url: payload.url,
        section: payload.section,
        index: payload.index,
        text: payload.text,
        score: point.score
      };
    });
  }

  private async ensureCollection(dimension: number): Promise<void> {
    if (this.initializedDimension === dimension) return;

    const path = `/collections/${this.options.collection}`;
    const response = await this.rawRequest(path, { method: "GET" });
    if (response.status === 404) {
      await this.request(path, {
        method: "PUT",
        body: { vectors: { size: dimension, distance: "Cosine" } }
      });
    } else if (!response.ok) {
      throw await this.responseError(response);
    } else {
      const body = (await response.json()) as {
        result?: { config?: { params?: { vectors?: { size?: unknown } } } };
      };
      const existingSize = body.result?.config?.params?.vectors?.size;
      if (existingSize !== dimension) {
        throw new AppError(
          "VECTOR_DIMENSION_MISMATCH",
          "The Qdrant collection uses a different embedding dimension. Change the collection name or clear its volume.",
          500
        );
      }
    }
    this.initializedDimension = dimension;
  }

  private async rawRequest(
    path: string,
    options: { method: string; body?: unknown }
  ): Promise<Response> {
    try {
      return await this.fetchImpl(
        `${this.options.baseUrl.replace(/\/$/, "")}${path}`,
        {
          method: options.method,
          headers: options.body ? { "content-type": "application/json" } : {},
          body: options.body ? JSON.stringify(options.body) : undefined
        }
      );
    } catch (error) {
      throw new AppError(
        "VECTOR_STORE_UNAVAILABLE",
        "The vector database is unavailable.",
        503,
        error instanceof Error ? { cause: error } : undefined
      );
    }
  }

  private async request(
    path: string,
    options: { method: string; body?: unknown }
  ): Promise<unknown> {
    const response = await this.rawRequest(path, options);
    if (!response.ok) throw await this.responseError(response);
    try {
      return await response.json();
    } catch (error) {
      throw new AppError(
        "VECTOR_STORE_INVALID_RESPONSE",
        "The vector database returned an invalid response.",
        502,
        { cause: error }
      );
    }
  }

  private async responseError(response: Response): Promise<AppError> {
    await response.text().catch(() => "");
    return new AppError(
      "VECTOR_STORE_UNAVAILABLE",
      "The vector database is unavailable.",
      503
    );
  }

  private invalidResponse(): AppError {
    return new AppError(
      "VECTOR_STORE_INVALID_RESPONSE",
      "The vector database returned an invalid response.",
      502
    );
  }
}
