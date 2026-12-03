import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import { currentUser, readSessionToken, requireUser } from './session.js';
import { parse, profileSchema } from './validation.js';

/** The signed-in user's own profile. Every route here requires a session. */
export function meRoutes(auth: AuthService): Router {
  const router = Router();
  router.use(requireUser(auth));

  router.get('/', (_req, res) => {
    res.json({ user: currentUser(res) });
  });

  router.patch('/', async (req, res) => {
    const changes = parse(profileSchema, req.body);
    // requireUser has already accepted this token, so it is present.
    const user = await auth.updateProfile(currentUser(res).id, changes, readSessionToken(req) ?? '');
    res.json({ user });
  });

  return router;
}
