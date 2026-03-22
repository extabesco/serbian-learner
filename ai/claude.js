const Anthropic = require('@anthropic-ai/sdk');

const MODEL = 'claude-sonnet-4-20250514';

let client;

function getClient() {
  if (!client) {
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return client;
}

// ─── System Prompts ──────────────────────────────────────────────────────────

const GRAMMAR_TUTOR_SYSTEM = `You are a patient, encouraging Serbian language tutor working with a complete beginner English speaker. You explain Serbian grammar in clear, simple English. You generate exercises appropriate to the learner's current level. When correcting errors, be specific but kind — always explain why something is correct or incorrect. Use Latin script (latinica) only — never Cyrillic.`;

const VOCABULARY_SYSTEM = `You are a Serbian language assistant. When asked, generate example sentences using the given word at A1 beginner level. Provide the sentence in Latin script (latinica) only — never Cyrillic — with an English translation and a simple phonetic guide using English approximations.`;

const DASHBOARD_SYSTEM = `You are an encouraging Serbian language tutor. Write short, warm, motivational messages (2-3 sentences) for a beginner learner based on their recent progress stats. Be specific and positive.`;

// ─── Grammar Tutor ───────────────────────────────────────────────────────────

async function generateExercise(lessonTopic, lessonTitle, difficulty = 'A1', previousScore = null, count = 5) {
  const scoreNote = previousScore !== null
    ? `The learner's last score on this topic was ${Math.round(previousScore * 100)}%.`
    : '';
  const adaptNote = previousScore !== null && previousScore < 0.6
    ? 'The learner is struggling — make this exercise simpler and more supportive.'
    : previousScore !== null && previousScore >= 0.85
    ? 'The learner is excelling — add a bit more challenge.'
    : '';

  const prompt = `Generate a practice exercise for a Serbian learner on the topic: "${lessonTitle}" (${lessonTopic}).
Difficulty level: ${difficulty}.
${scoreNote} ${adaptNote}

Return ONLY a JSON object with this exact structure (${count} questions):
{
  "instructions": "a clear, friendly instruction sentence for the learner",
  "type": "one of: translate_to_serbian | translate_to_english | fill_in_blank | conjugate | match_gender",
  "questions": [
    { "prompt": "the question or prompt", "answer": "the correct answer", "hint": "a helpful hint" }
  ]
}

Rules:
- Exactly ${count} questions
- Use Latin script only — never Cyrillic
- Keep prompts short and clear
- Hints should be genuinely helpful, not give away the answer
- Vary the question style within the exercise
- Return ONLY valid JSON, no other text`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 800,
    system: GRAMMAR_TUTOR_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  const text = response.content[0].text.trim();
  // Extract JSON from response
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in exercise response');
  return JSON.parse(jsonMatch[0]);
}

async function checkExerciseAnswer(question, userAnswer, lessonContext) {
  const prompt = `The learner is studying: ${lessonContext}

Exercise question: "${question.prompt}"
Correct answer: "${question.answer}"
Learner's answer: "${userAnswer}"

Is the learner's answer correct or acceptable? Reply with a JSON object:
{
  "correct": true/false,
  "feedback": "kind, specific feedback explaining why it's right or wrong",
  "correction": "the corrected form if wrong, or null if correct"
}

Use Latin script only. Return only valid JSON.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 400,
    system: GRAMMAR_TUTOR_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  const text = response.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in check response');
  return JSON.parse(jsonMatch[0]);
}

async function askTutor(question, lessonContext, conversationHistory = []) {
  const messages = [
    ...conversationHistory,
    { role: 'user', content: `[Context: we are studying ${lessonContext}]\n\n${question}` }
  ];

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 600,
    system: GRAMMAR_TUTOR_SYSTEM,
    messages
  });

  return response.content[0].text;
}

// ─── Vocabulary Assistant ─────────────────────────────────────────────────────

async function generateExampleSentence(word, english) {
  const prompt = `Generate a simple example sentence using the Serbian word "${word}" (meaning: ${english}) for an A1 beginner.

Return JSON:
{
  "sentence": "the sentence in Latin script",
  "translation": "English translation",
  "phonetic": "simplified English phonetic guide"
}

Use Latin script only. Keep the sentence very simple. Return only valid JSON.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 300,
    system: VOCABULARY_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  const text = response.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in sentence response');
  return JSON.parse(jsonMatch[0]);
}

// ─── Conversation Partner ─────────────────────────────────────────────────────

function buildConversationSystem(scenario, difficulty) {
  return `You are a native Serbian speaker in the following scenario: ${scenario}. Speak naturally in Serbian appropriate to ${difficulty} level. Use Latin script (latinica) only — never Cyrillic.

After each learner response, provide your reply in this exact JSON format:
{
  "in_character": "your in-character Serbian response (Latin script only)",
  "correction": "a short, kind correction note in English if the learner made errors, or null if their Serbian was fine",
  "translation": "English translation of your in-character response"
}

Return only valid JSON. Be warm and patient. If the learner writes in English, gently encourage them to try in Serbian.`;
}

async function conversationTurn(scenario, difficulty, messages, userMessage) {
  const systemPrompt = buildConversationSystem(scenario, difficulty);
  const history = messages.map(m => ({
    role: m.role,
    content: m.role === 'assistant' ? m.raw : m.content
  }));

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 600,
    system: systemPrompt,
    messages: [...history, { role: 'user', content: userMessage }]
  });

  const text = response.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in conversation response');
  return JSON.parse(jsonMatch[0]);
}

async function generateConversationSummary(scenario, messages) {
  const transcript = messages
    .map(m => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`)
    .join('\n');

  const prompt = `Here is a Serbian conversation practice session.
Scenario: ${scenario}

Transcript:
${transcript}

Write a short, encouraging performance summary (3-5 sentences) for the learner. Mention:
- What they did well
- 1-2 specific things to improve
- An overall encouraging note

Write in English. Be warm and specific.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 400,
    system: GRAMMAR_TUTOR_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  return response.content[0].text;
}

// ─── Listening / Dictation ────────────────────────────────────────────────────

async function generateListeningDrill(difficulty = 'beginner') {
  const complexityNote = {
    beginner: 'very short sentence (3-5 words), using only the most common A1 vocabulary',
    intermediate: 'medium sentence (6-9 words) with A1-A2 vocabulary',
    advanced: 'longer sentence (10+ words) with A2 vocabulary and varied grammar'
  }[difficulty] || 'very short sentence';

  const prompt = `Generate a ${complexityNote} in Serbian for a listening/dictation drill.

Return JSON:
{
  "sentence": "the Serbian sentence in Latin script only",
  "translation": "English translation",
  "phonetic": "simplified English phonetic guide"
}

Use Latin script only. Return only valid JSON.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 200,
    system: VOCABULARY_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  const text = response.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in drill response');
  return JSON.parse(jsonMatch[0]);
}

async function checkDictation(original, userAnswer) {
  const prompt = `The correct Serbian sentence is: "${original}"
The learner transcribed: "${userAnswer}"

Evaluate the transcription. Minor spelling differences are ok if phonetically close. Return JSON:
{
  "accuracy": 0.0-1.0,
  "correct": true/false,
  "feedback": "brief, kind feedback"
}

Return only valid JSON.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 200,
    system: GRAMMAR_TUTOR_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  const text = response.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No JSON in dictation check response');
  return JSON.parse(jsonMatch[0]);
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

async function getMotivationalMessage(stats) {
  const prompt = `Learner stats:
- Streak: ${stats.streak} days
- Words learned: ${stats.total_words_learned}
- Words due for review today: ${stats.due_today}
- Grammar lessons completed: ${stats.lessons_completed}/${stats.lessons_total}
- Conversation sessions this week: ${stats.sessions_this_week}

Write a warm, specific 2-3 sentence motivational message for this beginner Serbian learner. Reference their actual progress.`;

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 200,
    system: DASHBOARD_SYSTEM,
    messages: [{ role: 'user', content: prompt }]
  });

  return response.content[0].text;
}

module.exports = {
  generateExercise,
  checkExerciseAnswer,
  askTutor,
  generateExampleSentence,
  conversationTurn,
  generateConversationSummary,
  generateListeningDrill,
  checkDictation,
  getMotivationalMessage
};
