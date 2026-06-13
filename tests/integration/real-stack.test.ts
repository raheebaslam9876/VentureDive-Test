import { OllamaClient } from "../../src/server/adapters/ollama.js";
import { QdrantStore } from "../../src/server/adapters/qdrant.js";
import { stableUuid } from "../../src/server/domain/ids.js";

const enabled = process.env.RUN_INTEGRATION === "true";

describe.runIf(enabled)("real Ollama and Qdrant integration", () => {
  it("embeds, stores, retrieves, and generates using the wired stack", async () => {
    const model = new OllamaClient({
      baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
      chatModel: process.env.OLLAMA_CHAT_MODEL ?? "qwen2.5:1.5b",
      embedModel: process.env.OLLAMA_EMBED_MODEL ?? "nomic-embed-text",
      timeoutMs: 240000
    });
    const store = new QdrantStore({
      baseUrl: process.env.QDRANT_URL ?? "http://localhost:6333",
      collection:
        process.env.QDRANT_COLLECTION ?? "wikipedia_chunks_integration"
    });
    const articleId = stableUuid("integration-article");
    const [vector] = await model.embed([
      "Retrieval-augmented generation combines retrieval with generation."
    ]);

    await store.replaceArticle([
      {
        id: stableUuid("integration-point"),
        articleId,
        title: "Integration Article",
        url: "https://en.wikipedia.org/wiki/Test",
        section: "Overview",
        index: 0,
        text: "Retrieval-augmented generation combines retrieval with generation.",
        vector
      }
    ]);

    const [query] = await model.embed(["What does RAG combine?"]);
    const hits = await store.search(articleId, query, 1);
    expect(hits[0]).toMatchObject({
      articleId,
      section: "Overview"
    });

    const answer = await model.generate(
      `Answer using only this context: ${hits[0].text}\nQuestion: What does RAG combine?`
    );
    expect(answer.length).toBeGreaterThan(5);
  }, 300000);
});
