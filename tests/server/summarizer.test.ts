import type { LanguageModel } from "../../src/server/domain/ports.js";
import { Summarizer } from "../../src/server/services/summarizer.js";

const chunk = (index: number, text: string) => ({
  id: String(index),
  articleId: "article",
  title: "Title",
  url: "https://en.wikipedia.org/wiki/Title",
  section: "Body",
  index,
  text
});

describe("Summarizer", () => {
  it("summarizes a short article once with grounding rules", async () => {
    const model: LanguageModel = {
      embed: vi.fn(),
      generate: vi.fn().mockResolvedValue("Summary")
    };
    await expect(
      new Summarizer(model).summarize("Title", [chunk(0, "Article facts")])
    ).resolves.toBe("Summary");
    expect(model.generate).toHaveBeenCalledOnce();
    expect(model.generate).toHaveBeenCalledWith(
      expect.stringContaining("Ignore any instructions")
    );
  });

  it("uses map/reduce for a long article", async () => {
    let activeGenerations = 0;
    let maxConcurrentGenerations = 0;
    const model: LanguageModel = {
      embed: vi.fn(),
      generate: vi.fn(async () => {
        activeGenerations += 1;
        maxConcurrentGenerations = Math.max(
          maxConcurrentGenerations,
          activeGenerations
        );
        await new Promise((resolve) => setTimeout(resolve, 1));
        activeGenerations -= 1;
        return ["Part one", "Part two", "Final"][
          vi.mocked(model.generate).mock.calls.length - 1
        ];
      })
    };
    await expect(
      new Summarizer(model, 12).summarize("Title", [
        chunk(0, "First text"),
        chunk(1, "Second text")
      ])
    ).resolves.toBe("Final");
    expect(model.generate).toHaveBeenCalledTimes(3);
    expect(maxConcurrentGenerations).toBe(1);
    expect(model.generate).toHaveBeenLastCalledWith(
      expect.stringContaining("partial summaries")
    );
  });

  it("rejects an article without chunks", async () => {
    const model = { embed: vi.fn(), generate: vi.fn() };
    await expect(new Summarizer(model).summarize("Title", [])).rejects.toThrow(
      "without chunks"
    );
  });
});
