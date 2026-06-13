import { AppError } from "../../src/server/domain/errors.js";
import {
  WikipediaClient,
  canonicalizeWikipediaUrl
} from "../../src/server/adapters/wikipedia.js";

describe("canonicalizeWikipediaUrl", () => {
  it("accepts and normalizes an English article URL", () => {
    expect(
      canonicalizeWikipediaUrl(
        " https://en.wikipedia.org/wiki/Retrieval-augmented_generation?oldid=1#A "
      )
    ).toBe("https://en.wikipedia.org/wiki/Retrieval-augmented_generation");
  });

  it.each([
    "not a url",
    "http://en.wikipedia.org/wiki/RAG",
    "https://de.wikipedia.org/wiki/RAG",
    "https://en.wikipedia.org:444/wiki/RAG",
    "https://user@en.wikipedia.org/wiki/RAG",
    "https://en.wikipedia.org/w/index.php?title=RAG",
    "https://en.wikipedia.org/wiki/Special:Random",
    "https://en.wikipedia.org/wiki/"
  ])("rejects unsupported input %s", (url) => {
    expect(() => canonicalizeWikipediaUrl(url)).toThrow(AppError);
  });
});

describe("WikipediaClient", () => {
  it("downloads HTML and sets safe request options", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response("<html>article</html>", {
        status: 200,
        headers: { "content-length": "20" }
      })
    );
    const client = new WikipediaClient({
      timeoutMs: 100,
      maxBytes: 100,
      fetchImpl
    });

    await expect(
      client.fetch("https://en.wikipedia.org/wiki/Test")
    ).resolves.toEqual({
      canonicalUrl: "https://en.wikipedia.org/wiki/Test",
      html: "<html>article</html>"
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://en.wikipedia.org/wiki/Test",
      expect.objectContaining({ redirect: "error" })
    );
  });

  it("rejects a declared oversized response", async () => {
    const client = new WikipediaClient({
      timeoutMs: 100,
      maxBytes: 5,
      fetchImpl: vi.fn().mockResolvedValue(
        new Response("large", {
          status: 200,
          headers: { "content-length": "99" }
        })
      )
    });
    await expect(
      client.fetch("https://en.wikipedia.org/wiki/Test")
    ).rejects.toMatchObject({ code: "ARTICLE_TOO_LARGE", statusCode: 413 });
  });

  it("rejects an actually oversized response", async () => {
    const client = new WikipediaClient({
      timeoutMs: 100,
      maxBytes: 3,
      fetchImpl: vi.fn().mockResolvedValue(new Response("large"))
    });
    await expect(
      client.fetch("https://en.wikipedia.org/wiki/Test")
    ).rejects.toMatchObject({ code: "ARTICLE_TOO_LARGE" });
  });

  it("maps HTTP and transport failures", async () => {
    const httpClient = new WikipediaClient({
      timeoutMs: 100,
      maxBytes: 100,
      fetchImpl: vi.fn().mockResolvedValue(new Response("", { status: 404 }))
    });
    await expect(
      httpClient.fetch("https://en.wikipedia.org/wiki/Missing")
    ).rejects.toMatchObject({ code: "ARTICLE_FETCH_FAILED", statusCode: 502 });

    const failedClient = new WikipediaClient({
      timeoutMs: 100,
      maxBytes: 100,
      fetchImpl: vi.fn().mockRejectedValue(new Error("offline"))
    });
    await expect(
      failedClient.fetch("https://en.wikipedia.org/wiki/Test")
    ).rejects.toMatchObject({ code: "ARTICLE_FETCH_FAILED" });
  });

  it("maps aborted requests to a timeout", async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        })
    );
    const client = new WikipediaClient({
      timeoutMs: 1,
      maxBytes: 100,
      fetchImpl
    });

    await expect(
      client.fetch("https://en.wikipedia.org/wiki/Test")
    ).rejects.toMatchObject({ code: "ARTICLE_FETCH_TIMEOUT", statusCode: 504 });
  });
});
