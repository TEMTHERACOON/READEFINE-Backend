import { Router } from 'express';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

const router = Router();

const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey);

router.post('/signup', async (req, res) => {
  const { fullName, email, password } = req.body;

  if (!fullName || !email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({
    user: data.user,
    accessToken: data.session?.access_token ?? null,
    requiresEmailConfirmation: !data.session,
  });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) return res.status(401).json({ error: error.message });

  res.json({
    user: data.user,
    accessToken: data.session.access_token,
  });
});

router.get('/session', async (req, res) => {
  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Session is invalid or expired. Please log in again.' });
  }

  res.json({
    user: {
      id: data.user.id,
      email: data.user.email,
      fullName: data.user.user_metadata?.full_name ?? '',
    },
  });
});

router.post('/logout', async (req, res) => {
  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  try {
    const supabaseUrl = env.supabaseUrl.replace(/\/+$/, '');
    const response = await fetch(`${supabaseUrl}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) {
      console.error('Supabase logout failed:', response.status);
      return res.status(502).json({ error: 'Could not log out.' });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Could not reach Supabase logout:', error);
    res.status(502).json({ error: 'Could not log out.' });
  }
});

export default router;