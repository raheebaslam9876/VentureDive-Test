import { readFile } from "node:fs/promises";
import { parseArticle } from "../../src/server/services/article-parser.js";

describe("parseArticle", () => {
  it("extracts ordered article sections and useful references", async () => {
    const html = await readFile("tests/fixtures/article.html", "utf8");
    const article = parseArticle(html);

    expect(article.title).toBe("Retrieval-augmented generation");
    expect(article.sections.map((section) => section.heading)).toEqual([
      "Introduction",
      "Overview",
      "References"
    ]);
    expect(article.sections[0].text).toContain(
      "combines information retrieval"
    );
    expect(article.sections[0].text).not.toContain("[1]");
    expect(article.sections[1].text).not.toContain("table should disappear");
    expect(article.sections[2].text).toContain("introduced");
  });

  it("uses a main element as a fallback content root", () => {
    const article = parseArticle(`
      <main>
        <h1>Fallback</h1>
        <p>This fallback article has enough readable text to be accepted by the parser.</p>
      </main>
    `);
    expect(article).toEqual({
      title: "Fallback",
      sections: [
        {
          heading: "Introduction",
          text: "This fallback article has enough readable text to be accepted by the parser."
        }
      ]
    });
  });

  it("rejects missing and empty article content", () => {
    expect(() => parseArticle("<html><h1>Title</h1></html>")).toThrow(
      "readable Wikipedia article"
    );
    expect(() =>
      parseArticle(
        '<h1 id="firstHeading">Empty</h1><div id="mw-content-text"><div class="mw-parser-output"><p>Short</p></div></div>'
      )
    ).toThrow("enough readable article text");
  });
});
