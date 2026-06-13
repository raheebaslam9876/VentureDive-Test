import { OllamaClient } from "../../src/server/adapters/ollama.js";

function client(fetchImpl: typeof fetch, timeoutMs = 100) {
  return new OllamaClient({
    baseUrl: "http://ollama:11434/",
    chatModel: "chat",
    embedModel: "embed",
    timeoutMs,
    fetchImpl
  });
}

describe("OllamaClient", () => {
  it("generates text with local deterministic settings", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ response: " answer " }))
      );
    await expect(client(fetchImpl).generate("prompt")).resolves.toBe("answer");
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://ollama:11434/api/generate",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"num_predict":220')
      })
    );
  });

  it("embeds batches and handles an empty batch", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          embeddings: [
            [0.1, 0.2],
            [0.3, 0.4]
          ]
        })
      )
    );
    await expect(client(fetchImpl).embed(["one", "two"])).resolves.toEqual([
      [0.1, 0.2],
      [0.3, 0.4]
    ]);
    await expect(client(fetchImpl).embed([])).resolves.toEqual([]);
  });

  it.each([
    [{ response: "" }, "generate"],
    [{ response: 123 }, "generate"],
    [{ embeddings: [[1]] }, "embed"],
    [{ embeddings: [["bad"]] }, "embed"]
  ])("rejects malformed %s responses", async (body, method) => {
    const instance = client(
      vi.fn().mockResolvedValue(new Response(JSON.stringify(body)))
    );
    const action =
      method === "generate"
        ? instance.generate("prompt")
        : instance.embed(["one", "two"]);
    await expect(action).rejects.toMatchObject({
      code: "OLLAMA_INVALID_RESPONSE"
    });
  });

  it("maps missing models and unavailable service errors", async () => {
    await expect(
      client(
        vi
          .fn()
          .mockResolvedValue(new Response("model not found", { status: 404 }))
      ).generate("prompt")
    ).rejects.toMatchObject({ code: "OLLAMA_MODEL_MISSING", statusCode: 503 });

    await expect(
      client(vi.fn().mockRejectedValue(new Error("offline"))).generate("prompt")
    ).rejects.toMatchObject({ code: "OLLAMA_UNAVAILABLE" });
  });

  it("maps request timeouts", async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError"))
          );
        })
    );
    await expect(client(fetchImpl, 1).generate("prompt")).rejects.toMatchObject(
      {
        code: "OLLAMA_TIMEOUT",
        statusCode: 504
      }
    );
  });
});
