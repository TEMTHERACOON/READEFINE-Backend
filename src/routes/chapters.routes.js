import { Router } from 'express';
import { db } from '../config/neon.js';

const router = Router();

router.get('/', async (req, res) => {   
  try {
    const result = await db.query(
      'select id, slug, title, summary, order_index from public.chapters where is_published = true order by order_index'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Could not load chapters:', error);
    res.status(500).json({ error: 'Could not load chapters.' });
  }
}); 
router.get('/:slug', async (req, res) => {
  try {
    const chapterResult = await db.query(
      'select * from public.chapters where slug = $1 and is_published = true',
      [req.params.slug]
    );
    const chapter = chapterResult.rows[0];
    if (!chapter) return res.status(404).json({ error: 'Chapter not found' });

    const sectionsResult = await db.query(
      'select * from public.chapter_sections where chapter_id = $1 order by order_index',
      [chapter.id]
    );
    res.json({ ...chapter, sections: sectionsResult.rows });
  } catch (error) {
    console.error('Could not load chapter:', error);
    res.status(500).json({ error: 'Could not load chapter.' });
  }
});

export default router;  