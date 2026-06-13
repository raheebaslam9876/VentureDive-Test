export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface IngestRequest {
  url: string;
}

export interface IngestResponse {
  articleId: string;
  title: string;
  url: string;
  summary: string;
  chunkCount: number;
}

export interface ChatRequest {
  question: string;
  history?: ChatMessage[];
}

export interface Citation {
  section: string;
  url: string;
  excerpt: string;
}

export interface ChatResponse {
  answer: string;
  citations: Citation[];
}

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}
