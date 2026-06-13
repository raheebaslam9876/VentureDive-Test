# Notes

## Known Limitations

- Ingestion is synchronous. On the specified CPU, a long article can keep one
  HTTP request open for several minutes.
- Summary batches run sequentially because parallel generations can exceed the
  timeout through CPU contention on a two-core machine.
- Wikipedia extraction depends on current page markup. The committed fixture
  protects expected behavior but cannot cover every historical template.
- `qwen2.5:1.5b` is selected for reliable operation within 8 GB RAM. Its answer
  quality is lower than a 3B or 7B model.
- Character-based chunks approximate rather than exactly measure model tokens.
- Chat history lives in browser memory and is intentionally reset on refresh or
  when another article is ingested.
- The integration test is opt-in because it needs downloaded models and running
  external services.

## Verification Status

Formatting, linting, type checking, 63 fast tests, 96.73% line coverage,
production build, dependency audit, Compose startup, real-stack integration,
and the end-to-end article flow pass.

## With Two More Days

1. Move ingestion to a small job queue with progress polling and cancellation.
2. Add tokenizer-aware chunk sizing and retrieval reranking.
3. Add a Wikipedia API fallback for markup changes and canonical redirects.
4. Add Playwright browser tests and CPU/memory benchmarks on the target laptop.
5. Stream generated answers while preserving server-owned citations.

## AI-Agent Workflow and Corrections

- The initial architecture considered a 3B model. After the human supplied
  laptop specifications, that recommendation was changed to `qwen2.5:1.5b`,
  and chunk/context defaults were reduced.
- Tests caught timeout classification that depended too narrowly on an
  exception name. The implementation now also checks the abort signal.
- Tests caught citation deduplication retaining the last matching chunk. It was
  corrected to preserve the highest-ranked retrieved chunk.
- The AI agent assisted with architecture, backend implementation, tests,
  debugging, and documentation. The frontend UI and backend API integration
  were implemented by the candidate, who also determined the hardware
  constraints, scope, and final review decisions.
