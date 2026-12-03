import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Config } from './config.js';
import { AppError } from './errors.js';
import type { HealthCheck } from './health.js';
import { authRoutes } from './http/authRoutes.js';
import { meRoutes } from './http/meRoutes.js';
import { SUPPORTED_LOCALES, type AuthService } from './services/auth.js';

export interface AppDeps {
  auth: AuthService;
  health: HealthCheck;
  config: Pick<Config, 'cookieSecure' | 'rateLimitAuth' | 'googleClientId' | 'trustProxy'>;
}

/** Builds the Express app from its dependencies. No I/O happens here, so tests can call it freely. */
export function createApp({ auth, health, config }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy, req.ip must be the real client, or rate limiting sees one address.
  app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  // Says which of the services behind the API are up. The page polls this to explain an
  // outage and turn off the buttons that cannot work. 503 when the database is down, since
  // nothing else here works without it; a mail outage alone still answers 200.
  app.get('/api/health', async (_req, res) => {
    const report = await health();
    res
      .status(report.services.database === 'down' ? 503 : 200)
      .set('Cache-Control', 'no-store')
      .json(report);
  });

  // Public, non-secret settings the browser needs. The Google client id is public by design.
  app.get('/api/config', (_req, res) => {
    res.json({ googleClientId: config.googleClientId ?? null, locales: SUPPORTED_LOCALES });
  });

  if (config.rateLimitAuth) {
    // Slows password guessing and reset-email flooding.
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 100,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, _res, next) => next(new AppError(429, 'rate_limited')),
    });
    app.use('/api/auth', limiter);
    // Saving the profile can check the current password, so it is a guessing target too.
    app.patch('/api/me', limiter);
  }
  app.use('/api/auth', authRoutes(auth, config));
  app.use('/api/me', meRoutes(auth));

  app.use('/api', (_req, _res, next) => next(new AppError(404, 'not_found')));
  app.use(errorHandler);
  return app;
}

/** Every error leaves the API as { error: { code, fields? } }. Express 5 routes async rejections here. */
function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, fields: err.fields } });
    return;
  }
  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json' } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal_error' } });
}
