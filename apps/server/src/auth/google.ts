import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Proof } from './sign-in.ts';

interface Endpoints {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

/** What has to come back unchanged after the visit to Google. Kept in a short-lived HttpOnly cookie. */
export interface Attempt {
  state: string;
  nonce: string;
  verifier: string;
}

const random = () => randomBytes(32).toString('base64url');

/** OpenID Connect with an authorization code, PKCE, state and nonce. */
export class GoogleSignIn {
  private found: Promise<{ endpoints: Endpoints; keys: ReturnType<typeof createRemoteJWKSet> }> | null = null;
  private readonly client: { id: string; secret: string; issuer: string };
  private readonly callback: string;

  constructor(client: { id: string; secret: string; issuer: string }, callback: string) {
    this.client = client;
    this.callback = callback;
  }

  private discover() {
    this.found ??= (async () => {
      const response = await fetch(`${this.client.issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8_000) });
      if (!response.ok) throw new Error(`OpenID discovery answered ${response.status}`);
      const endpoints = (await response.json()) as Endpoints;
      return { endpoints, keys: createRemoteJWKSet(new URL(endpoints.jwks_uri)) };
    })().catch((error: unknown) => {
      this.found = null;
      throw error;
    });
    return this.found;
  }

  async begin(): Promise<{ url: string; attempt: Attempt }> {
    const { endpoints } = await this.discover();
    const attempt = { state: random(), nonce: random(), verifier: random() };
    const url = new URL(endpoints.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: this.client.id,
      redirect_uri: this.callback,
      response_type: 'code',
      scope: 'openid email profile',
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return { url: url.href, attempt };
  }

  async finish(code: string, attempt: Attempt): Promise<Proof> {
    const { endpoints, keys } = await this.discover();
    const response = await fetch(endpoints.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: this.client.id,
        client_secret: this.client.secret,
        redirect_uri: this.callback,
        code_verifier: attempt.verifier,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`the token endpoint answered ${response.status}`);
    const { id_token } = (await response.json()) as { id_token?: string };
    if (!id_token) throw new Error('no id token');
    // Google signs as https://accounts.google.com, and in old documents also without the scheme.
    const issuer = [endpoints.issuer, endpoints.issuer.replace(/^https:\/\//, '')];
    const { payload } = await jwtVerify(id_token, keys, { issuer, audience: this.client.id, clockTolerance: 30 });
    if (payload.nonce !== attempt.nonce) throw new Error('the nonce does not match');
    if (!payload.sub) throw new Error('no subject');
    const email = payload.email_verified === true && typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
    const name = typeof payload.given_name === 'string' ? payload.given_name : undefined;
    return { provider: 'google', subject: payload.sub, email, ...(name && { name }) };
  }
}
