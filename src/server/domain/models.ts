export interface ArticleSection {
  heading: string;
  text: string;
}

export interface ParsedArticle {
  title: string;
  sections: ArticleSection[];
}

export interface ArticleChunk {
  id: string;
  articleId: string;
  title: string;
  url: string;
  section: string;
  index: number;
  text: string;
}

export interface EmbeddedChunk extends ArticleChunk {
  vector: number[];
}

export interface SearchHit extends ArticleChunk {
  score: number;
}
