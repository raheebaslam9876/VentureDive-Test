import { stableUuid } from "../domain/ids.js";
import type {
  ArticleChunk,
  ArticleSection,
  ParsedArticle
} from "../domain/models.js";

export interface ChunkOptions {
  size: number;
  overlap: number;
}

function splitLongText(text: string, size: number): string[] {
  const pieces: string[] = [];
  let remaining = text.trim();

  while (remaining.length > size) {
    const window = remaining.slice(0, size + 1);
    const sentence = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? ")
    );
    const whitespace = window.lastIndexOf(" ");
    const boundary = sentence >= size * 0.55 ? sentence + 1 : whitespace;
    const splitAt = boundary >= size * 0.55 ? boundary : size;
    pieces.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    pieces.push(remaining);
  }
  return pieces;
}

function sectionPieces(section: ArticleSection, size: number): string[] {
  return section.text
    .split(/\n{2,}/)
    .flatMap((paragraph) => splitLongText(paragraph, size))
    .filter(Boolean);
}

export function chunkArticle(
  article: ParsedArticle,
  url: string,
  options: ChunkOptions
): ArticleChunk[] {
  if (
    !Number.isInteger(options.size) ||
    !Number.isInteger(options.overlap) ||
    options.size < 100 ||
    options.overlap < 0 ||
    options.overlap >= options.size
  ) {
    throw new Error("Invalid chunk size or overlap.");
  }

  const articleId = stableUuid(url);
  const chunks: ArticleChunk[] = [];

  for (const section of article.sections) {
    const pieces = sectionPieces(section, options.size);
    let current = "";

    const emit = () => {
      const text = current.trim();
      if (!text) return;
      const index = chunks.length;
      chunks.push({
        id: stableUuid(`${articleId}:${index}:${text}`),
        articleId,
        title: article.title,
        url,
        section: section.heading,
        index,
        text
      });
      current = text.slice(-options.overlap).trim();
    };

    for (const piece of pieces) {
      if (!current) {
        current = piece;
      } else if (`${current}\n\n${piece}`.length <= options.size) {
        current = `${current}\n\n${piece}`;
      } else {
        emit();
        current = current ? `${current}\n\n${piece}` : piece;
        if (current.length > options.size + options.overlap) {
          const overflow = splitLongText(current, options.size);
          current = "";
          for (const part of overflow) {
            current = part;
            emit();
          }
        }
      }
    }
    emit();
  }

  return chunks;
}
