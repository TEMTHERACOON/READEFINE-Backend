import { Router } from 'express';
import { db } from '../config/neon.js';
import { requireUser } from '../middlewares/require-user.middleware.js';

const router = Router();

// Save or update progress for one lesson
router.post('/', requireUser, async (req, res) => {
  const { lessonId, completed, score } = req.body;
  const lessonNumber = Number(lessonId);
  if (!Number.isInteger(lessonNumber) || lessonNumber < 1 || lessonNumber > 40) {
    return res.status(400).json({ error: 'lessonId must be between 1 and 40' });
  }
  if (typeof completed !== 'boolean') {
    return res.status(400).json({ error: 'completed must be a boolean' });
  }
  if (score !== undefined && score !== null &&
      (typeof score !== 'number' || !Number.isFinite(score) || score < 0)) {
    return res.status(400).json({ error: 'score must be a non-negative number' });
  }

  try {
    await db.query(
      `insert into public.progress (user_id, lesson_id, completed, score, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (user_id, lesson_id) do update
       set completed = excluded.completed,
           score = case
             when $4::numeric is null then public.progress.score
             else excluded.score
           end,
           updated_at = now()`,
      [req.user.id, String(lessonNumber), completed, score ?? null]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('Could not save progress:', error);
    res.status(500).json({ error: 'Could not save progress.' });
  }
});

// Get all progress for the logged-in user
router.get('/', requireUser, async (req, res) => {
  try {
    const result = await db.query(
      'select lesson_id, completed, score from public.progress where user_id = $1',
      [req.user.id]
    );
    res.json({ progress: result.rows });
  } catch (error) {
    console.error('Could not load progress:', error);
    res.status(500).json({ error: 'Could not load progress.' });
  }
});

export default router;