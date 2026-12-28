import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

function parseOrigins(value?: string): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .map(normalizeOrigin);
}

/**
 * Render duerme el servicio gratuito a los 15 minutos sin visitas y despertarlo
 * tarda cerca de un minuto. Mientras está despierto se visita a sí mismo cada 10
 * minutos, menos de 4 a 8 de la mañana (hora argentina), para no pasar las 750
 * horas gratis del mes. A las 8 lo despierta el cron de Vercel (vercel.json).
 */
function keepAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  if (!url) return;
  setInterval(() => {
    const hour = (new Date().getUTCHours() + 21) % 24;
    if (hour >= 4 && hour < 8) return;
    fetch(`${url}/auth/warmup`, { signal: AbortSignal.timeout(30_000) }).catch(
      () => undefined,
    );
  }, 10 * 60_000);
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // La planilla completa pasa los 100 kB que se aceptan por defecto.
  app.useBodyParser('json', { limit: '1mb' });

  app.use(helmet());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const allowedOrigins = new Set<string>(
    [
      ...parseOrigins(process.env.CORS_ORIGIN),
      ...parseOrigins(process.env.FRONTEND_URL),
      ...parseOrigins(process.env.NEXT_PUBLIC_FRONTEND_URL),
      // Production frontend (Vercel)
      'https://compania-easy.vercel.app',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].map(normalizeOrigin),
  );

  app.enableCors({
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    optionsSuccessStatus: 204,
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      const normalized = normalizeOrigin(origin);

      const isProd = process.env.NODE_ENV === 'production';
      const isAllowed = allowedOrigins.has(normalized);

      if (isAllowed) return callback(null, true);
      if (!isProd) return callback(null, true);

      return callback(new Error('Not allowed by CORS'));
    },
  });

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, '0.0.0.0');
  keepAwake();
}
bootstrap();
