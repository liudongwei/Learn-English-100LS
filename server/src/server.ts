import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3001);
const MEDIA_DIR = process.env.MEDIA_DIR ?? path.resolve(process.cwd(), 'media');
const DATA_DIR = path.resolve(process.cwd(), 'data');

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });

// Serves local MP4/MP3 media with full HTTP Range (206 Partial Content) support
await app.register(fastifyStatic, {
  root: MEDIA_DIR,
  prefix: '/media/',
  acceptRanges: true,
});

app.get('/health', async () => ({ ok: true, mediaDir: MEDIA_DIR }));

app.get('/api/movies/notting-hill', async (_req, reply) => {
  const filePath = path.join(DATA_DIR, 'notting-hill.100ls.json');
  if (!fs.existsSync(filePath)) {
    return reply.code(404).send({
      error: 'notting-hill.100ls.json not generated yet. Run: npm run split',
    });
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
});

await app.listen({ port: PORT, host: '0.0.0.0' });
