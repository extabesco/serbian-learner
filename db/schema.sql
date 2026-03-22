-- Vocabulary cards with SRS data
CREATE TABLE IF NOT EXISTS vocabulary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  serbian TEXT NOT NULL,
  english TEXT NOT NULL,
  phonetic TEXT,
  example_sentence TEXT,
  example_translation TEXT,
  deck TEXT DEFAULT 'general',
  -- SM-2 SRS fields
  interval INTEGER DEFAULT 1,
  ease_factor REAL DEFAULT 2.5,
  repetitions INTEGER DEFAULT 0,
  next_review TEXT DEFAULT (date('now')),
  last_review TEXT,
  total_reps INTEGER DEFAULT 0,
  mistakes INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Grammar lesson content
CREATE TABLE IF NOT EXISTS grammar_lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  difficulty TEXT DEFAULT 'A1',
  order_index INTEGER DEFAULT 0
);

-- Grammar progress per lesson
CREATE TABLE IF NOT EXISTS grammar_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER REFERENCES grammar_lessons(id) UNIQUE,
  completed INTEGER DEFAULT 0,
  score REAL DEFAULT 0,
  last_attempt TEXT,
  attempts INTEGER DEFAULT 0
);

-- Conversation sessions
CREATE TABLE IF NOT EXISTS conversation_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scenario TEXT NOT NULL,
  difficulty TEXT DEFAULT 'beginner',
  messages TEXT NOT NULL DEFAULT '[]',
  summary TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Listening/dictation sessions
CREATE TABLE IF NOT EXISTS listening_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sentence TEXT NOT NULL,
  user_answer TEXT,
  correct INTEGER DEFAULT 0,
  accuracy REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Single-row user stats
CREATE TABLE IF NOT EXISTS user_stats (
  id INTEGER PRIMARY KEY DEFAULT 1,
  streak INTEGER DEFAULT 0,
  last_activity TEXT,
  total_words_learned INTEGER DEFAULT 0,
  total_sessions INTEGER DEFAULT 0
);

INSERT OR IGNORE INTO user_stats (id) VALUES (1);
