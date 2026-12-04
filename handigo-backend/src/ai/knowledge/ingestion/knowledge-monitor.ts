import { createLogger } from "../../../utils/logger";
import { loadKnowledgeConfig } from "../knowledge.config";
import { KnowledgeRepository } from "../knowledge.repository";
import { createEmbeddingProvider } from "../embeddings/embedding-provider";
import { processKnowledgeJob } from "./indexing-worker";

export function startKnowledgeMonitor() {
  if (process.env.AI_KNOWLEDGE_ENABLED !== "true") return async () => {};
  const logger = createLogger("AiKnowledge");
  const controller = new AbortController();
  const repository = new KnowledgeRepository();
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reportedFailure = false;

  function schedule(delay: number) {
    if (controller.signal.aborted) return;
    timer = setTimeout(() => { running = run(); }, delay);
    timer.unref();
  }

  async function run() {
    let delay = 5000;
    try {
      const config = loadKnowledgeConfig();
      const provider = createEmbeddingProvider(config);
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]);
      const status = await processKnowledgeJob(config, provider, repository, undefined, signal);
      if (status === "idle") await repository.expireExhaustedLeases(config.generation);
      if (status === "processed") delay = 250;
      reportedFailure = false;
    } catch {
      if (!reportedFailure && !controller.signal.aborted) {
        logger.warn("Chưa chạy được hàng đợi kho kiến thức AI.");
        reportedFailure = true;
      }
      delay = 30_000;
    } finally {
      schedule(delay);
    }
  }

  schedule(1000);
  return async () => {
    controller.abort();
    if (timer) clearTimeout(timer);
    await running;
  };
}
