import * as cheerio from "cheerio";
import { AppError } from "../domain/errors.js";
import type { ArticleSection, ParsedArticle } from "../domain/models.js";

function cleanText(value: string): string {
  return value
    .replace(/\[\s*(?:edit|\d+|note \d+)\s*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseArticle(html: string): ParsedArticle {
  const $ = cheerio.load(html);
  const content = $("#mw-content-text .mw-parser-output").first();
  const fallback = $("main, #bodyContent").first();
  const root = content.length ? content : fallback;

  root
    .find(
      [
        "script",
        "style",
        "table",
        "figure",
        "nav",
        ".mw-editsection",
        ".navbox",
        ".vertical-navbox",
        ".hatnote",
        ".shortdescription",
        ".metadata",
        ".ambox",
        ".thumb",
        ".sistersitebox",
        "sup.reference"
      ].join(",")
    )
    .remove();

  const title = cleanText(
    $("#firstHeading").first().text() || $("h1").first().text()
  );
  if (!title || !root.length) {
    throw new AppError(
      "EMPTY_ARTICLE",
      "The page does not contain a readable Wikipedia article.",
      422
    );
  }

  const sections: ArticleSection[] = [];
  let heading = "Introduction";
  let paragraphs: string[] = [];

  const flush = () => {
    const text = cleanText(paragraphs.join("\n\n"));
    if (text.length >= 40) {
      sections.push({ heading, text });
    }
    paragraphs = [];
  };

  root.children().each((_index, element) => {
    const tagName = element.tagName?.toLowerCase();
    const current = $(element);

    if (tagName === "h2" || tagName === "h3") {
      flush();
      heading = cleanText(
        current.find(".mw-headline").first().text() || current.text()
      );
      return;
    }

    if (tagName === "p") {
      const text = cleanText(current.text());
      if (text.length >= 20) {
        paragraphs.push(text);
      }
      return;
    }

    if (
      heading.toLowerCase() === "references" &&
      (tagName === "ol" || current.hasClass("reflist"))
    ) {
      current.find("li").each((_liIndex, item) => {
        const text = cleanText($(item).text());
        if (text.length >= 20) {
          paragraphs.push(text);
        }
      });
    }
  });
  flush();

  if (!sections.length) {
    throw new AppError(
      "EMPTY_ARTICLE",
      "The page does not contain enough readable article text.",
      422
    );
  }

  return { title, sections };
}
