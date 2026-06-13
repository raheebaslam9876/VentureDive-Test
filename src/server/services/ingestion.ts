import { AppError } from "../domain/errors.js";
import type {
  ArticleSource,
  IngestUseCase,
  LanguageModel,
  VectorStore
} from "../domain/ports.js";
import { parseArticle } from "./article-parser.js";
import { chunkArticle } from "./chunker.js";
import type { ChunkOptions } from "./chunker.js";
import type { Summarizer } from "./summarizer.js";

interface IngestionOptions extends ChunkOptions {
  embedBatchSize: number;
}

export class IngestionService implements IngestUseCase {
  constructor(
    private readonly source: ArticleSource,
    private readonly model: LanguageModel,
    private readonly store: VectorStore,
    private readonly summarizer: Summarizer,
    private readonly options: IngestionOptions
  ) {}

  async execute(url: string) {
    const fetched = await this.source.fetch(url);
    const article = parseArticle(fetched.html);
    const chunks = chunkArticle(article, fetched.canonicalUrl, this.options);
    if (!chunks.length) {
      throw new AppError(
        "EMPTY_ARTICLE",
        "The article did not produce any indexable text.",
        422
      );
    }

    const vectors: number[][] = [];
    for (
      let index = 0;
      index < chunks.length;
      index += this.options.embedBatchSize
    ) {
      const batch = chunks.slice(index, index + this.options.embedBatchSize);
      vectors.push(
        ...(await this.model.embed(batch.map((chunk) => chunk.text)))
      );
    }
    if (vectors.length !== chunks.length) {
      throw new AppError(
        "INVALID_EMBEDDINGS",
        "The embedding model returned an unexpected number of vectors.",
        502
      );
    }

    const summary = await this.summarizer.summarize(article.title, chunks);
    await this.store.replaceArticle(
      chunks.map((chunk, index) => ({ ...chunk, vector: vectors[index] }))
    );

    return {
      articleId: chunks[0].articleId,
      title: article.title,
      url: fetched.canonicalUrl,
      summary,
      chunkCount: chunks.length
    };
  }
}
