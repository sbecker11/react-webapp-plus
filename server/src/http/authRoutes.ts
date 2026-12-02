import { Router } from 'express';
import type { Config } from '../config.js';
import type { AuthService } from '../services/auth.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session.js';
import {
  googleSchema,
  loginSchema,
  parse,
  registerSchema,
  resetConfirmSchema,
  resetRequestSchema,
} from './validation.js';

export function authRoutes(auth: AuthService, config: Pick<Config, 'cookieSecure'>): Router {
  const router = Router();
  const secure = config.cookieSecure;

  router.post('/register', async (req, res) => {
    const { user, session } = await auth.register(parse(registerSchema, req.body));
    setSessionCookie(res, session, secure);
    res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const { user, session } = await auth.login(parse(loginSchema, req.body));
    setSessionCookie(res, session, secure);
    res.json({ user });
  });

  router.post('/google', async (req, res) => {
    const { user, session, created } = await auth.loginWithGoogle(parse(googleSchema, req.body));
    setSessionCookie(res, session, secure);
    res.status(created ? 201 : 200).json({ user });
  });

  router.post('/logout', async (req, res) => {
    const token = readSessionToken(req);
    if (token) await auth.logout(token);
    clearSessionCookie(res, secure);
    res.status(204).end();
  });

  router.post('/password-reset/request', async (req, res) => {
    await auth.requestPasswordReset(parse(resetRequestSchema, req.body).email);
    res.status(204).end();
  });

  router.post('/password-reset/confirm', async (req, res) => {
    await auth.confirmPasswordReset(parse(resetConfirmSchema, req.body));
    res.status(204).end();
  });

  return router;
}
