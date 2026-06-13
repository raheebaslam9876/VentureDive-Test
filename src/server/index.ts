import { OllamaClient } from "./adapters/ollama.js";
import { QdrantStore } from "./adapters/qdrant.js";
import { WikipediaClient } from "./adapters/wikipedia.js";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { ChatService } from "./services/chat.js";
import { IngestionService } from "./services/ingestion.js";
import { Summarizer } from "./services/summarizer.js";

const config = loadConfig();
const model = new OllamaClient({
  baseUrl: config.OLLAMA_URL,
  chatModel: config.OLLAMA_CHAT_MODEL,
  embedModel: config.OLLAMA_EMBED_MODEL,
  timeoutMs: config.LLM_TIMEOUT_MS
});
const store = new QdrantStore({
  baseUrl: config.QDRANT_URL,
  collection: config.QDRANT_COLLECTION
});
const source = new WikipediaClient({
  timeoutMs: config.FETCH_TIMEOUT_MS,
  maxBytes: config.MAX_ARTICLE_BYTES
});
const summarizer = new Summarizer(model);
const ingestion = new IngestionService(source, model, store, summarizer, {
  size: config.CHUNK_SIZE,
  overlap: config.CHUNK_OVERLAP,
  embedBatchSize: config.EMBED_BATCH_SIZE
});
const chat = new ChatService(model, store, {
  topK: config.RETRIEVAL_TOP_K,
  maxContextCharacters: config.MAX_CHAT_CONTEXT_CHARS
});

const app = await buildApp(
  { ingestion, chat },
  { logger: { level: config.LOG_LEVEL } as never }
);

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
