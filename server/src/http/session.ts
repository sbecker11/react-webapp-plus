import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.js';
import type { User } from '../repos/users.js';
import type { AuthService, Session } from '../services/auth.js';

// Browsers share cookies between every port on localhost, so the name must be this app's
// own: with a generic name, logging in to react-webapp-basic would replace this cookie.
export const SESSION_COOKIE = 'plus_sid';

// httpOnly: page scripts cannot read the token.
// sameSite=lax: the browser does not send it on cross-site POSTs, which is the CSRF defence.
function cookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
}

export function setSessionCookie(res: Response, session: Session, secure: boolean): void {
  res.cookie(SESSION_COOKIE, session.token, { ...cookieOptions(secure), expires: session.expiresAt });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(secure));
}

export function readSessionToken(req: Request): string | null {
  const value: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Rejects the request with 401 unless it carries a live session; exposes the user to handlers. */
export function requireUser(auth: AuthService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = readSessionToken(req);
    const user = token ? await auth.userForSession(token) : null;
    if (!user) throw new AppError(401, 'unauthenticated');
    res.locals.user = user;
    next();
  };
}

export function currentUser(res: Response): User {
  return res.locals.user as User;
}
