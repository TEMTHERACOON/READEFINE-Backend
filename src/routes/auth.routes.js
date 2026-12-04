import { Router } from 'express';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

const router = Router();
const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey);

router.post('/signup', async (req, res) => {
  const { fullName, email, password } = req.body ?? {};
  const name = String(fullName ?? '').trim();
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!name || !normalizedEmail || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: { data: { full_name: name } },
    });
    if (error) return res.status(400).json({ error: error.message });
    res.status(201).json({
      user: data.user,
      accessToken: data.session?.access_token ?? null,
      refreshToken: data.session?.refresh_token ?? null,
      requiresEmailConfirmation: !data.session,
    });
  } catch (error) {
    console.error('Signup failed:', error);
    res.status(502).json({ error: 'Could not reach Supabase Auth.' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error) return res.status(401).json({ error: error.message });
    res.json({
      user: data.user,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(502).json({ error: 'Could not reach Supabase Auth.' });
  }
});

router.get('/session', async (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Session is invalid or expired.' });
  res.json({ user: data.user });
});

router.post('/refresh', async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  if (!refreshToken) return res.status(401).json({ error: 'No refresh session is available.' });

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !data.user) {
    return res.status(401).json({ error: 'Session is invalid or expired. Please log in again.' });
  }

  res.json({
    user: data.user,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  });
});

router.post('/logout', async (_req, res) => {
  res.json({ ok: true });
});

export default router;
