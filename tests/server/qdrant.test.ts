import { QdrantStore } from "../../src/server/adapters/qdrant.js";

const chunk = {
  id: "point-id",
  articleId: "article-id",
  title: "Article",
  url: "https://en.wikipedia.org/wiki/Article",
  section: "Overview",
  index: 0,
  text: "Grounded article text.",
  vector: [0.1, 0.2]
};

function store(fetchImpl: typeof fetch) {
  return new QdrantStore({
    baseUrl: "http://qdrant:6333/",
    collection: "test",
    fetchImpl
  });
}

describe("QdrantStore", () => {
  it("creates a collection then replaces article points", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockImplementation(
        async () => new Response(JSON.stringify({ result: {}, status: "ok" }))
      );
    await store(fetchImpl).replaceArticle([chunk]);

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls[1][0]).toContain("/collections/test");
    expect(fetchImpl.mock.calls[2][0]).toContain("/points/delete");
    expect(fetchImpl.mock.calls[2][1]?.body).toContain('"articleId"');
    expect(fetchImpl.mock.calls[3][1]?.body).toContain(
      '"Grounded article text."'
    );
  });

  it("uses an existing collection with matching dimensions", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: { config: { params: { vectors: { size: 2 } } } }
          })
        )
      )
      .mockImplementation(
        async () => new Response(JSON.stringify({ result: {}, status: "ok" }))
      );
    const instance = store(fetchImpl);
    await instance.replaceArticle([chunk]);
    await instance.replaceArticle([chunk]);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it("rejects mismatched vector dimensions", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          result: { config: { params: { vectors: { size: 3 } } } }
        })
      )
    );
    await expect(
      store(fetchImpl).replaceArticle([chunk])
    ).rejects.toMatchObject({
      code: "VECTOR_DIMENSION_MISMATCH"
    });
    await expect(
      store(fetchImpl).replaceArticle([
        chunk,
        { ...chunk, id: "two", vector: [0.1] }
      ])
    ).rejects.toMatchObject({ code: "INVALID_EMBEDDINGS" });
  });

  it("searches with an article filter and maps payloads", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          result: [
            {
              id: "point-id",
              score: 0.9,
              payload: {
                articleId: "article-id",
                title: "Article",
                url: "https://en.wikipedia.org/wiki/Article",
                section: "Overview",
                index: 0,
                text: "Grounded article text."
              }
            }
          ]
        })
      )
    );
    await expect(
      store(fetchImpl).search("article-id", [0.1, 0.2], 4)
    ).resolves.toEqual([
      {
        id: "point-id",
        score: 0.9,
        articleId: "article-id",
        title: "Article",
        url: "https://en.wikipedia.org/wiki/Article",
        section: "Overview",
        index: 0,
        text: "Grounded article text."
      }
    ]);
    expect(fetchImpl.mock.calls[0][1]?.body).toContain('"articleId"');
  });

  it("handles empty replacement and invalid responses", async () => {
    const fetchImpl = vi.fn();
    await expect(store(fetchImpl).replaceArticle([])).resolves.toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();

    const invalid = store(
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: [{}] })))
    );
    await expect(invalid.search("id", [1], 1)).rejects.toMatchObject({
      code: "VECTOR_STORE_INVALID_RESPONSE"
    });
  });

  it("maps Qdrant HTTP, network, and JSON failures", async () => {
    await expect(
      store(
        vi.fn().mockResolvedValue(new Response("down", { status: 500 }))
      ).search("id", [1], 1)
    ).rejects.toMatchObject({ code: "VECTOR_STORE_UNAVAILABLE" });

    await expect(
      store(vi.fn().mockRejectedValue(new Error("offline"))).search(
        "id",
        [1],
        1
      )
    ).rejects.toMatchObject({ code: "VECTOR_STORE_UNAVAILABLE" });

    await expect(
      store(vi.fn().mockResolvedValue(new Response("not-json"))).search(
        "id",
        [1],
        1
      )
    ).rejects.toMatchObject({ code: "VECTOR_STORE_INVALID_RESPONSE" });
  });
});
