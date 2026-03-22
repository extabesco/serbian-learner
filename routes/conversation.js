const express = require('express');
const router = express.Router();
const { getDb, recordActivity } = require('../db/init');
const claude = require('../ai/claude');

const SCENARIOS = [
  { id: 'coffee', label: 'Ordering coffee at a café', icon: '☕' },
  { id: 'directions', label: 'Asking for directions', icon: '🗺️' },
  { id: 'meeting', label: 'Meeting someone new', icon: '🤝' },
  { id: 'shopping', label: 'Shopping at a market', icon: '🛒' },
  { id: 'restaurant', label: 'At a restaurant', icon: '🍽️' },
  { id: 'hotel', label: 'Checking into a hotel', icon: '🏨' },
  { id: 'transport', label: 'Buying a bus or train ticket', icon: '🚌' },
  { id: 'doctor', label: 'Visiting a doctor', icon: '🏥' },
  { id: 'friends', label: 'Chatting with friends', icon: '💬' },
  { id: 'numbers', label: 'Talking about prices and numbers', icon: '🔢' }
];

router.get('/scenarios', (req, res) => {
  res.json({ scenarios: SCENARIOS });
});

router.get('/sessions', (req, res) => {
  const db = getDb();
  const sessions = db.prepare(`
    SELECT id, scenario, difficulty, summary, created_at
    FROM conversation_sessions
    ORDER BY created_at DESC
    LIMIT 10
  `).all();
  res.json({ sessions });
});

router.get('/sessions/this-week', (req, res) => {
  const db = getDb();
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoStr = weekAgo.toISOString().split('T')[0];

  const count = db.prepare(`
    SELECT COUNT(*) as c FROM conversation_sessions
    WHERE date(created_at) >= $d
  `).get({ $d: weekAgoStr });
  res.json({ count: count.c });
});

router.post('/start', async (req, res) => {
  const { scenario_id, difficulty } = req.body;
  const db = getDb();

  const scenario = SCENARIOS.find(s => s.id === scenario_id);
  if (!scenario) return res.status(400).json({ error: 'Unknown scenario' });

  const result = db.prepare(`
    INSERT INTO conversation_sessions (scenario, difficulty, messages)
    VALUES ($scenario, $difficulty, '[]')
  `).run({ $scenario: scenario.label, $difficulty: difficulty || 'beginner' });

  const sessionId = result.lastInsertRowid;

  try {
    const opening = await claude.conversationTurn(
      scenario.label,
      difficulty || 'beginner',
      [],
      'START_CONVERSATION'
    );

    const assistantMessage = {
      role: 'assistant',
      content: opening.in_character,
      translation: opening.translation,
      correction: null,
      raw: JSON.stringify(opening)
    };

    db.prepare('UPDATE conversation_sessions SET messages = $m WHERE id = $id')
      .run({ $m: JSON.stringify([assistantMessage]), $id: sessionId });

    res.json({ session_id: sessionId, message: assistantMessage, scenario: scenario.label });
  } catch (err) {
    console.error(err);
    db.prepare('DELETE FROM conversation_sessions WHERE id = $id').run({ $id: sessionId });
    res.status(500).json({ error: 'Failed to start conversation' });
  }
});

router.post('/turn', async (req, res) => {
  const { session_id, message } = req.body;
  const db = getDb();

  const session = db.prepare('SELECT * FROM conversation_sessions WHERE id = $id').get({ $id: session_id });
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.summary) return res.status(400).json({ error: 'Session already ended' });

  const messages = JSON.parse(session.messages);
  const userMessage = { role: 'user', content: message };
  messages.push(userMessage);

  try {
    const response = await claude.conversationTurn(
      session.scenario,
      session.difficulty,
      messages.slice(0, -1),
      message
    );

    const assistantMessage = {
      role: 'assistant',
      content: response.in_character,
      translation: response.translation,
      correction: response.correction,
      raw: JSON.stringify(response)
    };

    messages.push(assistantMessage);
    db.prepare('UPDATE conversation_sessions SET messages = $m WHERE id = $id')
      .run({ $m: JSON.stringify(messages), $id: session_id });

    res.json({ message: assistantMessage });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to get response' });
  }
});

router.post('/end', async (req, res) => {
  const { session_id } = req.body;
  const db = getDb();

  const session = db.prepare('SELECT * FROM conversation_sessions WHERE id = $id').get({ $id: session_id });
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const messages = JSON.parse(session.messages);

  try {
    const summary = await claude.generateConversationSummary(session.scenario, messages);
    db.prepare('UPDATE conversation_sessions SET summary = $s WHERE id = $id')
      .run({ $s: summary, $id: session_id });

    const today = new Date().toISOString().split('T')[0];
    db.prepare('UPDATE user_stats SET total_sessions = total_sessions + 1 WHERE id = 1').run();
    recordActivity();

    res.json({ summary });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate summary' });
  }
});

module.exports = router;
