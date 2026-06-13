import type { ChatMessage } from "../../shared/contracts.js";
import type { EmbeddedChunk, SearchHit } from "./models.js";

export interface ArticleSource {
  fetch(url: string): Promise<{ canonicalUrl: string; html: string }>;
}

export interface LanguageModel {
  generate(prompt: string): Promise<string>;
  embed(texts: string[]): Promise<number[][]>;
}

export interface VectorStore {
  replaceArticle(chunks: EmbeddedChunk[]): Promise<void>;
  search(
    articleId: string,
    vector: number[],
    limit: number
  ): Promise<SearchHit[]>;
}

export interface IngestUseCase {
  execute(url: string): Promise<{
    articleId: string;
    title: string;
    url: string;
    summary: string;
    chunkCount: number;
  }>;
}

export interface ChatUseCase {
  execute(
    articleId: string,
    question: string,
    history?: ChatMessage[]
  ): Promise<{
    answer: string;
    citations: Array<{ section: string; url: string; excerpt: string }>;
  }>;
}
