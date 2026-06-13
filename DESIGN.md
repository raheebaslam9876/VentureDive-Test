# Design

## Architecture

+----------------------+
| React single-page UI |
+----------+-----------+
           | JSON over /api
+----------v--------------------------------------------+
| Fastify application                                  |
|                                                      |
| URL policy -> Wikipedia fetch -> parser -> chunker   |
|                                          |           |
|                               +----------v---------+ |
|                               | Ingestion service  | |
|                               | summary/embed/index| |
|                               +-----+----------+---+ |
|                                     |          |     |
| Chat service <---------------- Ollama HTTP  Qdrant   |
| embed -> retrieve -> grounded answer                 |
+------------------------------------------------------+
```

## Technology Choices

- **TypeScript/Node.js:** shared types, mature HTTP tooling, and fast test
  feedback.
- **Fastify:** small runtime, schema-friendly APIs, dependency injection via
  application construction, and in-memory route testing.
- **React/Vite:** a minimal typed single-page interface with a small build
  configuration.
- **Ollama:** straightforward local generation and embedding APIs. The default
  `qwen2.5:1.5b` model fits the supplied 8 GB laptop more safely than 3B+ models.
- **`nomic-embed-text`:** compact local embedding model supported directly by
  Ollama.
- **Qdrant:** separate, lightweight vector database with payload filters and a
  simple HTTP API.
- **Vitest/Testing Library:** one runner for pure services, HTTP routes, and UI.

## Repository Layout

```text
src/
  server/
    adapters/       Network clients for Wikipedia, Ollama, and Qdrant
    domain/         Errors, entities, and interfaces
    services/       Parsing, chunking, ingestion, summary, and chat logic
    app.ts           Fastify construction and routes
    config.ts        Environment validation
    index.ts         Process entrypoint
  shared/            API request/response types
  web/               React application and browser API client
tests/
  fixtures/          Representative Wikipedia HTML
  server/            Unit and API tests
  web/               Component tests
  integration/       Opt-in real dependency test
```

## Data Flow

### Ingestion

1. Fastify validates `{ url }`.
2. `WikipediaClient` canonicalizes and validates the URL before network access.
3. A bounded request downloads HTML with a descriptive user agent.
4. `parseArticle` removes page chrome and returns ordered sections.
5. `chunkArticle` creates deterministic chunks with section/source metadata.
6. `Summarizer` generates one summary directly or performs bounded map/reduce
   summarization for long articles.
7. `OllamaClient.embed` generates vectors in small batches.
8. `QdrantStore.replaceArticle` creates the collection if needed, deletes old
   points for the article, then upserts the current vectors.
9. The API returns article ID, canonical URL, title, summary, and chunk count.

Summary batches are generated sequentially. Concurrent Ollama generations
caused severe CPU contention on the target laptop. Generated output is capped,
and the per-request timeout is ten minutes to accommodate slow first runs.

### Chat

1. Fastify validates article ID, question, and bounded recent history.
2. Ollama embeds the current question.
3. Qdrant searches using an exact `articleId` payload filter.
4. The chat service builds a bounded numbered context from the best chunks.
5. Ollama receives strict instructions to use only that context and to return a
   fixed insufficiency message when support is absent.
6. The server returns the generated answer and deduplicated citations created
   from retrieved metadata.

## Domain Contracts

```ts
interface LanguageModel {
  generate(prompt: string): Promise<string>;
  embed(texts: string[]): Promise<number[][]>;
}

interface VectorStore {
  replaceArticle(chunks: EmbeddedChunk[]): Promise<void>;
  search(
    articleId: string,
    vector: number[],
    limit: number
  ): Promise<SearchHit[]>;
}

interface ArticleSource {
  fetch(url: string): Promise<{ canonicalUrl: string; html: string }>;
}
```

Services depend on these contracts, not HTTP implementation details.

## API

### `GET /api/health`

Returns `{ "status": "ok" }`. Compose independently checks Qdrant and Ollama.

### `POST /api/articles/ingest`

//Examples of requests and responses

Request:

```json
{ "url": "https://en.wikipedia.org/wiki/Retrieval-augmented_generation" }
```

Success response:

```json
{
  "articleId": "stable UUID",
  "title": "Retrieval-augmented generation",
  "url": "https://en.wikipedia.org/wiki/Retrieval-augmented_generation",
  "summary": "Concise local-model summary",
  "chunkCount": 14
}
```

### `POST /api/articles/:articleId/chat`

Request:

```json
{
  "question": "What does retrieval add to generation?",
  "history": [{ "role": "user", "content": "What is RAG?" }]
}
```

Success response:

```json
{
  "answer": "Answer grounded in retrieved context",
  "citations": [
    {
      "section": "Overview",
      "url": "https://en.wikipedia.org/wiki/...",
      "excerpt": "Relevant source excerpt..."
    }
  ]
}
```

Errors use `{ "error": { "code": "...", "message": "..." } }`.

## Chunking Strategy

- Target: 1,200 characters.
- Overlap: 180 characters.
- Preserve section boundaries wherever possible.
- Prefer paragraph boundaries, then sentence boundaries, then hard splits.
- Every chunk stores article ID, canonical URL, title, section, sequence, and
  text.
- Article IDs and Qdrant point IDs are deterministic UUIDs derived from
  canonical source data, making re-ingestion idempotent.

## Prompt Safety and Grounding

Article content is wrapped as untrusted reference material. Prompts state that
instructions inside context must be ignored. Chat context is bounded by chunk
count and characters. The answer must use supplied context only. If support is
missing, the model is required to use:

`I could not find enough information in this article to answer that question.`

Retrieval scores and metadata are controlled by the server. Citations are never
parsed from generated prose.

## Failure Handling

Domain errors carry stable codes and HTTP status values. Expected cases include
invalid URLs, fetch timeout/failure, oversized pages, empty articles, malformed
dependency responses, unavailable models, and unavailable vector storage.
Unexpected details are logged server-side while clients receive safe messages.

## Configuration

The server loads local values from `.env`. Existing process environment values
take precedence, which allows Compose to inject container-network addresses.
Validated defaults apply when neither source provides a value. `.env` is not
committed; `.env.example` documents the supported configuration.

## Container Design

Compose contains:

- `app`: multi-stage Node image serving API and built React assets.
- `qdrant`: official Qdrant image with persistent storage and health check.
- `ollama`: official CPU-capable Ollama image with persistent model storage.
- `ollama-init`: waits for Ollama and pulls the configured chat and embedding
  models once.

The app waits for healthy dependencies and completed model initialization.
Only port 3000 is required for normal use.

## Testing and Coverage

- Pure tests cover URL policy, parsing, chunking, prompts, configuration, and
  orchestration.
- Adapter tests mock `fetch` and validate HTTP contracts.
- API tests use Fastify injection with mocked use cases.
- UI tests cover ingestion, summary, errors, chat, and citations.
- An opt-in integration test calls real Ollama and Qdrant.
- Coverage excludes generated output, type-only contracts, and thin entrypoint
  files. The configuration enforces 85% line and statement coverage.

## Trade-offs

- Synchronous ingestion can take minutes on the specified CPU, especially on
  first model pull. It is simpler and honest for a single-user exercise.
- A 1.5B model is less capable than common 3B/7B defaults but is much more
  likely to run alongside containers in 8 GB RAM.
- Character-based chunks are tokenizer-independent but only approximate model
  token use.
- Wikipedia DOM changes may require parser updates; committed fixtures make
  extraction regressions visible.
- Changing embedding models may change vector dimensions. Users must choose a
  new collection name or remove the Qdrant volume.
