import { OAuth2Client } from 'google-auth-library';
import { AppError } from './errors.js';

export interface GoogleProfile {
  /** Google's stable id for the account. Use this, not the email, as the identity key. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

/** Turns the ID token from the browser's Google button into a verified profile, or throws. */
export type GoogleVerifier = (credential: string) => Promise<GoogleProfile>;

export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client(clientId);
  return async (credential) => {
    let payload;
    try {
      // Checks Google's signature, the expiry, and that the token was issued for *our* client id.
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw new AppError(401, 'google_token_invalid');
    }
    if (!payload?.sub || !payload.email) throw new AppError(401, 'google_token_invalid');
    return {
      sub: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified === true,
      name: payload.name,
    };
  };
}
