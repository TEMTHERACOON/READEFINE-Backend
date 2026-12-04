import { supabase } from '../config/supabase.js';
import {
  authUser,
  forwardAuthCookies,
  readAuthResponse,
  requestNeonAuth,
} from '../services/neon-auth.service.js';

export async function requireUser(req, res, next) {
  try {
    if (!req.headers.cookie) {
      return res.status(401).json({ error: 'Not logged in' });
    }

    const upstream = await requestNeonAuth('get-session', req, {
      method: 'GET',
      body: undefined,
    });
    forwardAuthCookies(upstream, res);
    const payload = await readAuthResponse(upstream);
    if (!upstream.ok) {
      return res.status(upstream.status >= 500 ? 502 : 401)
        .json({ error: 'Session is invalid or expired. Please log in again.' });
    }

    const user = authUser(payload);
    if (!user) {
      return res.status(401).json({ error: 'Session is invalid or expired. Please log in again.' });
    }
    if (user.emailVerified !== true) {
      return res.status(403).json({ error: 'Please verify your email before continuing.' });
    }

    const { data: appUserId, error } = await supabase.rpc('resolve_neon_user', {
      p_neon_user_id: user.id,
      p_email: user.email,
    });
    if (error || !appUserId) {
      console.error('Could not map Neon user to progress account:', error?.message);
      return res.status(500).json({ error: 'Could not connect your account to learning progress.' });
    }

    req.user = {
      id: appUserId,
      neonId: user.id,
      email: user.email,
      fullName: user.name ?? '',
    };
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
