import { chunkArticle } from "../../src/server/services/chunker.js";

describe("chunkArticle", () => {
  const article = {
    title: "Test Article",
    sections: [
      {
        heading: "First",
        text: [
          "First paragraph has enough words to establish its context.",
          "Second paragraph adds more details about the same subject.",
          "Third paragraph closes this compact example."
        ].join("\n\n")
      },
      {
        heading: "Second",
        text: "A separate section must retain its own heading and source metadata."
      }
    ]
  };

  it("creates deterministic, ordered, section-aware chunks", () => {
    const first = chunkArticle(article, "https://en.wikipedia.org/wiki/Test", {
      size: 120,
      overlap: 20
    });
    const second = chunkArticle(article, "https://en.wikipedia.org/wiki/Test", {
      size: 120,
      overlap: 20
    });

    expect(first.length).toBeGreaterThan(1);
    expect(first).toEqual(second);
    expect(first.map((chunk) => chunk.index)).toEqual(
      first.map((_chunk, index) => index)
    );
    expect(first[0]).toMatchObject({
      title: "Test Article",
      section: "First",
      url: "https://en.wikipedia.org/wiki/Test"
    });
    expect(first.at(-1)?.section).toBe("Second");
  });

  it("splits long sentences at safe hard boundaries", () => {
    const chunks = chunkArticle(
      {
        title: "Long",
        sections: [{ heading: "Body", text: "word ".repeat(100).trim() }]
      },
      "https://en.wikipedia.org/wiki/Long",
      { size: 100, overlap: 10 }
    );
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((chunk) => chunk.text.length <= 110)).toBe(true);
  });

  it("validates chunk settings", () => {
    expect(() =>
      chunkArticle(article, "https://en.wikipedia.org/wiki/Test", {
        size: 50,
        overlap: 50
      })
    ).toThrow("Invalid chunk size or overlap");
  });
});
