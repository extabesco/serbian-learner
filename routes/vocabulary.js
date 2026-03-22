const express = require('express');
const router = express.Router();
const { getDb, recordActivity } = require('../db/init');
const claude = require('../ai/claude');

const NEW_CARDS_PER_DAY = 10;

// SM-2 spaced repetition
function sm2(card, rating) {
  const q = rating === 0 ? 1 : rating === 1 ? 2 : rating === 3 ? 4 : 5;
  let { interval, ease_factor, repetitions } = card;

  if (q < 3) {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * ease_factor);
    repetitions++;
  }

  ease_factor = ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  ease_factor = Math.max(1.3, ease_factor);

  const nextReview = new Date();
  nextReview.setDate(nextReview.getDate() + interval);
  const next_review = nextReview.toISOString().split('T')[0];

  return { interval, ease_factor, repetitions, next_review };
}

// GET /api/vocabulary/stats — overview counts
router.get('/stats', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];

  const stats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN repetitions > 0 THEN 1 ELSE 0 END) as learned,
      SUM(CASE WHEN repetitions = 0 THEN 1 ELSE 0 END) as unseen,
      SUM(CASE WHEN repetitions > 0 AND next_review <= $today THEN 1 ELSE 0 END) as reviews_due,
      SUM(CASE WHEN repetitions = 0 AND last_review = $today THEN 1 ELSE 0 END) as new_learned_today
    FROM vocabulary
  `).get({ $today: today });

  stats.new_available = Math.max(0, NEW_CARDS_PER_DAY - (stats.new_learned_today || 0));
  res.json(stats);
});

// GET /api/vocabulary/due — SRS review cards (already seen, due today)
router.get('/due', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const limit = parseInt(req.query.limit) || 50;

  const cards = db.prepare(`
    SELECT * FROM vocabulary
    WHERE repetitions > 0 AND next_review <= $today
    ORDER BY next_review ASC, ease_factor ASC
    LIMIT $limit
  `).all({ $today: today, $limit: limit });

  res.json({ cards, total: cards.length });
});

// GET /api/vocabulary/new — unseen cards to introduce today
router.get('/new', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const requestedLimit = parseInt(req.query.limit) || NEW_CARDS_PER_DAY;

  // How many new cards already introduced today?
  const introduced = db.prepare(`
    SELECT COUNT(*) as c FROM vocabulary
    WHERE repetitions = 0 AND last_review = $today
  `).get({ $today: today }).c;

  const remaining = Math.max(0, requestedLimit - introduced);
  if (remaining === 0) {
    return res.json({ cards: [], total: 0, daily_limit_reached: true });
  }

  const cards = db.prepare(`
    SELECT * FROM vocabulary
    WHERE repetitions = 0 AND (last_review IS NULL OR last_review < $today)
    ORDER BY id ASC
    LIMIT $limit
  `).all({ $today: today, $limit: remaining });

  res.json({ cards, total: cards.length, daily_limit_reached: false });
});

// GET /api/vocabulary/decks
router.get('/decks', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];

  const decks = db.prepare(`
    SELECT
      deck,
      COUNT(*) as total,
      SUM(CASE WHEN repetitions > 0 AND next_review <= $today THEN 1 ELSE 0 END) as reviews_due,
      SUM(CASE WHEN repetitions > 0 THEN 1 ELSE 0 END) as learned,
      SUM(CASE WHEN repetitions = 0 THEN 1 ELSE 0 END) as unseen
    FROM vocabulary
    GROUP BY deck
    ORDER BY deck
  `).all({ $today: today });

  res.json({ decks });
});

// GET /api/vocabulary/deck/:deck
router.get('/deck/:deck', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const cards = db.prepare(`
    SELECT *, CASE WHEN next_review <= $today AND repetitions > 0 THEN 1 ELSE 0 END as is_due
    FROM vocabulary WHERE deck = $deck ORDER BY id
  `).all({ $deck: req.params.deck, $today: today });
  res.json({ cards });
});

// GET /api/vocabulary/search
router.get('/search', (req, res) => {
  const db = getDb();
  const q = '%' + (req.query.q || '') + '%';
  const cards = db.prepare(`
    SELECT * FROM vocabulary
    WHERE serbian LIKE $q OR english LIKE $q
    ORDER BY deck, serbian
    LIMIT 50
  `).all({ $q: q });
  res.json({ cards });
});

// GET /api/vocabulary/all — full word list for browse mode
router.get('/all', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const deck = req.query.deck;

  let sql = `
    SELECT *,
      CASE WHEN repetitions > 0 AND next_review <= $today THEN 'due'
           WHEN repetitions > 0 THEN 'learned'
           ELSE 'new' END as status
    FROM vocabulary
  `;
  const params = { $today: today };
  if (deck) { sql += ' WHERE deck = $deck'; params.$deck = deck; }
  sql += ' ORDER BY deck, serbian';

  const cards = db.prepare(sql).all(params);
  res.json({ cards });
});

// POST /api/vocabulary/review
router.post('/review', (req, res) => {
  const db = getDb();
  const { id, rating } = req.body;

  if (![0, 1, 3, 4].includes(rating)) {
    return res.status(400).json({ error: 'Rating must be 0, 1, 3, or 4' });
  }

  const card = db.prepare('SELECT * FROM vocabulary WHERE id = $id').get({ $id: id });
  if (!card) return res.status(404).json({ error: 'Card not found' });

  const updated = sm2(card, rating);
  const today = new Date().toISOString().split('T')[0];

  db.prepare(`
    UPDATE vocabulary SET
      interval = $interval,
      ease_factor = $ease_factor,
      repetitions = $repetitions,
      next_review = $next_review,
      last_review = $today,
      total_reps = total_reps + 1,
      mistakes = mistakes + $mistake
    WHERE id = $id
  `).run({
    $interval: updated.interval,
    $ease_factor: updated.ease_factor,
    $repetitions: updated.repetitions,
    $next_review: updated.next_review,
    $today: today,
    $mistake: rating === 0 ? 1 : 0,
    $id: id
  });

  const learnedCount = db.prepare('SELECT COUNT(*) as c FROM vocabulary WHERE repetitions > 0').get().c;
  db.prepare('UPDATE user_stats SET total_words_learned = $c WHERE id = 1').run({ $c: learnedCount });
  recordActivity();

  res.json({ success: true, next_review: updated.next_review, interval: updated.interval });
});

// POST /api/vocabulary/add — add a custom word
router.post('/add', (req, res) => {
  const db = getDb();
  const { serbian, english, phonetic, example_sentence, example_translation, deck } = req.body;

  if (!serbian || !english) return res.status(400).json({ error: 'Serbian and English are required' });

  const result = db.prepare(`
    INSERT INTO vocabulary (serbian, english, phonetic, example_sentence, example_translation, deck)
    VALUES ($serbian, $english, $phonetic, $example_sentence, $example_translation, $deck)
  `).run({
    $serbian: serbian.trim(),
    $english: english.trim(),
    $phonetic: phonetic?.trim() || null,
    $example_sentence: example_sentence?.trim() || null,
    $example_translation: example_translation?.trim() || null,
    $deck: deck?.trim() || 'custom'
  });

  const card = db.prepare('SELECT * FROM vocabulary WHERE id = $id').get({ $id: result.lastInsertRowid });
  res.json({ success: true, card });
});

// POST /api/vocabulary/sentence — generate new AI example sentence
router.post('/sentence', async (req, res) => {
  const { id } = req.body;
  const db = getDb();
  const card = db.prepare('SELECT * FROM vocabulary WHERE id = $id').get({ $id: id });
  if (!card) return res.status(404).json({ error: 'Card not found' });

  try {
    const result = await claude.generateExampleSentence(card.serbian, card.english);
    db.prepare('UPDATE vocabulary SET example_sentence = $s, example_translation = $t WHERE id = $id')
      .run({ $s: result.sentence, $t: result.translation, $id: id });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate sentence' });
  }
});

// DELETE /api/vocabulary/:id — remove a custom word
router.delete('/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM vocabulary WHERE id = $id').run({ $id: req.params.id });
  res.json({ success: true });
});

module.exports = router;
