import staticPlugin from "@fastify/static";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ApiError } from "../shared/contracts.js";
import { AppError, asAppError } from "./domain/errors.js";
import type { ChatUseCase, IngestUseCase } from "./domain/ports.js";

export interface AppDependencies {
  ingestion: IngestUseCase;
  chat: ChatUseCase;
}

export interface BuildAppOptions {
  logger?: boolean | FastifyBaseLogger;
  staticDir?: string | false;
}

const ingestSchema = z.object({
  url: z.string().trim().min(1).max(2048)
});

const chatSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000)
      })
    )
    .max(12)
    .optional()
});

const paramsSchema = z.object({
  articleId: z.uuid()
});

export async function buildApp(
  dependencies: AppDependencies,
  options: BuildAppOptions = {}
) {
  const app = Fastify({ logger: options.logger ?? false });

  app.get("/api/health", async () => ({ status: "ok" }));

  app.post("/api/articles/ingest", async (request, reply) => {
    const body = ingestSchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        "INVALID_REQUEST",
        "Provide a valid Wikipedia URL.",
        400
      );
    }
    const result = await dependencies.ingestion.execute(body.data.url);
    return reply.code(201).send(result);
  });

  app.post("/api/articles/:articleId/chat", async (request) => {
    const params = paramsSchema.safeParse(request.params);
    const body = chatSchema.safeParse(request.body);
    if (!params.success || !body.success) {
      throw new AppError(
        "INVALID_REQUEST",
        "Provide a valid article ID, question, and chat history.",
        400
      );
    }
    return dependencies.chat.execute(
      params.data.articleId,
      body.data.question,
      body.data.history
    );
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "API route not found." }
      } satisfies ApiError);
    }
    return reply.code(404).send("Not found");
  });

  app.setErrorHandler((error, request, reply) => {
    const appError = asAppError(error);
    if (appError.statusCode >= 500) {
      request.log.error(
        { err: error, code: appError.code },
        "request processing failed"
      );
    }
    return reply.code(appError.statusCode).send({
      error: { code: appError.code, message: appError.message }
    } satisfies ApiError);
  });

  const staticDir =
    options.staticDir === undefined
      ? path.resolve(process.cwd(), "dist/public")
      : options.staticDir;
  if (staticDir && existsSync(staticDir)) {
    await app.register(staticPlugin, {
      root: staticDir,
      wildcard: false
    });
    app.get("/*", (_request, reply) => reply.sendFile("index.html"));
  }

  return app;
}
