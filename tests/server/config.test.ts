import { loadConfig } from "../../src/server/config.js";

describe("loadConfig", () => {
  it("provides laptop-friendly defaults", () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      PORT: 3000,
      OLLAMA_CHAT_MODEL: "qwen2.5:1.5b",
      OLLAMA_EMBED_MODEL: "nomic-embed-text",
      LLM_TIMEOUT_MS: 600000,
      CHUNK_SIZE: 1200,
      CHUNK_OVERLAP: 180
    });
  });

  it("coerces valid environment values", () => {
    expect(
      loadConfig({
        PORT: "4000",
        CHUNK_SIZE: "500",
        CHUNK_OVERLAP: "50",
        RETRIEVAL_TOP_K: "6"
      })
    ).toMatchObject({
      PORT: 4000,
      CHUNK_SIZE: 500,
      CHUNK_OVERLAP: 50,
      RETRIEVAL_TOP_K: 6
    });
  });

  it("rejects invalid values and overlap", () => {
    expect(() => loadConfig({ PORT: "70000" })).toThrow();
    expect(() =>
      loadConfig({ CHUNK_SIZE: "200", CHUNK_OVERLAP: "200" })
    ).toThrow("CHUNK_OVERLAP");
  });
});
