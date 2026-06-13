import { AppError } from "../../src/server/domain/errors.js";
import { buildApp } from "../../src/server/app.js";

const articleId = "d9428888-122b-11e1-b85c-61cd3cbb3210";

function dependencies() {
  return {
    ingestion: {
      execute: vi.fn().mockResolvedValue({
        articleId,
        title: "Article",
        url: "https://en.wikipedia.org/wiki/Article",
        summary: "Summary",
        chunkCount: 2
      })
    },
    chat: {
      execute: vi.fn().mockResolvedValue({
        answer: "Answer",
        citations: []
      })
    }
  };
}

describe("Fastify app", () => {
  it("reports health", async () => {
    const app = await buildApp(dependencies(), { staticDir: false });
    const response = await app.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    await app.close();
  });

  it("ingests a valid request", async () => {
    const deps = dependencies();
    const app = await buildApp(deps, { staticDir: false });
    const response = await app.inject({
      method: "POST",
      url: "/api/articles/ingest",
      payload: { url: "https://en.wikipedia.org/wiki/Article" }
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ title: "Article", chunkCount: 2 });
    expect(deps.ingestion.execute).toHaveBeenCalledWith(
      "https://en.wikipedia.org/wiki/Article"
    );
    await app.close();
  });

  it("answers a valid article question", async () => {
    const deps = dependencies();
    const app = await buildApp(deps, { staticDir: false });
    const response = await app.inject({
      method: "POST",
      url: `/api/articles/${articleId}/chat`,
      payload: {
        question: "What is it?",
        history: [{ role: "user", content: "Earlier" }]
      }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ answer: "Answer", citations: [] });
    expect(deps.chat.execute).toHaveBeenCalledWith(articleId, "What is it?", [
      { role: "user", content: "Earlier" }
    ]);
    await app.close();
  });

  it.each([
    {
      url: "/api/articles/ingest",
      payload: {},
      message: "Provide a valid Wikipedia URL."
    },
    {
      url: "/api/articles/not-a-uuid/chat",
      payload: { question: "Question" },
      message: "Provide a valid article ID"
    },
    {
      url: `/api/articles/${articleId}/chat`,
      payload: { question: "" },
      message: "Provide a valid article ID"
    }
  ])("rejects invalid request to $url", async ({ url, payload, message }) => {
    const app = await buildApp(dependencies(), { staticDir: false });
    const response = await app.inject({ method: "POST", url, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.message).toContain(message);
    await app.close();
  });

  it("maps expected and unexpected service errors safely", async () => {
    const expected = dependencies();
    expected.ingestion.execute.mockRejectedValue(
      new AppError("EMPTY_ARTICLE", "No readable article.", 422)
    );
    const expectedApp = await buildApp(expected, { staticDir: false });
    const response = await expectedApp.inject({
      method: "POST",
      url: "/api/articles/ingest",
      payload: { url: "https://en.wikipedia.org/wiki/Empty" }
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      error: { code: "EMPTY_ARTICLE", message: "No readable article." }
    });
    await expectedApp.close();

    const unexpected = dependencies();
    unexpected.chat.execute.mockRejectedValue(new Error("database secret"));
    const unexpectedApp = await buildApp(unexpected, { staticDir: false });
    const failure = await unexpectedApp.inject({
      method: "POST",
      url: `/api/articles/${articleId}/chat`,
      payload: { question: "Question" }
    });
    expect(failure.statusCode).toBe(500);
    expect(failure.body).not.toContain("database secret");
    await unexpectedApp.close();
  });

  it("returns structured API not-found errors", async () => {
    const app = await buildApp(dependencies(), { staticDir: false });
    const response = await app.inject({ method: "GET", url: "/api/missing" });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("NOT_FOUND");
    await app.close();
  });
});
