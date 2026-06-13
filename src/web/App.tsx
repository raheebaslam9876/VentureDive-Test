import { useState, type FormEvent } from "react";
import type {
  ChatMessage,
  Citation,
  IngestResponse
} from "../shared/contracts";
import { api } from "./api";

interface DisplayMessage extends ChatMessage {
  citations?: Citation[];
}

function ErrorNotice({ message }: { message: string }) {
  return (
    <div className="error" role="alert">
      <strong>Something went wrong.</strong>
      <span>{message}</span>
    </div>
  );
}

export function App() {
  const [url, setUrl] = useState("");
  const [article, setArticle] = useState<IngestResponse | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState("");

  const ingest = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setIngesting(true);
    try {
      const result = await api.ingest(url);
      setArticle(result);
      setMessages([]);
      setQuestion("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Ingestion failed.");
    } finally {
      setIngesting(false);
    }
  };

  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!article || !trimmed) return;

    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: "user", content: trimmed }]);
    setQuestion("");
    setError("");
    setAnswering(true);
    try {
      const result = await api.chat(article.articleId, {
        question: trimmed,
        history
      });
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: result.answer,
          citations: result.citations
        }
      ]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Chat failed.");
    } finally {
      setAnswering(false);
    }
  };

  return (
    <main className="app-shell">
      <header className="hero">
        <div className="eyebrow">
          <span className="status-dot" />
          Local AI workspace
        </div>
        <h1>
          Turn any article into
          <span> reliable answers.</span>
        </h1>
        <p className="lede">
          Paste an English Wikipedia article and explore it through a private,
          locally powered conversation with traceable sources.
        </p>
      </header>

      <section className="panel ingest-panel" aria-labelledby="ingest-heading">
        <div className="panel-intro">
          <span className="step">01</span>
          <div>
            <p className="kicker">Start here</p>
            <h2 id="ingest-heading">Choose an article</h2>
            <p>We will extract, summarize, and index it locally.</p>
          </div>
        </div>
        <form onSubmit={ingest}>
          <label htmlFor="article-url">English Wikipedia article URL</label>
          <div className="input-row">
            <input
              id="article-url"
              type="url"
              required
              disabled={ingesting}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://en.wikipedia.org/wiki/..."
            />
            <button
              type="submit"
              aria-label={ingesting ? "Reading article..." : "Ingest article"}
              disabled={ingesting || !url.trim()}
            >
              <span>
                {ingesting ? "Reading article..." : "Analyze article"}
              </span>
              {!ingesting && <span aria-hidden="true">→</span>}
            </button>
          </div>
          <p className="hint">
            The first run downloads local models and can take several minutes on
            CPU-only hardware.
          </p>
        </form>
      </section>

      {error && <ErrorNotice message={error} />}

      {article && (
        <>
          <section className="panel summary" aria-labelledby="summary-heading">
            <div className="section-heading">
              <div className="title-group">
                <span className="step">02</span>
                <div>
                  <p className="kicker">Article summary</p>
                  <h2 id="summary-heading">{article.title}</h2>
                </div>
              </div>
              <a href={article.url} target="_blank" rel="noreferrer">
                View on Wikipedia <span aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="summary-copy">
              <p>{article.summary}</p>
            </div>
            <div className="metadata">
              <span>{article.chunkCount} indexed chunks</span>
              <span>Local Ollama model</span>
              <span>Article-scoped search</span>
            </div>
          </section>

          <section className="panel chat" aria-labelledby="chat-heading">
            <div className="panel-intro compact">
              <span className="step">03</span>
              <div>
                <p className="kicker">Grounded conversation</p>
                <h2 id="chat-heading">Ask the article</h2>
              </div>
            </div>

            <div className="messages" aria-live="polite">
              {messages.length === 0 && (
                <div className="empty-chat">
                  <span aria-hidden="true">✦</span>
                  <div>
                    <strong>Your article is ready</strong>
                    <p>
                      Ask a factual question. Every answer is constrained to the
                      indexed article passages.
                    </p>
                  </div>
                </div>
              )}
              {messages.map((message, index) => (
                <article
                  className={`message ${message.role}`}
                  key={`${message.role}-${index}`}
                >
                  <span className="message-author">
                    {message.role === "user" ? "You" : "Article assistant"}
                  </span>
                  <p>{message.content}</p>
                  {!!message.citations?.length && (
                    <ol className="citations">
                      {message.citations.map((citation, citationIndex) => (
                        <li key={`${citation.url}-${citation.section}`}>
                          <a
                            href={citation.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            [{citationIndex + 1}] {citation.section}
                          </a>
                          <p>{citation.excerpt}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </article>
              ))}
              {answering && (
                <div className="thinking" role="status">
                  <span />
                  <span />
                  <span />
                  <p>
                    Retrieving relevant passages and generating an answer...
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={ask} className="question-form">
              <label htmlFor="question">Question about {article.title}</label>
              <textarea
                id="question"
                required
                rows={3}
                disabled={answering}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="What is the main idea?"
              />
              <button type="submit" disabled={answering || !question.trim()}>
                <span>{answering ? "Answering..." : "Ask question"}</span>
                {!answering && <span aria-hidden="true">↑</span>}
              </button>
            </form>
          </section>
        </>
      )}

      <footer>
        <span>Ollama</span>
        <span>Qdrant</span>
      </footer>
    </main>
  );
}
