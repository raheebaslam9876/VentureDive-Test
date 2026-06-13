import "dotenv/config";
import { z } from "zod";

const integer = (defaultValue: number, minimum: number) =>
  z.coerce.number().int().min(minimum).default(defaultValue);

const schema = z
  .object({
    PORT: integer(3000, 1).pipe(z.number().max(65535)),
    HOST: z.string().default("0.0.0.0"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    OLLAMA_URL: z.string().url().default("http://localhost:11434"),
    OLLAMA_CHAT_MODEL: z.string().min(1).default("qwen2.5:1.5b"),
    OLLAMA_EMBED_MODEL: z.string().min(1).default("nomic-embed-text"),
    QDRANT_URL: z.string().url().default("http://localhost:6333"),
    QDRANT_COLLECTION: z
      .string()
      .regex(/^[a-zA-Z0-9_-]+$/)
      .default("wikipedia_chunks"),
    FETCH_TIMEOUT_MS: integer(15000, 100),
    LLM_TIMEOUT_MS: integer(600000, 1000),
    MAX_ARTICLE_BYTES: integer(5000000, 1000),
    CHUNK_SIZE: integer(1200, 100),
    CHUNK_OVERLAP: integer(180, 0),
    EMBED_BATCH_SIZE: integer(8, 1),
    RETRIEVAL_TOP_K: integer(4, 1).pipe(z.number().max(10)),
    MAX_CHAT_CONTEXT_CHARS: integer(6000, 500)
  })
  .superRefine((value, context) => {
    if (value.CHUNK_OVERLAP >= value.CHUNK_SIZE) {
      context.addIssue({
        code: "custom",
        path: ["CHUNK_OVERLAP"],
        message: "CHUNK_OVERLAP must be smaller than CHUNK_SIZE"
      });
    }
  });

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(environment: NodeJS.ProcessEnv = process.env) {
  return schema.parse(environment);
}
