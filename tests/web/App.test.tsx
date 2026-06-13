import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../src/web/App";
import { api } from "../../src/web/api";

vi.mock("../../src/web/api", () => ({
  api: {
    ingest: vi.fn(),
    chat: vi.fn()
  }
}));

const ingestResult = {
  articleId: "article-id",
  title: "Retrieval-augmented generation",
  url: "https://en.wikipedia.org/wiki/Retrieval-augmented_generation",
  summary: "RAG combines retrieval and generation.",
  chunkCount: 4
};

describe("App", () => {
  beforeEach(() => vi.clearAllMocks());

  it("ingests an article, displays a summary, and answers with citations", async () => {
    vi.mocked(api.ingest).mockResolvedValue(ingestResult);
    vi.mocked(api.chat).mockResolvedValue({
      answer: "It combines retrieval and generation.",
      citations: [
        {
          section: "Overview",
          url: ingestResult.url,
          excerpt: "RAG combines retrieval with generation."
        }
      ]
    });
    const user = userEvent.setup();
    render(<App />);

    await user.type(
      screen.getByLabelText("English Wikipedia article URL"),
      ingestResult.url
    );
    await user.click(screen.getByRole("button", { name: "Ingest article" }));
    expect(
      await screen.findByRole("heading", {
        name: "Retrieval-augmented generation"
      })
    ).toBeInTheDocument();
    expect(screen.getByText(ingestResult.summary)).toBeInTheDocument();
    expect(screen.getByText("4 indexed chunks")).toBeInTheDocument();

    await user.type(
      screen.getByLabelText("Question about Retrieval-augmented generation"),
      "What does it combine?"
    );
    await user.click(screen.getByRole("button", { name: "Ask question" }));
    expect(
      await screen.findByText("It combines retrieval and generation.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "[1] Overview" })).toHaveAttribute(
      "href",
      ingestResult.url
    );
    expect(api.chat).toHaveBeenCalledWith("article-id", {
      question: "What does it combine?",
      history: []
    });
  });

  it("shows ingestion and chat errors and keeps user messages", async () => {
    vi.mocked(api.ingest)
      .mockRejectedValueOnce(new Error("Only Wikipedia is supported."))
      .mockResolvedValueOnce(ingestResult);
    vi.mocked(api.chat).mockRejectedValue(new Error("Model unavailable."));
    const user = userEvent.setup();
    render(<App />);
    const url = screen.getByLabelText("English Wikipedia article URL");
    await user.type(url, "https://example.com/article");
    await user.click(screen.getByRole("button", { name: "Ingest article" }));
    expect(
      await screen.findByText("Only Wikipedia is supported.")
    ).toBeInTheDocument();

    await user.clear(url);
    await user.type(url, ingestResult.url);
    await user.click(screen.getByRole("button", { name: "Ingest article" }));
    const question = await screen.findByLabelText(
      "Question about Retrieval-augmented generation"
    );
    await user.type(question, "Question");
    await user.click(screen.getByRole("button", { name: "Ask question" }));
    expect(await screen.findByText("Model unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Question")).toBeInTheDocument();
  });

  it("shows request progress and resets chat for a newly ingested article", async () => {
    let resolveChat!: (value: { answer: string; citations: [] }) => void;
    vi.mocked(api.ingest).mockResolvedValue(ingestResult);
    vi.mocked(api.chat).mockReturnValue(
      new Promise((resolve) => {
        resolveChat = resolve;
      })
    );
    const user = userEvent.setup();
    render(<App />);
    await user.type(
      screen.getByLabelText("English Wikipedia article URL"),
      ingestResult.url
    );
    await user.click(screen.getByRole("button", { name: "Ingest article" }));
    await user.type(
      await screen.findByLabelText(
        "Question about Retrieval-augmented generation"
      ),
      "Question"
    );
    await user.click(screen.getByRole("button", { name: "Ask question" }));
    expect(
      screen.getByText(
        "Retrieving relevant passages and generating an answer..."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Answering..." })).toBeDisabled();
    resolveChat({ answer: "Done", citations: [] });
    await waitFor(() => expect(screen.getByText("Done")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Ingest article" }));
    await waitFor(() =>
      expect(screen.queryByText("Done")).not.toBeInTheDocument()
    );
  });
});
