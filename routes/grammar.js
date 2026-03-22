const express = require('express');
const router = express.Router();
const { getDb, recordActivity } = require('../db/init');
const claude = require('../ai/claude');

// GET /api/grammar/lessons — list all with progress
router.get('/lessons', (req, res) => {
  const db = getDb();
  const lessons = db.prepare(`
    SELECT l.*, p.completed, p.score, p.attempts, p.last_attempt
    FROM grammar_lessons l
    LEFT JOIN grammar_progress p ON p.lesson_id = l.id
    ORDER BY l.order_index
  `).all();
  res.json({ lessons });
});

// GET /api/grammar/lesson/:id — full content
router.get('/lesson/:id', (req, res) => {
  const db = getDb();
  const lesson = db.prepare(`
    SELECT l.*, p.completed, p.score, p.attempts, p.last_attempt
    FROM grammar_lessons l
    LEFT JOIN grammar_progress p ON p.lesson_id = l.id
    WHERE l.id = $id
  `).get({ $id: req.params.id });

  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
  lesson.content = JSON.parse(lesson.content);
  res.json({ lesson });
});

// POST /api/grammar/exercise — generate a set of questions
router.post('/exercise', async (req, res) => {
  const { lesson_id, count = 5 } = req.body;
  const db = getDb();

  const lesson = db.prepare('SELECT * FROM grammar_lessons WHERE id = $id').get({ $id: lesson_id });
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });

  const progress = db.prepare('SELECT * FROM grammar_progress WHERE lesson_id = $id').get({ $id: lesson_id });
  const previousScore = progress?.attempts > 0 ? progress.score : null;

  try {
    const exercise = await claude.generateExercise(
      lesson.topic, lesson.title, lesson.difficulty, previousScore, count
    );
    res.json({ exercise, lesson_id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate exercise' });
  }
});

// POST /api/grammar/check — check a single answer
router.post('/check', async (req, res) => {
  const { question, userAnswer, lesson_id } = req.body;
  const db = getDb();

  const lesson = db.prepare('SELECT * FROM grammar_lessons WHERE id = $id').get({ $id: lesson_id });
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });

  try {
    const result = await claude.checkExerciseAnswer(
      question, userAnswer, `${lesson.title} (${lesson.topic})`
    );
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to check answer' });
  }
});

// POST /api/grammar/complete — save session score
router.post('/complete', (req, res) => {
  const { lesson_id, score } = req.body;
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];

  // Update running average score
  const current = db.prepare('SELECT * FROM grammar_progress WHERE lesson_id = $id').get({ $id: lesson_id });
  const newAttempts = (current?.attempts || 0) + 1;
  const avgScore = current?.attempts > 0
    ? ((current.score * current.attempts) + score) / newAttempts
    : score;

  db.prepare(`
    UPDATE grammar_progress
    SET completed = CASE WHEN $score >= 0.6 THEN 1 ELSE completed END,
        score = $avg_score,
        attempts = $attempts,
        last_attempt = $today
    WHERE lesson_id = $lesson_id
  `).run({ $score: score, $avg_score: avgScore, $attempts: newAttempts, $today: today, $lesson_id: lesson_id });

  recordActivity();
  res.json({ success: true, score, avg_score: avgScore });
});

// POST /api/grammar/ask — tutor chat
router.post('/ask', async (req, res) => {
  const { question, lesson_id, history } = req.body;
  const db = getDb();

  const lesson = lesson_id
    ? db.prepare('SELECT * FROM grammar_lessons WHERE id = $id').get({ $id: lesson_id })
    : null;
  const context = lesson ? `${lesson.title} (${lesson.topic})` : 'Serbian grammar';

  try {
    const answer = await claude.askTutor(question, context, history || []);
    res.json({ answer });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to get tutor response' });
  }
});

module.exports = router;
