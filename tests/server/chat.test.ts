import {
  ChatService,
  INSUFFICIENT_ANSWER
} from "../../src/server/services/chat.js";

const hits = [
  {
    id: "1",
    articleId: "article",
    title: "RAG",
    url: "https://en.wikipedia.org/wiki/RAG",
    section: "Overview",
    index: 0,
    text: "RAG combines retrieval with generation.",
    score: 0.9
  },
  {
    id: "2",
    articleId: "article",
    title: "RAG",
    url: "https://en.wikipedia.org/wiki/RAG",
    section: "Overview",
    index: 1,
    text: "It supplies external context to a model.",
    score: 0.8
  }
];

describe("ChatService", () => {
  it("embeds, retrieves, prompts with context, and creates citations", async () => {
    const model = {
      embed: vi.fn().mockResolvedValue([[0.1, 0.2]]),
      generate: vi.fn().mockResolvedValue("Grounded answer.")
    };
    const store = {
      replaceArticle: vi.fn(),
      search: vi.fn().mockResolvedValue(hits)
    };
    const result = await new ChatService(model, store, {
      topK: 4,
      maxContextCharacters: 1000
    }).execute("article", "What is RAG?", [
      { role: "user", content: "Earlier question" }
    ]);

    expect(store.search).toHaveBeenCalledWith("article", [0.1, 0.2], 4);
    expect(model.generate).toHaveBeenCalledWith(
      expect.stringContaining("RAG combines retrieval")
    );
    expect(result).toEqual({
      answer: "Grounded answer.",
      citations: [
        {
          section: "Overview",
          url: "https://en.wikipedia.org/wiki/RAG",
          excerpt: "RAG combines retrieval with generation."
        }
      ]
    });
  });

  it("returns insufficiency without generation when retrieval is empty", async () => {
    const model = {
      embed: vi.fn().mockResolvedValue([[1]]),
      generate: vi.fn()
    };
    const store = {
      replaceArticle: vi.fn(),
      search: vi.fn().mockResolvedValue([])
    };
    await expect(
      new ChatService(model, store, {
        topK: 4,
        maxContextCharacters: 100
      }).execute("article", "Unknown")
    ).resolves.toEqual({ answer: INSUFFICIENT_ANSWER, citations: [] });
    expect(model.generate).not.toHaveBeenCalled();
  });

  it("bounds context and citation excerpts", async () => {
    const model = {
      embed: vi.fn().mockResolvedValue([[1]]),
      generate: vi.fn().mockResolvedValue("Answer")
    };
    const store = {
      replaceArticle: vi.fn(),
      search: vi.fn().mockResolvedValue([
        { ...hits[0], text: "a".repeat(300) },
        { ...hits[1], section: "Second", text: "ignored" }
      ])
    };
    const result = await new ChatService(model, store, {
      topK: 2,
      maxContextCharacters: 100
    }).execute("article", "Question");
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0].excerpt).toHaveLength(220);
    expect(model.generate).not.toHaveBeenCalledWith(
      expect.stringContaining("ignored")
    );
  });

  it("rejects a missing question embedding", async () => {
    const model = { embed: vi.fn().mockResolvedValue([]), generate: vi.fn() };
    const store = { replaceArticle: vi.fn(), search: vi.fn() };
    await expect(
      new ChatService(model, store, {
        topK: 4,
        maxContextCharacters: 100
      }).execute("article", "Question")
    ).rejects.toMatchObject({ code: "INVALID_EMBEDDINGS" });
  });
});
