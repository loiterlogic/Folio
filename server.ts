import express from 'express';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AiServiceError,
  requestAgentGrade,
  requestAgentPassage,
  requestWordInsight,
} from './server/aiService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number.parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

function sendError(
  response: express.Response,
  error: unknown,
  fallbackMessage: string,
): void {
  if (error instanceof AiServiceError) {
    response.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  console.error('[ai]', error instanceof Error ? error.message : 'unknown error');
  response.status(500).json({ error: fallbackMessage });
}

app.get('/api/health', (_request, response) => {
  response.json({ ok: true, ai: 'deepseek' });
});

app.post('/api/ai/word-insight', async (request, response) => {
  try {
    const result = await requestWordInsight(request.body);
    response.json(result);
  } catch (error) {
    sendError(response, error, 'AI 精讲生成失败，请稍后重试');
  }
});

app.post('/api/ai/agent-passage', async (request, response) => {
  try {
    const result = await requestAgentPassage(request.body);
    response.json(result.payload);
  } catch (error) {
    sendError(response, error, '教练短文生成失败，请稍后重试');
  }
});

app.post('/api/ai/agent-grade', async (request, response) => {
  try {
    const result = await requestAgentGrade(request.body);
    response.json(result.payload);
  } catch (error) {
    sendError(response, error, '教练批改失败，请稍后重试');
  }
});

async function start(): Promise<void> {
  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_request, response) => {
      response.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Folio running at http://localhost:${port} (${isProduction ? 'production' : 'development'}, DeepSeek only)`,
    );
  });
}

void start().catch((error) => {
  console.error('[server] failed to start:', error);
  process.exitCode = 1;
});
