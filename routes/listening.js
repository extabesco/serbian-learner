const express = require('express');
const router = express.Router();
const { getDb, recordActivity } = require('../db/init');
const claude = require('../ai/claude');

router.post('/generate', async (req, res) => {
  const { difficulty } = req.body;
  try {
    const drill = await claude.generateListeningDrill(difficulty || 'beginner');
    res.json(drill);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate drill' });
  }
});

router.post('/check', async (req, res) => {
  const { sentence, userAnswer } = req.body;
  const db = getDb();

  try {
    const result = await claude.checkDictation(sentence, userAnswer);

    const today = new Date().toISOString().split('T')[0];
    db.prepare(`
      INSERT INTO listening_sessions (sentence, user_answer, correct, accuracy)
      VALUES ($sentence, $answer, $correct, $accuracy)
    `).run({
      $sentence: sentence,
      $answer: userAnswer,
      $correct: result.correct ? 1 : 0,
      $accuracy: result.accuracy
    });

    recordActivity();
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to check answer' });
  }
});

router.get('/history', (req, res) => {
  const db = getDb();
  const sessions = db.prepare(`
    SELECT * FROM listening_sessions
    ORDER BY created_at DESC
    LIMIT 20
  `).all();

  const avgAccuracy = sessions.length > 0
    ? sessions.reduce((sum, s) => sum + s.accuracy, 0) / sessions.length
    : 0;

  res.json({ sessions, avgAccuracy });
});

module.exports = router;
