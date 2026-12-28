import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

/** A stand-in for Google: the same protocol, with accounts we make up. Browsers get a page that asks who they are. */
export async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { nonce: string; challenge: string; claims: Record<string, unknown> }>();
  let issuer = '';

  /** Says yes to a sign-in and returns the address the browser is sent back to. */
  const grant = (asked: URL, claims: Record<string, unknown>, change: { state?: string; nonce?: string } = {}): URL => {
    const code = `code-${codes.size}-${Math.random()}`;
    codes.set(code, { nonce: change.nonce ?? asked.searchParams.get('nonce')!, challenge: asked.searchParams.get('code_challenge')!, claims });
    const back = new URL(asked.searchParams.get('redirect_uri')!);
    back.searchParams.set('code', code);
    back.searchParams.set('state', change.state ?? asked.searchParams.get('state')!);
    return back;
  };

  const server = createServer((req, res) => {
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const url = new URL(req.url!, issuer);
    if (url.pathname === '/.well-known/openid-configuration') return json(200, { issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys` });
    if (url.pathname === '/keys') return json(200, { keys: [jwk] });
    if (url.pathname === '/auth') {
      const page = `<!doctype html><title>Accounts</title><form action="/choose"><input type="hidden" name="asked" value="${encodeURIComponent(url.search)}"><label>Name <input name="name"></label><label>Email <input name="email"></label><button>Continue</button><button name="cancel" value="1">Cancel</button></form>`;
      return res.writeHead(200, { 'content-type': 'text/html' }).end(page);
    }
    if (url.pathname === '/choose') {
      const asked = new URL(decodeURIComponent(url.searchParams.get('asked')!), `${issuer}/auth`);
      const email = url.searchParams.get('email')!;
      let back = grant(asked, { sub: `sub-${email}`, email, email_verified: true, name: url.searchParams.get('name') });
      if (url.searchParams.has('cancel')) {
        back = new URL(asked.searchParams.get('redirect_uri')!);
        back.search = new URLSearchParams({ error: 'access_denied', state: asked.searchParams.get('state')! }).toString();
      }
      return res.writeHead(302, { location: back.href }).end();
    }
    if (url.pathname !== '/token') return json(404, {});
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString()));
    req.on('end', async () => {
      const form = new URLSearchParams(body);
      const code = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      if (!code || form.get('client_secret') !== 'secret' || proof !== code.challenge) return json(400, { error: 'invalid_grant' });
      const token = await new SignJWT({ nonce: code.nonce, ...code.claims }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(issuer).setAudience('client').setIssuedAt().setExpirationTime('5m').sign(privateKey);
      json(200, { id_token: token, token_type: 'Bearer' });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    grant,
    env: { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_ISSUER: issuer },
    close: () => new Promise((r) => server.close(r)),
  };
}
