import {
  authUser,
  forwardAuthCookies,
  readAuthResponse,
  requestNeonAuth,
} from '../services/neon-auth.service.js';

export async function requireUser(req, res, next) {
  if (!req.headers.cookie) {
    return res.status(401).json({ error: 'Not logged in' });
  }

  try {
    const upstream = await requestNeonAuth('get-session', req, { method: 'GET', body: undefined });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (upstream.status === 401 || !upstream.ok) {
      return res.status(upstream.status >= 500 ? 502 : 401)
        .json({ error: 'Session is invalid or expired. Please log in again.' });
    }
    const user = authUser(payload);
    if (!user?.id) {
      return res.status(401).json({ error: 'Session is invalid or expired. Please log in again.' });
    }
    req.user = { id: user.id, email: user.email, fullName: user.name };
    next();
  } catch (error) {
    console.error('Could not verify Neon Auth session:', error);
    return res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not verify your session. Please try again.',
    });
  }
}
