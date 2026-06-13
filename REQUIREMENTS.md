# Requirements

## Product Goal

Build a small web application that accepts an English Wikipedia article URL,
extracts its content, summarizes it with a locally deployed LLM, stores
embedded chunks in a vector database, and answers questions strictly from
retrieved article context.

## Functional Requirements

1. Accept a Wikipedia article URL in a browser form.
2. Validate and fetch public English Wikipedia article pages.
3. Extract the article title, lead, sections, body text, and readable references
   where reasonable.
4. Reject malformed URLs, unsupported pages, failed downloads, oversized
   responses, and empty articles with useful messages.
5. Generate and display a concise summary using local Ollama inference.
6. Split article text into section-aware overlapping chunks.
7. Generate embeddings locally and store vectors plus source metadata in
   Qdrant.
8. Accept questions below the summary.
9. Retrieve chunks only from the active article.
10. Generate answers using only retrieved chunks.
11. Admit when the retrieved context is insufficient.
12. Return citations derived from retrieved chunk metadata.
13. Provide health information for container orchestration.

## Non-Functional Requirements

- The running application makes no OpenAI, Anthropic, Gemini, NVIDIA, or other
  hosted inference calls.
- The application, Qdrant, and Ollama start with
  `docker compose up --build`.
- No secrets are committed; configuration is documented in `.env.example`.
- Ollama and Qdrant are accessed behind interfaces so unit tests can mock them.
- External calls use timeouts, response validation, and safe error mapping.
- Wikipedia URL validation acts as an SSRF boundary.
- Application line coverage is at least 85%, excluding generated files and
  thin process entrypoints, with exclusions documented in test configuration.
- Tests are behavioral and include unit, API, UI, and one opt-in real-stack
  integration test.
- Logs do not contain full article text, retrieved context, or prompts.
- The interface is responsive, keyboard usable, and visibly communicates
  loading and error states.

## In Scope

- One active article per browser session.
- English Wikipedia article pages.
- Local summarization and grounded question answering.
- Idempotent ingestion of the same canonical article URL.
- Source section citations.
- Containerized local development and review workflow.

## Out of Scope

- Authentication, users, permissions, analytics, billing, and rate-limit
  infrastructure.
- Multi-article collections, article browsing, and persistent chat history.
- Streaming responses, background queues, and distributed processing.
- Arbitrary websites, files, PDFs, and non-English Wikipedia editions.
- Production deployment and horizontal scaling.

## Assumptions and Unilateral Decisions

### Model Selection

The target laptop has an Intel i5-6300U, 8 GB RAM, and no useful discrete GPU.
The default generation model is therefore `qwen2.5:1.5b`, quantized by Ollama.
It provides substantially lower memory pressure than a 3B or 7B model. The
local embedding model is `nomic-embed-text`. Model names remain configurable.

The trade-off is lower answer fluency and reasoning quality. Grounded prompts,
small retrieval contexts, and server-created citations reduce the effect.
Generation requests are serialized because concurrent inference causes severe
contention on the target dual-core CPU.

### Source Restrictions

Only `https://en.wikipedia.org/wiki/<article>` is accepted. Restricting the
host and path keeps extraction predictable and prevents the URL input from
becoming a general-purpose server-side request primitive.

### Processing Model

Ingestion is synchronous. A background job system would improve resilience for
slow CPUs, but it adds state and infrastructure outside this exercise's scope.
The UI clearly shows that ingestion may take several minutes on first use.

### Chunking

Chunks target 1,200 characters with 180 characters overlap. These conservative
defaults reduce prompt and embedding work on the supplied hardware while
retaining enough local context. Section metadata is preserved.

### Citations

The server creates citations from retrieved chunks. The LLM is not trusted to
invent or format source references.

### References

Readable text under the article's References section is retained. Citation
superscripts, edit controls, navigation, tables, and non-content markup are
removed.

## Acceptance Criteria

- A valid article produces a title, summary, and non-zero chunk count.
- A relevant question produces a grounded answer with source citations.
- A question unsupported by retrieved text produces an explicit insufficiency
  answer.
- Unsafe, invalid, unreachable, oversized, and empty article inputs produce
  actionable errors.
- Vector searches always filter by article ID.
- `docker compose up --build` defines and starts the complete local stack,
  including model initialization.
- Fast tests pass with Ollama and Qdrant mocked.
- A separate integration test exercises real Ollama generation/embeddings and
  real Qdrant storage/retrieval.
- Coverage enforcement reports at least 85% application line coverage.
- Required planning, operation, configuration, test, and evidence artefacts are
  present in the repository.

## Open Questions Resolved

- **Use a 3B model?** No by default. On 8 GB RAM alongside Docker and Qdrant,
  a 1.5B model is a more reliable reviewer experience.
- **Use in-process FAISS?** No. Qdrant clearly satisfies the standalone vector
  database requirement and has a small operational footprint.
- **Store summaries in a database?** No. The browser receives the summary in
  the ingestion response; Qdrant persists the article chunks needed for chat.
- **Use chat history for retrieval?** No. Retrieval uses the current question.
  A bounded recent history is included only in the answer prompt.
- **Add extra product features?** No. Work remains focused on the required
  ingestion, summary, and chat flow.
