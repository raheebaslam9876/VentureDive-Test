# Local Wikipedia RAG Chat

A containerized single-article retrieval-augmented generation application. It
scrapes an English Wikipedia article, summarizes it with local Ollama
inference, stores local embeddings in Qdrant, and answers questions only from
retrieved article passages.

## Hardware-Aware Defaults

The defaults target the supplied Intel i5-6300U laptop with 8 GB RAM and
integrated graphics:

- Generation: `qwen2.5:1.5b`
- Embeddings: `nomic-embed-text`
- Chunk target: 1,200 characters
- Retrieval: 4 chunks, bounded to 6,000 context characters

The first startup downloads both models. Model pull time depends on the
connection; CPU inference can take several minutes for long articles.

## Run the Complete Stack

Prerequisites:

- Docker Desktop with Compose
- At least 6 GB memory available to Docker
- Internet access on first start for Docker images, Ollama models, and the
  submitted Wikipedia URL

Start everything:

```bash
docker compose up --build
```

Then open <http://localhost:3000>.

Compose starts the application, Qdrant, Ollama, and a one-time model bootstrap
service. Model and vector data persist in named Docker volumes.

Stop the stack:

```bash
docker compose down
```

To also remove downloaded models and indexed vectors:

```bash
docker compose down --volumes
```

## Use the Application

1. Paste a normal English Wikipedia article URL such as
   `https://en.wikipedia.org/wiki/Retrieval-augmented_generation`.
2. Wait while the article is extracted, summarized, embedded, and indexed.
3. Read the summary and ask questions in the chat section.
4. Inspect section citations attached to generated answers.

Only `https://en.wikipedia.org/wiki/...` article pages are accepted. The app
does not use hosted inference APIs.

## Working Screenshots

The [`screenshots`](screenshots/) directory contains manually captured evidence
from the containerized application running at `http://localhost:3000`:

| Screenshot                       | Demonstrates                                            |
| -------------------------------- | ------------------------------------------------------- |
| [img1.PNG](screenshots/img1.PNG) | Landing page and Wikipedia URL input                    |
| [img2.PNG](screenshots/img2.PNG) | Rejection of a non-Wikipedia URL                        |
| [img3.PNG](screenshots/img3.PNG) | Generated article summary and indexed chunk count       |
| [img4.PNG](screenshots/img4.PNG) | Chat interface ready for article questions              |
| [img5.PNG](screenshots/img5.PNG) | Retrieval and local answer generation in progress       |
| [img6.PNG](screenshots/img6.PNG) | Grounded answer with a source citation                  |
| [img7.PNG](screenshots/img7.PNG) | Insufficient-context response for an unrelated question |
| [img8.PNG](screenshots/img8.PNG) | Successful ingestion and summary of a second article    |
| [img9.PNG](screenshots/img9.PNG) | Grounded answer and citation for the second article     |

These images are supporting evidence only. Reviewers can reproduce the same
workflow by starting the stack and following **Use the Application** above.

## Local Development

Prerequisites:

- Node.js 22 or newer
- npm
- Docker Desktop with Compose

```bash
npm install
docker compose up -d qdrant ollama ollama-init
npm run dev
```

The dependency command starts only Ollama, model initialization, and Qdrant.
The React development server runs on <http://localhost:5173> and proxies API
requests to the Fastify development server on port 3000.

Do not run the Compose `app` service at the same time as `npm run dev`, because
both backend processes use port 3000.

To stop local dependencies:

```bash
docker compose stop qdrant ollama
```

The Node server loads `.env` automatically for local development. Values
already supplied by the shell take precedence, and validated application
defaults are used when a value is absent. `.env` is ignored by Git;
`.env.example` documents the supported settings.

## Quality Commands

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run coverage
npm run build
```

Fast tests mock Ollama and Qdrant. Thin process entrypoints, generated bundles,
and type-only shared contracts are excluded from coverage in
`vitest.config.ts`.

Latest recorded fast-suite result: 63 tests passed across 13 files, with
96.73% line coverage. The report summary is committed under `coverage/`.

## Real-Stack Integration Test

Start the Compose stack and ensure both configured models are available. In
PowerShell:

```powershell
$env:RUN_INTEGRATION="true"
npm.cmd run test:integration
```

On Bash:

```bash
RUN_INTEGRATION=true npm run test:integration
```

The test performs real embedding, Qdrant replacement, article-filtered search,
and local generation. It is intentionally excluded from the fast test suite.

## Configuration

| Variable                 |            Default | Purpose                           |
| ------------------------ | -----------------: | --------------------------------- |
| `APP_PORT`               |             `3000` | Host port in Compose              |
| `OLLAMA_CHAT_MODEL`      |     `qwen2.5:1.5b` | Local generation model            |
| `OLLAMA_EMBED_MODEL`     | `nomic-embed-text` | Local embedding model             |
| `QDRANT_COLLECTION`      | `wikipedia_chunks` | Vector collection                 |
| `FETCH_TIMEOUT_MS`       |            `15000` | Wikipedia request timeout         |
| `LLM_TIMEOUT_MS`         |           `600000` | Local model request timeout       |
| `MAX_ARTICLE_BYTES`      |          `5000000` | Maximum downloaded HTML size      |
| `CHUNK_SIZE`             |             `1200` | Target chunk characters           |
| `CHUNK_OVERLAP`          |              `180` | Chunk overlap characters          |
| `EMBED_BATCH_SIZE`       |                `8` | Embeddings sent per local request |
| `RETRIEVAL_TOP_K`        |                `4` | Retrieved chunks per question     |
| `MAX_CHAT_CONTEXT_CHARS` |             `6000` | Maximum RAG context size          |

All server defaults are listed in `.env.example`.

## Architecture

The React UI calls a Fastify API. Ingestion validates the URL, downloads and
parses Wikipedia HTML, chunks text by section, generates local embeddings,
stores points in Qdrant, and creates a local summary. Chat embeds the current
question, performs Qdrant search filtered by article ID, and sends only those
passages to Ollama. Citations are built by the server from retrieved metadata.

See `REQUIREMENTS.md`, `DESIGN.md`, and `TASKS.md` for decisions, detailed data
flow, contracts, trade-offs, and the AI-assisted execution record.

## Troubleshooting

- **First start appears stuck:** inspect `docker compose logs -f ollama-init`.
  Model downloads must finish before the app starts.
- **Docker runs out of memory:** close other applications, increase Docker's
  memory allocation if possible, or set an even smaller compatible Ollama chat
  model.
- **Embedding dimension mismatch:** change `QDRANT_COLLECTION` or remove the
  Qdrant volume after changing embedding models.
- **Slow ingestion:** expected on the specified dual-core CPU. Choose a shorter
  article for evaluation.
- **Wikipedia fetch fails:** confirm Docker has internet access and the URL is a
  normal English article page.

## Security Boundaries

The URL validator allows only HTTPS English Wikipedia article paths and rejects
credentials, alternate ports, special namespaces, redirects, and arbitrary
hosts. Downloads are timed and size limited. Article content is treated as
untrusted prompt context. Full article text and prompts are not logged.
