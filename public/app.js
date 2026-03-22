/* ══════════════════════════════════════════════════════
   Srpski Učenik — Client Application
   ══════════════════════════════════════════════════════ */

// ── Utilities ──────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

function loading(show, text = 'Thinking...') {
  $('loading-overlay').style.display = show ? 'flex' : 'none';
  $('loading-text').textContent = text;
}

async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

// ── Text-to-Speech ─────────────────────────────────────────────────────────

const TTS = {
  speak(text, lang = 'sr-RS') {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    // Try Serbian voice, fall back gracefully
    const voices = window.speechSynthesis.getVoices();
    const srVoice = voices.find(v => v.lang.startsWith('sr'));
    const hrVoice = voices.find(v => v.lang.startsWith('hr')); // Croatian close enough
    utt.voice = srVoice || hrVoice || null;
    utt.lang = srVoice ? 'sr-RS' : (hrVoice ? 'hr-HR' : 'en-US');
    utt.rate = 0.85;
    window.speechSynthesis.speak(utt);
  }
};

// Preload voices
if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}

// ── App Navigation ─────────────────────────────────────────────────────────

const App = {
  current: 'dashboard',

  init() {
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        App.goTo(link.dataset.section);
      });
    });

    $('sidebar-toggle').addEventListener('click', () => {
      const sidebar = document.querySelector('.sidebar');
      const main = $('main');
      const collapsed = sidebar.classList.toggle('collapsed');
      main.classList.toggle('sidebar-collapsed', collapsed);
      $('sidebar-toggle').textContent = collapsed ? '▶' : '◀';
    });

    App.goTo('dashboard');
  },

  goTo(section) {
    App.current = section;
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    $('section-' + section)?.classList.add('active');
    document.querySelector(`.nav-link[data-section="${section}"]`)?.classList.add('active');

    if (section === 'dashboard') Dashboard.load();
    if (section === 'vocabulary') Vocab.showHome();
    if (section === 'grammar') Grammar.showHome();
    if (section === 'conversation') Conv.showSetup();
    if (section === 'listening') Listen.init();
  }
};

// ── Dashboard ──────────────────────────────────────────────────────────────

const Dashboard = {
  async load() {
    try {
      const s = await api('GET', '/stats');

      // Greeting by time of day
      const hour = new Date().getHours();
      const greeting = hour < 12 ? 'Dobro jutro! Good morning.' : hour < 18 ? 'Dobar dan! Good afternoon.' : 'Dobro veče! Good evening.';
      $('dash-greeting').textContent = greeting;

      // Streak banner
      if (s.streak >= 2) {
        $('streak-banner-text').textContent = `${s.streak}-day streak — keep it going!`;
        $('streak-banner').style.display = 'flex';
      } else {
        $('streak-banner').style.display = 'none';
      }

      // Stat cards
      Dashboard._countUp('streak-value', s.streak);
      Dashboard._countUp('due-value', s.due_today);
      Dashboard._countUp('sessions-value', s.sessions_this_week);
      Dashboard._countUp('listening-value', s.listening_total);

      $('learned-value').textContent = `${s.words_learned} / ${s.words_total}`;
      const vocabPct = s.words_total > 0 ? s.words_learned / s.words_total * 100 : 0;
      $('vocab-bar').style.width = Math.round(vocabPct) + '%';

      $('lessons-value').textContent = `${s.lessons_completed || 0} / ${s.lessons_total}`;
      const grammarPct = s.lessons_total > 0 ? (s.lessons_completed || 0) / s.lessons_total * 100 : 0;
      $('grammar-bar').style.width = Math.round(grammarPct) + '%';

      // Nav badge
      const badge = $('due-badge');
      if (s.due_today > 0) { badge.textContent = s.due_today; badge.style.display = 'inline-block'; }
      else badge.style.display = 'none';

      // Motivational message (only when API key is configured)
      if (s.motivational_message) {
        $('motivational-text').textContent = s.motivational_message;
        $('motivational-box').style.display = 'flex';
      } else {
        $('motivational-box').style.display = 'none';
      }

      // Today's plan
      Dashboard._renderPlan(s);
    } catch (err) {
      $('dash-greeting').textContent = 'Welcome back!';
    }
  },

  _countUp(id, target, duration = 600) {
    const el = $(id);
    if (!el || isNaN(target)) { if (el) el.textContent = target ?? '—'; return; }
    const start = Date.now();
    const tick = () => {
      const progress = Math.min((Date.now() - start) / duration, 1);
      el.textContent = Math.round(progress * target);
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },

  _renderPlan(s) {
    const items = [];

    if (s.due_today > 0)
      items.push({ icon: '🃏', label: `Review ${s.due_today} flashcard${s.due_today !== 1 ? 's' : ''}`, action: "App.goTo('vocabulary')", priority: 'high' });
    else if (s.words_unseen > 0)
      items.push({ icon: '✨', label: 'Learn new vocabulary words', action: "App.goTo('vocabulary')", priority: 'med' });

    if ((s.lessons_completed || 0) < s.lessons_total)
      items.push({ icon: '📖', label: 'Study a grammar lesson', action: "App.goTo('grammar')", priority: 'med' });

    if (s.sessions_this_week === 0)
      items.push({ icon: '💬', label: 'Start your first conversation this week', action: "App.goTo('conversation')", priority: 'low' });

    items.push({ icon: '🎧', label: 'Do a listening drill', action: "App.goTo('listening')", priority: 'low' });

    $('plan-items').innerHTML = items.slice(0, 4).map(item => `
      <div class="plan-item plan-${item.priority}" onclick="${item.action}">
        <span class="plan-icon">${item.icon}</span>
        <span class="plan-label">${item.label}</span>
        <span class="plan-arrow">→</span>
      </div>`).join('');
  }
};

// ── Vocabulary ─────────────────────────────────────────────────────────────

const Vocab = {
  cards: [],
  currentIndex: 0,
  isFlipped: false,
  mode: 'review',   // 'review' | 'new' | 'deck'
  sessionStats: { correct: 0, again: 0, hard: 0, good: 0, easy: 0 },
  _stats: null,

  async showHome() {
    Vocab._setView('home');
    await Promise.all([Vocab.loadStats(), Vocab.loadDecks()]);
  },

  _setView(view) {
    $('vocab-home').style.display       = view === 'home'     ? '' : 'none';
    $('vocab-review').style.display     = view === 'review'   ? '' : 'none';
    $('vocab-complete').style.display   = view === 'complete' ? '' : 'none';
    $('vocab-browse').style.display     = view === 'browse'   ? '' : 'none';
    $('vocab-add-form').style.display   = view === 'add'      ? '' : 'none';
  },

  async loadStats() {
    try {
      const data = await api('GET', '/vocabulary/stats');
      Vocab._stats = data;
      const pct = data.total > 0 ? Math.round(data.learned / data.total * 100) : 0;
      $('vocab-stats-bar').innerHTML = `
        <div class="stat-item"><span class="val">${data.total}</span><span class="lbl">Total words</span></div>
        <div class="stat-item"><span class="val" style="color:var(--success)">${data.learned}</span><span class="lbl">Learned (${pct}%)</span></div>
        <div class="stat-item"><span class="val" style="color:var(--warning)">${data.reviews_due || 0}</span><span class="lbl">Reviews due</span></div>
        <div class="stat-item"><span class="val" style="color:var(--primary)">${data.new_available || 0}</span><span class="lbl">New today (limit 10)</span></div>
      `;

      // Update nav badge
      const badge = $('due-badge');
      const total_due = (data.reviews_due || 0) + (data.new_available || 0);
      if (total_due > 0) { badge.textContent = total_due; badge.style.display = 'inline-block'; }
      else badge.style.display = 'none';

      // Update action buttons
      $('btn-start-review').disabled = (data.reviews_due || 0) === 0;
      $('btn-start-review').textContent = `🃏 Review (${data.reviews_due || 0} cards)`;
      $('btn-learn-new').disabled = (data.new_available || 0) === 0;
      $('btn-learn-new').textContent = `✨ Learn New (${data.new_available || 0} today)`;
    } catch (e) { /* silent */ }
  },

  async loadDecks() {
    try {
      const data = await api('GET', '/vocabulary/decks');
      const deckIcons = { greetings:'👋', numbers:'🔢', food:'🍽️', travel:'✈️', family:'👨‍👩‍👧', colors:'🎨', time:'⏰', verbs:'⚡', adjectives:'✨', essentials:'📌', places:'📍', body:'🫀', weather:'☁️', professions:'💼', custom:'⭐' };
      $('deck-list').innerHTML = data.decks.map(d => {
        const icon = deckIcons[d.deck] || '📚';
        const pct = d.total > 0 ? Math.round(d.learned / d.total * 100) : 0;
        return `
          <div class="deck-card" onclick="Vocab.startDeckSession('${d.deck}')">
            <div class="deck-header">
              <span class="deck-icon">${icon}</span>
              <span class="deck-name">${d.deck}</span>
              ${d.reviews_due > 0 ? `<span class="deck-due-badge">${d.reviews_due}</span>` : ''}
            </div>
            <div class="deck-progress-bar"><div class="deck-progress-fill" style="width:${pct}%"></div></div>
            <div class="deck-stats">
              <span>${d.learned}/${d.total} learned</span>
              <span>${d.unseen} new</span>
            </div>
          </div>`;
      }).join('');
    } catch (e) { $('deck-list').innerHTML = '<p style="color:var(--text-muted)">Could not load decks.</p>'; }
  },

  async startReview() {
    loading(true, 'Loading review cards...');
    try {
      const data = await api('GET', '/vocabulary/due');
      loading(false);
      if (data.cards.length === 0) {
        Vocab._showToast('No reviews due! Come back tomorrow. 🎉');
        return;
      }
      Vocab.mode = 'review';
      Vocab.beginSession(data.cards, 'SRS Review');
    } catch (e) { loading(false); }
  },

  async startLearnNew() {
    loading(true, 'Loading new words...');
    try {
      const data = await api('GET', '/vocabulary/new');
      loading(false);
      if (data.cards.length === 0) {
        if (data.daily_limit_reached) Vocab._showToast("You've learned your 10 new words for today! Come back tomorrow.");
        else Vocab._showToast('No new words left! You\'ve studied them all. 🎓');
        return;
      }
      Vocab.mode = 'new';
      Vocab.beginSession(data.cards, 'Learn New Words');
    } catch (e) { loading(false); }
  },

  async startDeckSession(deck) {
    loading(true, 'Loading deck...');
    try {
      const [dueData, deckData] = await Promise.all([
        api('GET', '/vocabulary/due'),
        api('GET', '/vocabulary/new?limit=5')
      ]);
      loading(false);

      const dueInDeck = dueData.cards.filter(c => c.deck === deck);
      const newInDeck = deckData.cards.filter(c => c.deck === deck);
      const combined = [...dueInDeck, ...newInDeck];

      if (combined.length === 0) {
        // Show all words from deck in browse mode
        Vocab.showBrowse(deck);
        return;
      }
      Vocab.mode = 'deck';
      Vocab.beginSession(combined, `Deck: ${deck}`);
    } catch (e) { loading(false); }
  },

  beginSession(cards, label = 'Review') {
    Vocab.cards = cards;
    Vocab.currentIndex = 0;
    Vocab.isFlipped = false;
    Vocab.sessionStats = { correct: 0, again: 0, hard: 0, good: 0, easy: 0 };
    $('review-session-label').textContent = label;
    Vocab._setView('review');
    Vocab.showCard();
  },

  showCard() {
    const card = Vocab.cards[Vocab.currentIndex];
    if (!card) return;
    Vocab.isFlipped = false;

    // Front/back reset
    $('card-front').style.display = '';
    $('card-back').style.display = 'none';
    $('rating-buttons').style.display = 'none';

    // Populate
    $('card-serbian').textContent = card.serbian;
    $('card-phonetic').textContent = card.phonetic || '';
    $('card-deck').textContent = card.deck;
    $('card-new-badge').style.display = card.repetitions === 0 ? 'inline-block' : 'none';
    $('card-english').textContent = card.english;
    $('card-example').textContent = card.example_sentence || '';
    $('card-example-translation').textContent = card.example_translation || '';

    // Progress bar
    const pct = (Vocab.currentIndex / Vocab.cards.length * 100).toFixed(0);
    $('review-progress-text').textContent = `${Vocab.currentIndex + 1} / ${Vocab.cards.length}`;
    $('review-progress-bar').style.width = pct + '%';

    // For "new" mode cards, auto-play TTS on front
    if (Vocab.mode === 'new') TTS.speak(card.serbian);
  },

  flip() {
    if (Vocab.isFlipped) return;
    Vocab.isFlipped = true;
    $('card-front').style.display = 'none';
    $('card-back').style.display = '';
    $('rating-buttons').style.display = 'flex';
    if (Vocab.mode !== 'new') TTS.speak(Vocab.cards[Vocab.currentIndex].serbian);
  },

  async rate(rating) {
    const card = Vocab.cards[Vocab.currentIndex];
    if (rating >= 3) Vocab.sessionStats.correct++;
    if (rating === 0) Vocab.sessionStats.again++;
    if (rating === 1) Vocab.sessionStats.hard++;
    if (rating === 3) Vocab.sessionStats.good++;
    if (rating === 4) Vocab.sessionStats.easy++;

    // Mark "again" cards to appear later in session
    if (rating === 0) {
      Vocab.cards.push({ ...card }); // re-queue
    }

    try { await api('POST', '/vocabulary/review', { id: card.id, rating }); }
    catch (e) { /* non-fatal */ }

    Vocab.currentIndex++;
    if (Vocab.currentIndex >= Vocab.cards.length) {
      Vocab.showComplete();
    } else {
      Vocab.showCard();
    }
  },

  showComplete() {
    Vocab._setView('complete');
    const s = Vocab.sessionStats;
    const total = s.again + s.hard + s.good + s.easy;
    const pct = total > 0 ? Math.round(s.correct / total * 100) : 0;
    $('vocab-complete-stats').innerHTML = `
      <div class="complete-stats-grid">
        <div class="cs-item"><span class="cs-val" style="color:var(--danger)">${s.again}</span><span class="cs-lbl">Again</span></div>
        <div class="cs-item"><span class="cs-val" style="color:var(--warning)">${s.hard}</span><span class="cs-lbl">Hard</span></div>
        <div class="cs-item"><span class="cs-val" style="color:var(--success)">${s.good}</span><span class="cs-lbl">Good</span></div>
        <div class="cs-item"><span class="cs-val" style="color:var(--primary)">${s.easy}</span><span class="cs-lbl">Easy</span></div>
      </div>
      <p>${total} cards reviewed &mdash; ${pct}% remembered. ${pct >= 80 ? 'Odlično! 🌟' : pct >= 60 ? 'Dobro! 👍' : 'Keep at it! 💪'}</p>
    `;
  },

  endReview() { Vocab.showHome(); },

  async generateSentence() {
    const card = Vocab.cards[Vocab.currentIndex];
    loading(true, 'Generating example sentence...');
    try {
      const data = await api('POST', '/vocabulary/sentence', { id: card.id });
      loading(false);
      $('card-example').textContent = data.sentence;
      $('card-example-translation').textContent = data.translation;
      card.example_sentence = data.sentence;
    } catch (e) { loading(false); }
  },

  // ── Browse mode ────────────────────────────────────────────────────────────

  browseCurrentDeck: null,

  async showBrowse(deck = null) {
    Vocab.browseCurrentDeck = deck;
    Vocab._setView('browse');
    await Vocab.loadBrowse(deck);
  },

  async loadBrowse(deck = null) {
    try {
      const url = '/vocabulary/all' + (deck ? '?deck=' + encodeURIComponent(deck) : '');
      const data = await api('GET', url);
      Vocab._renderBrowseList(data.cards, deck);
    } catch (e) { $('browse-list').innerHTML = '<p style="color:var(--text-muted)">Could not load words.</p>'; }
  },

  async searchBrowse(q) {
    if (!q.trim()) { await Vocab.loadBrowse(Vocab.browseCurrentDeck); return; }
    try {
      const data = await api('GET', '/vocabulary/search?q=' + encodeURIComponent(q));
      Vocab._renderBrowseList(data.cards, null, true);
    } catch (e) {}
  },

  _renderBrowseList(cards, activeDeck, isSearch = false) {
    const statusColor = { due: 'var(--warning)', learned: 'var(--success)', new: 'var(--text-dim)' };
    const statusLabel = { due: '⏰ Due', learned: '✓', new: 'New' };

    $('browse-list').innerHTML = cards.length === 0
      ? '<p style="color:var(--text-muted)">No words found.</p>'
      : `<table class="browse-table">
          <thead><tr><th>Serbian</th><th>Phonetic</th><th>English</th><th>Deck</th><th>Status</th><th></th></tr></thead>
          <tbody>` +
        cards.map(c => `
          <tr>
            <td class="serbian-text">${c.serbian}
              <button class="tts-link" onclick="TTS.speak('${c.serbian.replace(/'/g,"\\'")}')">🔊</button>
            </td>
            <td style="color:var(--text-muted);font-size:0.82rem">${c.phonetic || ''}</td>
            <td>${c.english}</td>
            <td><span class="deck-tag">${c.deck}</span></td>
            <td><span style="color:${statusColor[c.status]};font-size:0.8rem">${statusLabel[c.status]}</span></td>
            <td><button class="tts-link" onclick="Vocab.deleteWord(${c.id}, this)" title="Remove">🗑</button></td>
          </tr>`).join('') +
        '</tbody></table>';

    $('browse-count').textContent = isSearch ? `${cards.length} results` : `${cards.length} words`;
  },

  async deleteWord(id, btn) {
    if (!confirm('Remove this word from your vocabulary?')) return;
    try {
      await api('DELETE', '/vocabulary/' + id);
      btn.closest('tr').remove();
    } catch (e) { alert('Could not remove word.'); }
  },

  // ── Add word form ──────────────────────────────────────────────────────────

  showAddForm() { Vocab._setView('add'); },

  async submitAddForm() {
    const serbian = $('add-serbian').value.trim();
    const english = $('add-english').value.trim();
    if (!serbian || !english) { alert('Serbian and English fields are required.'); return; }

    const payload = {
      serbian,
      english,
      phonetic: $('add-phonetic').value.trim(),
      example_sentence: $('add-example').value.trim(),
      example_translation: $('add-example-tr').value.trim(),
      deck: $('add-deck').value.trim() || 'custom'
    };

    loading(true, 'Adding word...');
    try {
      await api('POST', '/vocabulary/add', payload);
      loading(false);
      ['add-serbian','add-english','add-phonetic','add-example','add-example-tr'].forEach(id => $(id).value = '');
      Vocab._showToast('Word added! ✓');
      Vocab.showHome();
    } catch (e) { loading(false); alert('Could not add word.'); }
  },

  _showToast(msg) {
    let t = document.getElementById('vocab-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'vocab-toast';
      t.className = 'vocab-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 3500);
  }
};

// ── Grammar ────────────────────────────────────────────────────────────────

const Grammar = {
  currentLesson: null,
  exercise: null,        // { questions, instructions, type }
  exIndex: 0,           // current question index
  exResults: [],        // { correct, feedback, correction } per question
  tutorHistory: [],

  // ── Views ──────────────────────────────────────────────────────────────────

  _setView(view) {
    $('grammar-home').style.display    = view === 'home'     ? '' : 'none';
    $('grammar-lesson').style.display  = view === 'lesson'   ? '' : 'none';
    $('grammar-exercise').style.display= view === 'exercise' ? '' : 'none';
    $('grammar-results').style.display = view === 'results'  ? '' : 'none';
  },

  async showHome() {
    Grammar._setView('home');
    Grammar.tutorHistory = [];
    await Grammar.loadLessons();
  },

  // ── Lesson list ────────────────────────────────────────────────────────────

  async loadLessons() {
    try {
      const data = await api('GET', '/grammar/lessons');
      const total = data.lessons.length;
      const done = data.lessons.filter(l => l.completed).length;
      const a1done = data.lessons.filter(l => l.difficulty==='A1' && l.completed).length;
      const a1total = data.lessons.filter(l => l.difficulty==='A1').length;
      const a2done = data.lessons.filter(l => l.difficulty==='A2' && l.completed).length;
      const a2total = data.lessons.filter(l => l.difficulty==='A2').length;

      $('grammar-overview').innerHTML = `
        <div class="grammar-overview">
          <div class="go-stat">
            <span class="go-val">${done}/${total}</span>
            <span class="go-lbl">Lessons complete</span>
          </div>
          <div class="go-track">
            <div class="go-level">
              <span class="level-badge a1">A1</span>
              <div class="go-bar"><div class="go-fill" style="width:${a1total?Math.round(a1done/a1total*100):0}%"></div></div>
              <span class="go-pct">${a1done}/${a1total}</span>
            </div>
            <div class="go-level">
              <span class="level-badge a2">A2</span>
              <div class="go-bar"><div class="go-fill a2-fill" style="width:${a2total?Math.round(a2done/a2total*100):0}%"></div></div>
              <span class="go-pct">${a2done}/${a2total}</span>
            </div>
          </div>
        </div>`;

      $('lesson-list').innerHTML = data.lessons.map(l => {
        const pct = l.attempts > 0 ? Math.round(l.score * 100) : null;
        const status = l.completed ? 'done' : l.attempts > 0 ? 'practiced' : 'new';
        const statusIcon = { done: '✓', practiced: '◑', new: '○' }[status];
        const statusColor = { done: 'var(--success)', practiced: 'var(--warning)', new: 'var(--text-dim)' }[status];
        const locked = l.difficulty === 'A2' && data.lessons.filter(x => x.difficulty === 'A1' && !x.completed).length > 3;
        return `
          <div class="lesson-card ${l.completed ? 'completed' : ''} ${locked ? 'locked' : ''}"
               onclick="${locked ? 'Grammar._showLockedMsg()' : 'Grammar.openLesson(' + l.id + ')'}">
            <div class="lesson-card-left">
              <div class="lesson-status-dot" style="color:${statusColor}">${statusIcon}</div>
              <div>
                <div class="lesson-title">${l.title}</div>
                <div class="lesson-meta">
                  <span class="level-badge ${l.difficulty.toLowerCase()}">${l.difficulty}</span>
                  ${pct !== null ? `<span>Best: ${pct}%</span>` : ''}
                  ${l.attempts > 0 ? `<span>${l.attempts} attempt${l.attempts > 1 ? 's' : ''}</span>` : ''}
                </div>
              </div>
            </div>
            <div class="lesson-card-right">
              ${l.completed ? '<span class="badge-done">Done</span>' : l.attempts > 0 ? '<span class="badge-practiced">Review</span>' : '<span class="badge-todo">Start</span>'}
              ${locked ? '🔒' : '→'}
            </div>
          </div>`;
      }).join('');
    } catch (e) { $('lesson-list').innerHTML = '<p style="color:var(--text-muted)">Could not load lessons.</p>'; }
  },

  _showLockedMsg() {
    alert('Complete more A1 lessons first to unlock A2 content!');
  },

  // ── Lesson view ────────────────────────────────────────────────────────────

  async openLesson(id) {
    loading(true, 'Loading lesson...');
    try {
      const data = await api('GET', '/grammar/lesson/' + id);
      loading(false);
      Grammar.currentLesson = data.lesson;
      Grammar.tutorHistory = [];
      $('tutor-messages').innerHTML = '';
      Grammar._setView('lesson');
      Grammar.renderLesson(data.lesson);
      window.scrollTo(0, 0);
    } catch (e) { loading(false); }
  },

  renderLesson(lesson) {
    const c = lesson.content;
    let html = `
      <div class="lesson-header-bar">
        <button class="btn btn-ghost" onclick="Grammar.showHome()">← Lessons</button>
        <div>
          <span class="level-badge ${lesson.difficulty.toLowerCase()}">${lesson.difficulty}</span>
          ${lesson.completed ? '<span class="badge-done" style="margin-left:8px">Completed ✓</span>' : ''}
        </div>
      </div>
      <div class="lesson-content-box">
        <h2 class="lesson-content-title">${lesson.title}</h2>
        <p class="lesson-explanation">${c.explanation || ''}</p>`;

    // Rules list
    if (c.rules?.length) {
      html += `<div class="rules-list">` +
        c.rules.map(r => `
          <div class="rule-item">
            <div class="rule-label">${r.gender || r.label}${r.rule ? ': ' + r.rule : ''}</div>
            <div class="rule-example">${r.example || ''}
              ${r.examples ? '<div class="rule-examples">' + r.examples.join(' · ') + '</div>' : ''}
            </div>
          </div>`).join('') + `</div>`;
    }

    // Conjugation/data table
    if (c.table) {
      html += `<div class="table-wrap"><table class="grammar-table"><thead><tr>` +
        c.table.headers.map(h => `<th>${h}</th>`).join('') +
        `</tr></thead><tbody>` +
        c.table.rows.map((row, ri) => `<tr class="${ri % 2 === 0 ? 'tr-even' : ''}">` +
          row.map((cell, ci) =>
            `<td class="${ci <= 1 ? 'serbian-text' : ''}">${cell}</td>`
          ).join('') + `</tr>`).join('') +
        `</tbody></table></div>`;
    }

    // Key phrases
    if (c.key_phrases?.length) {
      html += `<h3 class="phrases-title">Key Phrases</h3>
        <div class="key-phrases-list">` +
        c.key_phrases.map(p => `
          <div class="phrase-card">
            <div class="phrase-serbian">
              ${p.serbian}
              <button class="tts-link" onclick="TTS.speak('${p.serbian.replace(/'/g, "\\'")}')">🔊</button>
            </div>
            <div class="phrase-english">${p.english}</div>
            <div class="phrase-phonetic">${p.phonetic || ''}</div>
          </div>`).join('') + `</div>`;
    }

    if (c.notes) {
      html += `<div class="lesson-notes">💡 ${c.notes}</div>`;
    }

    html += `<div class="lesson-cta">
      <button class="btn btn-primary btn-lg" onclick="Grammar.startExercise()">🖊 Practice This Lesson</button>
    </div></div>`;

    $('lesson-content').innerHTML = html;
  },

  // ── Exercise: one question at a time ───────────────────────────────────────

  async startExercise() {
    loading(true, 'Generating exercise...');
    try {
      const data = await api('POST', '/grammar/exercise', {
        lesson_id: Grammar.currentLesson.id, count: 5
      });
      loading(false);
      Grammar.exercise = data.exercise;
      Grammar.exIndex = 0;
      Grammar.exResults = [];
      Grammar._setView('exercise');
      Grammar.showQuestion();
    } catch (e) { loading(false); alert('Could not generate exercise.'); }
  },

  showQuestion() {
    const ex = Grammar.exercise;
    const q = ex.questions[Grammar.exIndex];
    const total = ex.questions.length;
    const pct = (Grammar.exIndex / total * 100).toFixed(0);

    $('ex-instructions').textContent = ex.instructions;
    $('ex-progress-text').textContent = `Question ${Grammar.exIndex + 1} of ${total}`;
    $('ex-progress-bar').style.width = pct + '%';
    $('ex-prompt').textContent = q.prompt;
    $('ex-hint').textContent = 'Hint: ' + q.hint;
    $('ex-input').value = '';
    $('ex-input').focus();
    $('ex-feedback').style.display = 'none';
    $('ex-next-btn').style.display = 'none';
    $('ex-check-btn').style.display = '';
    $('ex-hint').style.display = 'none';
    $('ex-show-hint').style.display = '';
  },

  showHint() {
    $('ex-hint').style.display = '';
    $('ex-show-hint').style.display = 'none';
  },

  async checkAnswer() {
    const userAnswer = $('ex-input').value.trim();
    if (!userAnswer) return;

    $('ex-check-btn').disabled = true;
    loading(true, 'Checking...');

    try {
      const q = Grammar.exercise.questions[Grammar.exIndex];
      const result = await api('POST', '/grammar/check', {
        question: q,
        userAnswer,
        lesson_id: Grammar.currentLesson.id
      });
      loading(false);
      Grammar.exResults.push(result);

      const fb = $('ex-feedback');
      fb.style.display = '';
      fb.className = 'ex-feedback ' + (result.correct ? 'fb-correct' : 'fb-wrong');
      fb.innerHTML = `<strong>${result.correct ? '✓ Correct!' : '✗ Not quite'}</strong> ${result.feedback}` +
        (result.correction ? `<br><span class="fb-correction">Correct form: <strong>${result.correction}</strong></span>` : '');

      $('ex-check-btn').style.display = 'none';
      $('ex-next-btn').style.display = '';
      $('ex-next-btn').textContent = Grammar.exIndex + 1 < Grammar.exercise.questions.length
        ? 'Next Question →' : 'See Results';
    } catch (e) {
      loading(false);
      $('ex-check-btn').disabled = false;
    }
  },

  async nextQuestion() {
    Grammar.exIndex++;
    if (Grammar.exIndex >= Grammar.exercise.questions.length) {
      await Grammar.showResults();
    } else {
      Grammar.showQuestion();
    }
  },

  async showResults() {
    Grammar._setView('results');
    const correct = Grammar.exResults.filter(r => r.correct).length;
    const total = Grammar.exResults.length;
    const score = total > 0 ? correct / total : 0;
    const pct = Math.round(score * 100);

    const emoji = pct >= 80 ? '🌟' : pct >= 60 ? '👍' : '💪';
    const msg = pct >= 80 ? 'Odlično! Excellent work!' : pct >= 60 ? 'Dobro! Good job!' : 'Keep practicing — you\'ll get there!';

    $('results-score').innerHTML = `
      <div class="results-ring" style="--pct:${pct}">
        <div class="results-ring-inner">
          <div class="results-pct">${pct}%</div>
          <div class="results-emoji">${emoji}</div>
        </div>
      </div>
      <p class="results-msg">${msg} (${correct}/${total} correct)</p>`;

    $('results-breakdown').innerHTML = Grammar.exResults.map((r, i) => {
      const q = Grammar.exercise.questions[i];
      return `<div class="result-row ${r.correct ? 'rr-correct' : 'rr-wrong'}">
        <span class="rr-icon">${r.correct ? '✓' : '✗'}</span>
        <div class="rr-content">
          <div class="rr-prompt">${q.prompt}</div>
          <div class="rr-feedback">${r.feedback}${r.correction ? ' → <strong>' + r.correction + '</strong>' : ''}</div>
        </div>
      </div>`;
    }).join('');

    // Save score
    await api('POST', '/grammar/complete', {
      lesson_id: Grammar.currentLesson.id, score
    }).catch(() => {});
  },

  // ── Tutor chat ─────────────────────────────────────────────────────────────

  async askTutor() {
    const input = $('tutor-input');
    const question = input.value.trim();
    if (!question) return;
    input.value = '';

    const msgs = $('tutor-messages');
    const userEl = document.createElement('div');
    userEl.className = 'chat-msg user';
    userEl.textContent = question;
    msgs.appendChild(userEl);

    const thinkEl = document.createElement('div');
    thinkEl.className = 'chat-msg assistant thinking';
    thinkEl.id = 'tutor-thinking';
    thinkEl.textContent = 'Thinking...';
    msgs.appendChild(thinkEl);
    msgs.scrollTop = msgs.scrollHeight;

    try {
      const data = await api('POST', '/grammar/ask', {
        question, lesson_id: Grammar.currentLesson?.id, history: Grammar.tutorHistory
      });
      Grammar.tutorHistory.push(
        { role: 'user', content: question },
        { role: 'assistant', content: data.answer }
      );
      thinkEl.remove();
      const ansEl = document.createElement('div');
      ansEl.className = 'chat-msg assistant';
      ansEl.innerHTML = data.answer.replace(/\n/g, '<br>');
      msgs.appendChild(ansEl);
      msgs.scrollTop = msgs.scrollHeight;
    } catch (e) {
      thinkEl.textContent = 'Could not reach tutor. Check your API key.';
    }
  }
};

// ── Conversation ───────────────────────────────────────────────────────────

const Conv = {
  selectedScenario: null,
  selectedDifficulty: 'beginner',
  sessionId: null,
  turnCount: 0,
  corrections: [],   // accumulate all corrections this session

  async showSetup() {
    $('conv-setup').style.display = '';
    $('conv-chat').style.display = 'none';
    $('conv-summary').style.display = 'none';
    await Conv.loadScenarios();
    await Conv.loadSessions();
  },

  async loadScenarios() {
    try {
      const data = await api('GET', '/conversation/scenarios');
      $('scenario-list').innerHTML = data.scenarios.map(s => `
        <div class="scenario-card" id="sc-${s.id}" onclick="Conv.selectScenario('${s.id}', this)">
          <span class="scenario-icon">${s.icon}</span>
          <span>${s.label}</span>
        </div>
      `).join('');
    } catch (e) { /* silent */ }
  },

  selectScenario(id, el) {
    Conv.selectedScenario = id;
    document.querySelectorAll('.scenario-card').forEach(c => c.classList.remove('selected'));
    el.classList.add('selected');
    $('btn-start-conv').disabled = false;
  },

  setDifficulty(btn, diff) {
    Conv.selectedDifficulty = diff;
    document.querySelectorAll('#section-conversation .difficulty-buttons .btn-option')
      .forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  },

  async loadSessions() {
    try {
      const data = await api('GET', '/conversation/sessions');
      if (data.sessions.length === 0) {
        $('sessions-list').innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem">No conversations yet. Start one!</p>';
        return;
      }
      $('sessions-list').innerHTML = data.sessions.map(s => {
        const date = s.created_at ? new Date(s.created_at).toLocaleDateString(undefined, { month:'short', day:'numeric' }) : '';
        return `
          <div class="past-session-card">
            <div class="psc-header">
              <span class="psc-scenario">${s.scenario}</span>
              <span class="psc-meta">${s.difficulty} · ${date}</span>
            </div>
            <div class="psc-summary">${s.summary ? s.summary.slice(0, 160) + (s.summary.length > 160 ? '…' : '') : '<em>No summary</em>'}</div>
          </div>`;
      }).join('');
    } catch (e) { /* silent */ }
  },

  async start() {
    if (!Conv.selectedScenario) return;
    loading(true, 'Starting conversation...');
    try {
      const data = await api('POST', '/conversation/start', {
        scenario_id: Conv.selectedScenario,
        difficulty: Conv.selectedDifficulty
      });
      loading(false);
      Conv.sessionId = data.session_id;
      Conv.turnCount = 0;
      Conv.corrections = [];
      $('chat-scenario-label').textContent = data.scenario;
      $('chat-difficulty-label').textContent = Conv.selectedDifficulty;
      $('chat-turn-count').textContent = '0 turns';
      $('conv-setup').style.display = 'none';
      $('conv-chat').style.display = '';
      $('conv-messages').innerHTML = '';
      Conv._resetCorrectionPanel();
      Conv.addMessage(data.message);
      $('conv-input').focus();
    } catch (e) { loading(false); alert('Could not start conversation: ' + e.message); }
  },

  async sendMessage() {
    const input = $('conv-input');
    const text = input.value.trim();
    if (!text || !Conv.sessionId) return;
    input.value = '';

    // User message bubble
    Conv._appendUserBubble(text);

    // Thinking indicator
    const thinking = Conv._appendThinking();

    try {
      const data = await api('POST', '/conversation/turn', { session_id: Conv.sessionId, message: text });
      thinking.remove();
      Conv.turnCount++;
      $('chat-turn-count').textContent = `${Conv.turnCount} turn${Conv.turnCount !== 1 ? 's' : ''}`;
      Conv.addMessage(data.message);
      Conv._handleCorrection(data.message.correction);
    } catch (e) {
      thinking.remove();
      const err = document.createElement('div');
      err.className = 'conv-msg-wrap';
      err.innerHTML = `<div class="conv-msg assistant" style="color:var(--danger)">Error reaching AI: ${e.message}</div>`;
      $('conv-messages').appendChild(err);
    }
  },

  _appendUserBubble(text) {
    const msgs = $('conv-messages');
    const wrap = document.createElement('div');
    wrap.className = 'conv-msg-wrap user';
    const bubble = document.createElement('div');
    bubble.className = 'conv-msg user';
    bubble.textContent = text;
    wrap.appendChild(bubble);
    msgs.appendChild(wrap);
    msgs.scrollTop = msgs.scrollHeight;
  },

  _appendThinking() {
    const msgs = $('conv-messages');
    const wrap = document.createElement('div');
    wrap.className = 'conv-msg-wrap';
    wrap.innerHTML = '<div class="conv-msg assistant thinking">…</div>';
    msgs.appendChild(wrap);
    msgs.scrollTop = msgs.scrollHeight;
    return wrap;
  },

  addMessage(msg) {
    const msgs = $('conv-messages');
    const wrap = document.createElement('div');
    wrap.className = 'conv-msg-wrap' + (msg.role === 'user' ? ' user' : '');

    const bubble = document.createElement('div');
    bubble.className = `conv-msg ${msg.role}`;
    bubble.textContent = msg.content;
    wrap.appendChild(bubble);

    if (msg.role === 'assistant') {
      const meta = document.createElement('div');
      meta.className = 'conv-msg-meta';

      if (msg.translation) {
        const tr = document.createElement('span');
        tr.className = 'conv-msg-translation';
        tr.textContent = msg.translation;
        meta.appendChild(tr);
      }

      const ttsBtn = document.createElement('button');
      ttsBtn.className = 'tts-link';
      ttsBtn.textContent = '🔊';
      ttsBtn.addEventListener('click', () => TTS.speak(msg.content));
      meta.appendChild(ttsBtn);
      wrap.appendChild(meta);
    }

    msgs.appendChild(wrap);
    msgs.scrollTop = msgs.scrollHeight;
  },

  _handleCorrection(correction) {
    const panel = $('correction-content');
    if (correction) {
      Conv.corrections.push(correction);
      // Show last 4 corrections
      const shown = Conv.corrections.slice(-4);
      panel.innerHTML = shown.map((c, i) => {
        const isLatest = i === shown.length - 1;
        return `<div class="correction-item${isLatest ? ' correction-latest' : ''}">💡 ${c}</div>`;
      }).join('');
    } else {
      // No correction this turn — show a ✓ but keep previous corrections below
      const noErr = `<div class="correction-ok">✓ No errors this turn</div>`;
      const prev = Conv.corrections.slice(-3).map(c =>
        `<div class="correction-item correction-old">💡 ${c}</div>`).join('');
      panel.innerHTML = noErr + prev;
    }
  },

  _resetCorrectionPanel() {
    $('correction-content').innerHTML = '<span style="color:var(--text-dim);font-size:0.85rem">Corrections will appear here after each turn.</span>';
  },

  async endSession() {
    if (!Conv.sessionId) return;
    loading(true, 'Generating summary...');
    try {
      const data = await api('POST', '/conversation/end', { session_id: Conv.sessionId });
      loading(false);
      Conv.sessionId = null;
      $('conv-chat').style.display = 'none';
      $('conv-summary').style.display = 'block';
      $('conv-summary-text').innerHTML = data.summary.replace(/\n/g, '<br>');
    } catch (e) { loading(false); Conv.showSetup(); }
  }
};

// ── Listening ──────────────────────────────────────────────────────────────

const Listen = {
  currentSentence: null,
  difficulty: 'beginner',
  playCount: 0,
  sessionDrillCount: 0,
  sessionAccTotal: 0,  // sum of accuracies this session

  async init() {
    await Listen.loadHistory();
  },

  setDifficulty(btn, diff) {
    Listen.difficulty = diff;
    document.querySelectorAll('#section-listening .difficulty-buttons .btn-option')
      .forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  },

  async startDrill() {
    loading(true, 'Generating drill...');
    try {
      const data = await api('POST', '/listening/generate', { difficulty: Listen.difficulty });
      loading(false);
      Listen.currentSentence = data;
      Listen.playCount = 0;
      Listen.sessionDrillCount++;

      // Reset UI
      $('drill-input').value = '';
      $('drill-result').style.display = 'none';
      $('drill-answer-reveal').style.display = 'none';
      $('drill-hints').style.display = 'none';
      $('hint-phonetic').style.display = 'none';
      $('hint-translation').style.display = 'none';
      $('btn-check-answer').disabled = false;
      $('drill-play-hint').textContent = 'Press play to hear the sentence';
      $('btn-play-label').textContent = 'Play';
      $('drill-count-label').textContent = `Drill ${Listen.sessionDrillCount}`;
      Listen._updateSessionAcc();

      $('drill-area').style.display = '';
      $('drill-area').scrollIntoView({ behavior: 'smooth' });

      // Auto-play after a short delay
      setTimeout(() => Listen.play(), 400);
    } catch (e) { loading(false); alert('Could not generate drill: ' + e.message); }
  },

  play() {
    if (!Listen.currentSentence) return;
    Listen.playCount++;
    TTS.speak(Listen.currentSentence.sentence);

    if (Listen.playCount === 1) {
      $('btn-play-label').textContent = 'Play again';
      $('drill-play-hint').textContent = 'Play again for a phonetic hint';
    } else if (Listen.playCount === 2) {
      // Reveal phonetic
      $('drill-play-hint').textContent = 'Play once more for the translation';
      $('hint-phonetic-text').textContent = Listen.currentSentence.phonetic || '—';
      $('hint-phonetic').style.display = '';
      $('drill-hints').style.display = '';
    } else if (Listen.playCount >= 3) {
      // Reveal translation
      $('drill-play-hint').textContent = '';
      $('hint-translation-text').textContent = Listen.currentSentence.translation || '';
      $('hint-translation').style.display = '';
    }
  },

  async checkAnswer() {
    if (!Listen.currentSentence) return;
    const userAnswer = $('drill-input').value.trim();
    if (!userAnswer) { $('drill-input').focus(); return; }

    $('btn-check-answer').disabled = true;
    loading(true, 'Checking...');
    try {
      const result = await api('POST', '/listening/check', {
        sentence: Listen.currentSentence.sentence,
        userAnswer
      });
      loading(false);

      Listen.sessionAccTotal += result.accuracy;
      Listen._updateSessionAcc();

      const accuracy = Math.round(result.accuracy * 100);
      Listen._showResult(accuracy, result.feedback, result.correct);
      Listen._showAnswerCompare(Listen.currentSentence.sentence, userAnswer);
      await Listen.loadHistory();
    } catch (e) { loading(false); $('btn-check-answer').disabled = false; alert('Could not check answer.'); }
  },

  showAnswer() {
    if (!Listen.currentSentence) return;
    const userAnswer = $('drill-input').value.trim();
    Listen._showResult(null, 'Answer revealed — no score recorded.', null);
    Listen._showAnswerCompare(Listen.currentSentence.sentence, userAnswer);
  },

  _showResult(accuracy, feedback, correct) {
    const fill = $('drill-accuracy-fill');
    if (accuracy !== null) {
      const cls = accuracy >= 80 ? 'acc-high' : accuracy >= 50 ? 'acc-mid' : 'acc-low';
      fill.style.width = accuracy + '%';
      fill.className = 'drill-accuracy-fill ' + cls;
      $('drill-result-content').innerHTML =
        `<div class="drill-result-row">
           <span class="drill-acc-label ${cls}">${accuracy}%</span>
           <span class="drill-feedback">${feedback}</span>
         </div>`;
    } else {
      fill.style.width = '0%';
      $('drill-result-content').innerHTML =
        `<p class="drill-feedback" style="color:var(--text-muted)">${feedback}</p>`;
    }
    $('drill-result').style.display = '';
  },

  _showAnswerCompare(correct, userAnswer) {
    const correctWords = correct.trim().split(/\s+/);
    const userWords = (userAnswer || '').trim().split(/\s+/);

    // Highlight word-level differences
    const diffHtml = correctWords.map((word, i) => {
      const userWord = (userWords[i] || '').replace(/[.,!?]/g, '').toLowerCase();
      const cWord = word.replace(/[.,!?]/g, '').toLowerCase();
      const match = userWord === cWord;
      return `<span class="diff-word ${match ? 'diff-ok' : 'diff-err'}">${word}</span>`;
    }).join(' ');

    $('drill-answer-compare').innerHTML = diffHtml;
    $('drill-answer-reveal').style.display = '';

    // Wire up the replay button
    $('btn-replay-answer').onclick = () => TTS.speak(correct);
  },

  _updateSessionAcc() {
    if (Listen.sessionDrillCount > 1) {
      const avg = Math.round((Listen.sessionAccTotal / (Listen.sessionDrillCount - 1)) * 100);
      $('drill-session-acc-val').textContent = avg + '%';
      $('drill-session-acc').style.display = '';
    }
  },

  skip() { Listen.startDrill(); },
  nextDrill() { Listen.startDrill(); },

  async loadHistory() {
    try {
      const data = await api('GET', '/listening/history');
      if (data.sessions.length === 0) {
        $('history-list').innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem">No drills yet. Start one above!</p>';
        $('history-avg-label').textContent = '';
        return;
      }
      const avgAcc = Math.round(data.avgAccuracy * 100);
      $('history-avg-label').textContent = `All-time avg: ${avgAcc}%`;

      $('history-list').innerHTML = data.sessions.slice(0, 10).map(s => {
        const acc = Math.round(s.accuracy * 100);
        const cls = acc >= 80 ? 'acc-high' : acc >= 50 ? 'acc-mid' : 'acc-low';
        const sentence = s.sentence || '';
        return `<div class="history-item">
          <div class="history-item-main">
            <span class="history-sentence">${sentence}</span>
            <button class="tts-link history-tts" data-sentence="${sentence.replace(/"/g, '&quot;')}">🔊</button>
          </div>
          <span class="history-accuracy ${cls}">${acc}%</span>
        </div>`;
      }).join('');

      // TTS for history items via delegation
      $('history-list').querySelectorAll('.history-tts').forEach(btn => {
        btn.addEventListener('click', () => TTS.speak(btn.dataset.sentence));
      });
    } catch (e) { /* silent */ }
  }
};

// ── Bootstrap ──────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => App.init());
