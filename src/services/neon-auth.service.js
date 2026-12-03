import { env } from '../config/env.js';

export async function requestNeonAuth(path, req, { method = req.method, body = req.body } = {}) {
  if (!env.neonAuthBaseUrl) {
    const error = new Error('NEON_AUTH_BASE_URL is required');
    error.statusCode = 500;
    throw error;
  }

  const headers = { Accept: 'application/json' };
  const cookie = req.headers.cookie;
  const origin = req.headers.origin;
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;

  const options = { method, headers };
  if (body && method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const baseUrl = env.neonAuthBaseUrl.replace(/\/+$/, '');
  return fetch(`${baseUrl}/${path}`, options);
}

export function forwardAuthCookies(upstream, res) {
  const cookies = upstream.headers.getSetCookie?.()
    ?? (upstream.headers.get('set-cookie') ? [upstream.headers.get('set-cookie')] : []);
  for (const cookie of cookies) {
    const appCookie = cookie
      .replace(/;\s*Domain=[^;]+/ig, '')
      .replace(/;\s*Path=[^;]+/ig, '; Path=/');
    res.append('Set-Cookie', appCookie);
  }
}

export async function readAuthResponse(upstream) {
  const text = await upstream.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Neon Auth returned an invalid response');
  }
}

export function authUser(payload) {
  const user = payload?.user ?? payload?.data?.user;
  return user && typeof user.id === 'string' && typeof user.email === 'string'
    ? user
    : null;
}

export function publicUser(user) {
  return { id: user.id, email: user.email, fullName: user.name ?? user.fullName ?? '' };
}
