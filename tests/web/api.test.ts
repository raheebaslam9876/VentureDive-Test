import { api, ApiClientError } from "../../src/web/api";

describe("browser API client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts ingestion and chat requests", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            articleId: "id",
            title: "Title",
            url: "source",
            summary: "Summary",
            chunkCount: 1
          })
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ answer: "Answer", citations: [] }))
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.ingest("source")).resolves.toMatchObject({
      title: "Title"
    });
    await expect(
      api.chat("id/value", { question: "Question" })
    ).resolves.toEqual({ answer: "Answer", citations: [] });
    expect(fetchMock.mock.calls[1][0]).toContain("id%2Fvalue");
  });

  it("maps structured API and invalid responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: { code: "BAD_URL", message: "Use Wikipedia." }
            }),
            { status: 400 }
          )
        )
        .mockResolvedValueOnce(new Response("not json"))
    );
    await expect(api.ingest("bad")).rejects.toEqual(
      new ApiClientError("Use Wikipedia.", "BAD_URL")
    );
    await expect(api.ingest("bad")).rejects.toMatchObject({
      code: "INVALID_RESPONSE"
    });
  });

  it("maps network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(api.ingest("source")).rejects.toMatchObject({
      code: "NETWORK_ERROR"
    });
  });
});
