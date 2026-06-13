import { IngestionService } from "../../src/server/services/ingestion.js";
import { Summarizer } from "../../src/server/services/summarizer.js";

const html = `
  <h1 id="firstHeading">Article</h1>
  <div id="mw-content-text"><div class="mw-parser-output">
    <p>This article contains enough factual text to create a useful indexed chunk for testing.</p>
  </div></div>
`;

describe("IngestionService", () => {
  it("coordinates fetch, parse, embed, summarize, and replace", async () => {
    const source = {
      fetch: vi.fn().mockResolvedValue({
        canonicalUrl: "https://en.wikipedia.org/wiki/Article",
        html
      })
    };
    const model = {
      embed: vi.fn().mockResolvedValue([[0.1, 0.2]]),
      generate: vi.fn().mockResolvedValue("A concise summary.")
    };
    const store = { replaceArticle: vi.fn(), search: vi.fn() };
    const service = new IngestionService(
      source,
      model,
      store,
      new Summarizer(model),
      { size: 1200, overlap: 180, embedBatchSize: 1 }
    );

    const result = await service.execute("input");
    expect(result).toMatchObject({
      title: "Article",
      url: "https://en.wikipedia.org/wiki/Article",
      summary: "A concise summary.",
      chunkCount: 1
    });
    expect(result.articleId).toMatch(/^[\da-f-]{36}$/);
    expect(model.embed).toHaveBeenCalledWith([
      expect.stringContaining("factual text")
    ]);
    expect(store.replaceArticle).toHaveBeenCalledWith([
      expect.objectContaining({ vector: [0.1, 0.2] })
    ]);
  });

  it("embeds chunks in configured batches", async () => {
    const source = {
      fetch: vi.fn().mockResolvedValue({
        canonicalUrl: "https://en.wikipedia.org/wiki/Article",
        html: `
          <h1 id="firstHeading">Article</h1>
          <div id="mw-content-text"><div class="mw-parser-output">
            <p>${"First paragraph sentence. ".repeat(8)}</p>
            <p>${"Second paragraph sentence. ".repeat(8)}</p>
          </div></div>
        `
      })
    };
    const model = {
      embed: vi
        .fn()
        .mockImplementation(async (texts: string[]) =>
          texts.map((_text, index) => [index + 1])
        ),
      generate: vi.fn().mockResolvedValue("Summary")
    };
    const store = { replaceArticle: vi.fn(), search: vi.fn() };
    await new IngestionService(source, model, store, new Summarizer(model), {
      size: 200,
      overlap: 20,
      embedBatchSize: 1
    }).execute("input");
    expect(model.embed.mock.calls.length).toBeGreaterThan(1);
  });

  it("rejects unexpected embedding counts", async () => {
    const source = {
      fetch: vi.fn().mockResolvedValue({
        canonicalUrl: "https://en.wikipedia.org/wiki/Article",
        html
      })
    };
    const model = {
      embed: vi.fn().mockResolvedValue([]),
      generate: vi.fn()
    };
    const store = { replaceArticle: vi.fn(), search: vi.fn() };
    await expect(
      new IngestionService(source, model, store, new Summarizer(model), {
        size: 1200,
        overlap: 180,
        embedBatchSize: 8
      }).execute("input")
    ).rejects.toMatchObject({ code: "INVALID_EMBEDDINGS" });
    expect(store.replaceArticle).not.toHaveBeenCalled();
  });
});
