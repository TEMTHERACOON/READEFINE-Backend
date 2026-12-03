import { Router } from 'express';
import {
  authUser,
  forwardAuthCookies,
  publicUser,
  readAuthResponse,
  requestNeonAuth,
} from '../services/neon-auth.service.js';

const router = Router();

router.post('/signup', async (req, res) => {
  const { fullName, email, password } = req.body;
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!String(fullName ?? '').trim() || !normalizedEmail ||
      typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Invalid input' });
  }
  try {
    const upstream = await requestNeonAuth('sign-up/email', req, {
      method: 'POST',
      body: { name: String(fullName).trim(), email: normalizedEmail, password },
    });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: payload?.message ?? payload?.error ?? 'Could not create account.',
      });
    }
    const user = authUser(payload);
    if (!user) {
      console.error('Neon Auth signup response did not contain a user:', payload);
      return res.status(502).json({ error: 'Neon Auth returned an invalid signup response.' });
    }
    const hasSessionCookie = (upstream.headers.getSetCookie?.() ?? [])
      .some((cookie) => cookie.includes('session_token'));
    res.status(201).json({
      user: publicUser(user),
      requiresEmailConfirmation: !hasSessionCookie,
    });
  } catch (error) {
    console.error('Signup failed:', error);
    res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not reach Neon Auth.',
    });
  }
});

router.post('/login', async (req, res) => {
  const normalizedEmail = String(req.body.email ?? '').trim().toLowerCase();
  const { password } = req.body;
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  try {
    const upstream = await requestNeonAuth('sign-in/email', req, {
      method: 'POST',
      body: { email: normalizedEmail, password },
    });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: payload?.message ?? payload?.error ?? 'Could not log in.',
      });
    }
    const user = authUser(payload);
    if (!user) {
      console.error('Neon Auth login response did not contain a user:', payload);
      return res.status(502).json({ error: 'Neon Auth returned an invalid login response.' });
    }
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not reach Neon Auth.',
    });
  }
});

router.get('/session', async (req, res) => {
  try {
    const upstream = await requestNeonAuth('get-session', req);
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'Could not read the Neon Auth session.' });
    }
    const user = authUser(payload);
    res.json({ user: user ? publicUser(user) : null });
  } catch (error) {
    console.error('Could not read auth session:', error);
    res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not reach Neon Auth.',
    });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const upstream = await requestNeonAuth('sign-out', req);
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: payload?.message ?? payload?.error ?? 'Could not log out.',
      });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout failed:', error);
    res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not reach Neon Auth.',
    });
  }
});

export default router;