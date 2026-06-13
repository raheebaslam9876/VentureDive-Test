import type {
  ApiError,
  ChatRequest,
  ChatResponse,
  IngestResponse
} from "../shared/contracts";

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function request<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch {
    throw new ApiClientError(
      "The application server is unavailable.",
      "NETWORK_ERROR"
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiClientError(
      "The server returned an invalid response.",
      "INVALID_RESPONSE"
    );
  }

  if (!response.ok) {
    const error = payload as Partial<ApiError>;
    throw new ApiClientError(
      error.error?.message ?? "The request failed.",
      error.error?.code ?? "REQUEST_FAILED"
    );
  }
  return payload as T;
}

export const api = {
  ingest: (url: string) =>
    request<IngestResponse>("/api/articles/ingest", { url }),
  chat: (articleId: string, body: ChatRequest) =>
    request<ChatResponse>(
      `/api/articles/${encodeURIComponent(articleId)}/chat`,
      body
    )
};
