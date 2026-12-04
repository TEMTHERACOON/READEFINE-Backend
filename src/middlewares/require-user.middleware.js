import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

const authClient = createClient(env.supabaseUrl, env.supabaseAnonKey);

export async function requireUser(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Session is invalid or expired. Please log in again.' });
  }

  req.user = data.user;
  next();
}
