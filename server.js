require('dotenv').config();
const express = require('express');
const path = require('path');
const { initDb, getDb } = require('./db/init');
const claude = require('./ai/claude');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/api/vocabulary', require('./routes/vocabulary'));
app.use('/api/grammar', require('./routes/grammar'));
app.use('/api/conversation', require('./routes/conversation'));
app.use('/api/listening', require('./routes/listening'));

// Dashboard stats
app.get('/api/stats', async (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoStr = weekAgo.toISOString().split('T')[0];

  const vocabStats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN repetitions > 0 THEN 1 ELSE 0 END) as learned,
      SUM(CASE WHEN repetitions > 0 AND next_review <= $today THEN 1 ELSE 0 END) as due_today,
      SUM(CASE WHEN repetitions = 0 THEN 1 ELSE 0 END) as unseen
    FROM vocabulary
  `).get({ $today: today });

  const grammarStats = db.prepare(`
    SELECT COUNT(*) as total, SUM(p.completed) as completed
    FROM grammar_lessons l
    LEFT JOIN grammar_progress p ON p.lesson_id = l.id
  `).get();

  const sessionsThisWeek = db.prepare(`
    SELECT COUNT(*) as c FROM conversation_sessions WHERE date(created_at) >= $d
  `).get({ $d: weekAgoStr });

  const listeningStats = db.prepare(`
    SELECT COUNT(*) as total, AVG(accuracy) as avg_accuracy
    FROM listening_sessions
  `).get();

  const userStats = db.prepare('SELECT * FROM user_stats WHERE id = 1').get();

  // Streak: reset if last_activity is neither today nor yesterday
  let streak = userStats.streak || 0;
  if (userStats.last_activity && userStats.last_activity !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (userStats.last_activity !== yesterday.toISOString().split('T')[0]) {
      streak = 0;
      db.prepare('UPDATE user_stats SET streak = 0 WHERE id = 1').run();
    }
  }

  const stats = {
    words_learned: vocabStats.learned || 0,
    words_total: vocabStats.total || 0,
    words_unseen: vocabStats.unseen || 0,
    due_today: vocabStats.due_today || 0,
    lessons_completed: grammarStats.completed || 0,
    lessons_total: grammarStats.total || 0,
    sessions_this_week: sessionsThisWeek.c || 0,
    listening_total: listeningStats.total || 0,
    listening_avg_accuracy: listeningStats.avg_accuracy || 0,
    streak,
    total_sessions: userStats.total_sessions || 0
  };

  // Get motivational message — skip if no API key configured
  const hasKey = process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'placeholder';
  if (hasKey) {
    try {
      const message = await claude.getMotivationalMessage({
        streak: stats.streak,
        total_words_learned: stats.words_learned,
        due_today: stats.due_today,
        lessons_completed: stats.lessons_completed,
        lessons_total: stats.lessons_total,
        sessions_this_week: stats.sessions_this_week
      });
      stats.motivational_message = message;
    } catch (err) {
      stats.motivational_message = null;
    }
  } else {
    stats.motivational_message = null;
  }

  res.json(stats);
});

// Catch-all → SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start
initDb();
app.listen(PORT, () => {
  console.log(`\nSrpski učenik pokrenut! (Serbian Learner started!)`);
  console.log(`→ Open http://localhost:${PORT} in your browser\n`);
});
