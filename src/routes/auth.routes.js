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
  const { fullName, email, password } = req.body ?? {};
  const name = String(fullName ?? '').trim();
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!name || !normalizedEmail || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  try {
    const upstream = await requestNeonAuth('sign-up/email', req, {
      method: 'POST',
      body: { name, email: normalizedEmail, password },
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
    const setCookies = upstream.headers.getSetCookie?.()
      ?? [upstream.headers.get('set-cookie')].filter(Boolean);
    const hasSessionCookie = setCookies.some((cookie) => cookie.includes('session_token'));
    res.status(201).json({
      user: publicUser(user),
      requiresEmailConfirmation: user.emailVerified !== true || !hasSessionCookie,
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
  const { email, password } = req.body ?? {};
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const upstream = await requestNeonAuth('sign-in/email', req, {
      method: 'POST',
      body: { email: normalizedEmail, password },
    });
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
    if (user.emailVerified !== true) {
      return res.status(403).json({ error: 'Please verify your email before logging in.' });
    }

    forwardAuthCookies(upstream, res);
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
  if (!req.headers.cookie) return res.status(401).json({ error: 'Not logged in' });

  try {
    const upstream = await requestNeonAuth('get-session', req, {
      method: 'GET',
      body: undefined,
    });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status >= 500 ? 502 : 401)
        .json({ error: 'Could not verify your session.' });
    }

    const user = authUser(payload);
    if (!user) return res.status(401).json({ error: 'Not logged in' });
    if (user.emailVerified !== true) {
      return res.status(403).json({ error: 'Please verify your email before continuing.' });
    }
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Could not read Neon Auth session:', error);
    res.status(error.statusCode ?? 502).json({
      error: error.statusCode === 500
        ? 'Server authentication is not configured.'
        : 'Could not verify your session.',
    });
  }
});

router.post('/logout', async (req, res) => {
  if (!req.headers.cookie) return res.json({ ok: true });

  try {
    const upstream = await requestNeonAuth('sign-out', req, {
      method: 'POST',
      body: undefined,
    });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status >= 500 ? 502 : upstream.status).json({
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