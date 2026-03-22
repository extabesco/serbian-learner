const { Database } = require('node-sqlite3-wasm');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'progress.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SEED_PATH = path.join(__dirname, '..', 'data', 'vocabulary_seed.json');

let db;

function getDb() {
  return db;
}

// Helper: convert {key: val} to {$key: val} for node-sqlite3-wasm named params
function p(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out['$' + k] = v;
  return out;
}

function initDb() {
  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  db = new Database(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON');

  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  // Seed vocabulary if empty
  const count = db.prepare('SELECT COUNT(*) as c FROM vocabulary').get();
  if (count.c === 0 && fs.existsSync(SEED_PATH)) {
    const words = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    const insert = db.prepare(`
      INSERT INTO vocabulary (serbian, english, phonetic, example_sentence, example_translation, deck)
      VALUES ($serbian, $english, $phonetic, $example_sentence, $example_translation, $deck)
    `);
    db.exec('BEGIN');
    try {
      for (const word of words) {
        insert.run({
          $serbian: word.serbian,
          $english: word.english,
          $phonetic: word.phonetic || null,
          $example_sentence: word.example_sentence || null,
          $example_translation: word.example_translation || null,
          $deck: word.deck || 'general'
        });
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    console.log(`Seeded ${words.length} vocabulary words.`);
  }

  // Seed/update grammar lessons (adds any missing lessons by topic)
  seedGrammarLessons();

  console.log('Database initialized.');
  return db;
}

function seedGrammarLessons() {
  const lessons = [
    {
      topic: 'greetings',
      title: 'Greetings & Introductions',
      difficulty: 'A1',
      order_index: 1,
      content: JSON.stringify({
        explanation: `Serbian greetings change based on the time of day and formality. "Zdravo" (ZDRAH-voh) is the universal informal hello. "Dobar dan" (DOH-bar dan) means "good day" and is polite in most situations.`,
        key_phrases: [
          { serbian: 'Zdravo', english: 'Hello (informal)', phonetic: 'ZDRAH-voh' },
          { serbian: 'Dobar dan', english: 'Good day / Good afternoon', phonetic: 'DOH-bar dan' },
          { serbian: 'Dobro jutro', english: 'Good morning', phonetic: 'DOH-broh YOO-troh' },
          { serbian: 'Dobro veče', english: 'Good evening', phonetic: 'DOH-broh VEH-cheh' },
          { serbian: 'Laku noć', english: 'Good night', phonetic: 'LAH-koo noch' },
          { serbian: 'Doviđenja', english: 'Goodbye (formal)', phonetic: 'doh-vee-JEH-nyah' },
          { serbian: 'Ćao', english: 'Hi / Bye (informal)', phonetic: 'chow' },
          { serbian: 'Kako si?', english: 'How are you? (informal)', phonetic: 'KAH-koh see' },
          { serbian: 'Kako ste?', english: 'How are you? (formal)', phonetic: 'KAH-koh steh' },
          { serbian: 'Dobro, hvala.', english: 'Fine, thank you.', phonetic: 'DOH-broh HVAH-lah' },
          { serbian: 'Ja sam [ime].', english: 'I am [name].', phonetic: 'yah sahm' },
          { serbian: 'Kako se zoveš?', english: 'What is your name? (informal)', phonetic: 'KAH-koh seh ZOH-vesh' }
        ],
        notes: 'Serbian has formal (Vi) and informal (ti) address. Use formal with strangers, elders, and in professional settings. Informal with friends and children.'
      })
    },
    {
      topic: 'noun_gender',
      title: 'Noun Gender: Masculine, Feminine & Neuter',
      difficulty: 'A1',
      order_index: 2,
      content: JSON.stringify({
        explanation: `Every Serbian noun has a grammatical gender: masculine, feminine, or neuter. The gender usually follows a pattern based on the noun's ending.`,
        rules: [
          { gender: 'Masculine', rule: 'Most nouns ending in a consonant', examples: ['brat (brother)', 'grad (city)', 'sto (table)'] },
          { gender: 'Feminine', rule: 'Most nouns ending in -a', examples: ['žena (woman)', 'majka (mother)', 'knjiga (book)'] },
          { gender: 'Neuter', rule: 'Nouns ending in -o or -e', examples: ['dete (child)', 'mleko (milk)', 'ime (name)'] }
        ],
        key_phrases: [
          { serbian: 'brat (m)', english: 'brother', phonetic: 'braht' },
          { serbian: 'sestra (f)', english: 'sister', phonetic: 'SEH-strah' },
          { serbian: 'dete (n)', english: 'child', phonetic: 'DEH-teh' }
        ],
        notes: 'Gender matters because adjectives must agree with the nouns they describe. This is called gender agreement and we will cover it in later lessons.'
      })
    },
    {
      topic: 'verb_biti',
      title: 'The Verb "Biti" (To Be)',
      difficulty: 'A1',
      order_index: 3,
      content: JSON.stringify({
        explanation: `"Biti" (to be) is the most important verb in Serbian. It is irregular, so you need to memorize its forms. It is used to describe states, identities, and with adjectives.`,
        table: {
          headers: ['Pronoun', 'Serbian', 'English', 'Phonetic'],
          rows: [
            ['ja', 'jesam / sam', 'I am', 'YEH-sahm / sahm'],
            ['ti', 'jesi / si', 'you are (informal)', 'YEH-see / see'],
            ['on/ona/ono', 'jeste / je', 'he/she/it is', 'YEH-steh / yeh'],
            ['mi', 'jesmo / smo', 'we are', 'YEH-smoh / smoh'],
            ['vi', 'jeste / ste', 'you are (pl/formal)', 'YEH-steh / steh'],
            ['oni', 'jesu / su', 'they are', 'YEH-soo / soo']
          ]
        },
        key_phrases: [
          { serbian: 'Ja sam student.', english: 'I am a student.', phonetic: 'yah sahm STOO-dent' },
          { serbian: 'Ona je lepa.', english: 'She is beautiful.', phonetic: 'OH-nah yeh LEH-pah' },
          { serbian: 'Mi smo Srbi.', english: 'We are Serbs.', phonetic: 'mee smoh SRBEE' }
        ],
        notes: 'The short forms (sam, si, je, smo, ste, su) are used in everyday speech. The long forms (jesam, jesi...) are used for emphasis.'
      })
    },
    {
      topic: 'numbers',
      title: 'Numbers 1–20',
      difficulty: 'A1',
      order_index: 4,
      content: JSON.stringify({
        explanation: `Serbian numbers 1–4 change form based on gender, but 5 and above stay the same. For now, learn the basic forms.`,
        table: {
          headers: ['Number', 'Serbian', 'Phonetic'],
          rows: [
            ['1', 'jedan (m) / jedna (f) / jedno (n)', 'YEH-dan / YEH-dnah / YEH-dnoh'],
            ['2', 'dva (m/n) / dve (f)', 'dvah / dveh'],
            ['3', 'tri', 'tree'],
            ['4', 'četiri', 'CHEH-tee-ree'],
            ['5', 'pet', 'peht'],
            ['6', 'šest', 'shest'],
            ['7', 'sedam', 'SEH-dahm'],
            ['8', 'osam', 'OH-sahm'],
            ['9', 'devet', 'DEH-veht'],
            ['10', 'deset', 'DEH-seht'],
            ['11', 'jedanaest', 'yeh-DAH-nah-est'],
            ['12', 'dvanaest', 'DVAH-nah-est'],
            ['15', 'petnaest', 'PEHT-nah-est'],
            ['20', 'dvadeset', 'DVAH-deh-set']
          ]
        },
        key_phrases: [
          { serbian: 'Imam pet jabuka.', english: 'I have five apples.', phonetic: 'EE-mahm peht YAH-boo-kah' },
          { serbian: 'Koliko košta?', english: 'How much does it cost?', phonetic: 'KOH-lee-koh KOSH-tah' },
          { serbian: 'Deset evra.', english: 'Ten euros.', phonetic: 'DEH-seht EH-vrah' }
        ],
        notes: 'After numbers 2, 3, 4: use genitive singular. After 5+: use genitive plural. We will cover cases in a later lesson — for now, just learn the number words!'
      })
    },
    {
      topic: 'nominative_case',
      title: 'The Nominative Case (Subject)',
      difficulty: 'A1',
      order_index: 5,
      content: JSON.stringify({
        explanation: `Serbian has 7 noun cases — different endings that show a noun's role in a sentence. The Nominative is the simplest: it is the base form used for the subject of a sentence (who or what is doing the action).`,
        rules: [
          { label: 'Nominative singular (masculine)', example: 'Brat je ovde. (The brother is here.)' },
          { label: 'Nominative singular (feminine)', example: 'Sestra je kod kuće. (The sister is at home.)' },
          { label: 'Nominative singular (neuter)', example: 'Dete spava. (The child is sleeping.)' }
        ],
        key_phrases: [
          { serbian: 'Pas trči.', english: 'The dog is running.', phonetic: 'pahs TRR-chee' },
          { serbian: 'Žena čita.', english: 'The woman is reading.', phonetic: 'ZHEH-nah CHEE-tah' },
          { serbian: 'Brat jede.', english: 'The brother is eating.', phonetic: 'braht YEH-deh' }
        ],
        notes: 'In Serbian, there is no article ("a", "the") — context tells you which is meant. The nominative is the form you will find in dictionaries.'
      })
    },

    // ── A1 Lessons 6–9 ──────────────────────────────────────────────────────
    {
      topic: 'questions',
      title: 'Forming Questions',
      difficulty: 'A1',
      order_index: 6,
      content: JSON.stringify({
        explanation: `Serbian uses question words (upitne reči) to ask for information, or simply raises the intonation of a statement to make it a yes/no question. There is no inversion of subject and verb like in English.`,
        table: {
          headers: ['Question word', 'Serbian', 'Phonetic', 'Example'],
          rows: [
            ['What?', 'Šta?', 'shtah', 'Šta jedeš? (What are you eating?)'],
            ['Who?', 'Ko?', 'koh', 'Ko si ti? (Who are you?)'],
            ['Where?', 'Gde?', 'gdeh', 'Gde živiš? (Where do you live?)'],
            ['When?', 'Kada?', 'KAH-dah', 'Kada ideš? (When are you going?)'],
            ['How?', 'Kako?', 'KAH-koh', 'Kako si? (How are you?)'],
            ['Why?', 'Zašto?', 'ZAH-shtoh', 'Zašto? (Why?)'],
            ['How much/many?', 'Koliko?', 'KOH-lee-koh', 'Koliko košta? (How much does it cost?)'],
            ['Which?', 'Koji/Koja/Koje?', 'KOH-yee', 'Koji autobus? (Which bus?)']
          ]
        },
        key_phrases: [
          { serbian: 'Da li govoriš engleski?', english: 'Do you speak English? (yes/no question)', phonetic: 'dah lee goh-VOH-reesh' },
          { serbian: 'Gde je toalet?', english: 'Where is the toilet?', phonetic: 'gdeh yeh toh-ah-LET' },
          { serbian: 'Šta znači ovo?', english: 'What does this mean?', phonetic: 'shtah ZNAH-chee OH-voh' },
          { serbian: 'Koliko ima sati?', english: 'What time is it?', phonetic: 'KOH-lee-koh EE-mah SAH-tee' }
        ],
        notes: '"Da li..." at the start of a sentence turns any statement into a yes/no question. For example: "Govoriš srpski." → "Da li govoriš srpski?" You can also just raise your voice at the end: "Govoriš srpski?"'
      })
    },
    {
      topic: 'negation',
      title: 'Negation: "Ne", "Nije", "Nema"',
      difficulty: 'A1',
      order_index: 7,
      content: JSON.stringify({
        explanation: `To make a sentence negative in Serbian, you add "ne" before the verb. The verb "biti" (to be) has a special negative form "nije", and "imati" (to have) uses "nema" for negation in many contexts.`,
        rules: [
          { label: 'ne + verb', example: 'Ne govorim srpski. (I don\'t speak Serbian.)' },
          { label: 'nije (negative of biti)', example: 'Ona nije kod kuće. (She is not at home.)' },
          { label: 'nema (there is no / has no)', example: 'Nema hleba. (There is no bread.)' },
          { label: 'nisam (I am not)', example: 'Nisam umoran. (I am not tired.)' }
        ],
        table: {
          headers: ['Positive (biti)', 'Negative (biti)', 'Example'],
          rows: [
            ['ja jesam / sam', 'ja nisam', 'Nisam student. (I am not a student.)'],
            ['ti jesi / si', 'ti nisi', 'Nisi u redu. (You are not okay.)'],
            ['on/ona jeste / je', 'on/ona nije', 'Nije hladno. (It is not cold.)'],
            ['mi jesmo / smo', 'mi nismo', 'Nismo kasno. (We are not late.)'],
            ['vi jeste / ste', 'vi niste', 'Niste u pravu. (You are not right.)'],
            ['oni jesu / su', 'oni nisu', 'Nisu ovde. (They are not here.)']
          ]
        },
        key_phrases: [
          { serbian: 'Ne razumem.', english: 'I don\'t understand.', phonetic: 'neh rah-zoo-MEM' },
          { serbian: 'Ne znam.', english: 'I don\'t know.', phonetic: 'neh znahm' },
          { serbian: 'Nije tačno.', english: 'That is not correct.', phonetic: 'NEE-yeh TACH-noh' },
          { serbian: 'Nema problema!', english: 'No problem!', phonetic: 'NEH-mah proh-BLEH-mah' }
        ],
        notes: 'In Serbian, double negatives are grammatically correct and required! "Nikad ne govorim srpski" = "I never speak Serbian" (literally: "Never not speak Serbian"). Never drop the "ne" when using negative pronouns like nikad (never), niko (nobody), ništa (nothing).'
      })
    },
    {
      topic: 'present_tense_ati',
      title: 'Present Tense: -ati Verbs',
      difficulty: 'A1',
      order_index: 8,
      content: JSON.stringify({
        explanation: `Most Serbian verbs follow regular conjugation patterns. Verbs ending in -ati in the infinitive (dictionary form) drop the -ati and add personal endings. This is one of the most common verb classes.`,
        table: {
          headers: ['Person', 'Ending', 'govoriti→govor-', 'čitati→čit-', 'English'],
          rows: [
            ['ja (I)', '-am', 'govorim*', 'čitam', 'I speak / I read'],
            ['ti (you)', '-aš', 'govoriš*', 'čitaš', 'you speak / you read'],
            ['on/ona (he/she)', '-a', 'govori*', 'čita', 'he/she speaks / reads'],
            ['mi (we)', '-amo', 'govorimo*', 'čitamo', 'we speak / we read'],
            ['vi (you pl)', '-ate', 'govorite*', 'čitate', 'you speak / you read'],
            ['oni (they)', '-aju', 'govore*', 'čitaju', 'they speak / they read']
          ]
        },
        key_phrases: [
          { serbian: 'Govorim srpski.', english: 'I speak Serbian.', phonetic: 'GOH-voh-reem SRPS-kee' },
          { serbian: 'Čitam knjigu.', english: 'I am reading a book.', phonetic: 'CHEE-tahm KNYEE-goo' },
          { serbian: 'Ona sluša muziku.', english: 'She is listening to music.', phonetic: 'OH-nah SLOO-shah MOO-zee-koo' },
          { serbian: 'Gde stanujete?', english: 'Where do you live?', phonetic: 'gdeh stah-NOO-yeh-teh' }
        ],
        notes: '* Note: "govoriti" is actually an -iti verb (see Lesson 9). Common -ati verbs include: čitati (read), gledati (watch), slušati (listen), stanuvati (live), kupovati (buy), raditi* (work). Serbian verbs express ongoing action and habitual action with the same form — context tells you which is meant.'
      })
    },
    {
      topic: 'present_tense_iti',
      title: 'Present Tense: -iti and -eti Verbs',
      difficulty: 'A1',
      order_index: 9,
      content: JSON.stringify({
        explanation: `Verbs ending in -iti or -eti in the infinitive follow a slightly different pattern. These include many very common verbs like govoriti (speak), videti (see), voleti (love), and raditi (work).`,
        table: {
          headers: ['Person', 'Ending', 'govoriti→govor-', 'videti→vid-', 'English'],
          rows: [
            ['ja', '-im', 'govorim', 'vidim', 'I speak / I see'],
            ['ti', '-iš', 'govoriš', 'vidiš', 'you speak / you see'],
            ['on/ona', '-i', 'govori', 'vidi', 'he/she speaks / sees'],
            ['mi', '-imo', 'govorimo', 'vidimo', 'we speak / we see'],
            ['vi', '-ite', 'govorite', 'vidite', 'you speak / you see'],
            ['oni', '-e', 'govore', 'vide', 'they speak / they see']
          ]
        },
        key_phrases: [
          { serbian: 'Volim srpski jezik.', english: 'I love the Serbian language.', phonetic: 'VOH-leem SRPS-kee YEH-zeek' },
          { serbian: 'Radiš u gradu?', english: 'Do you work in the city?', phonetic: 'RAH-deesh oo GRAH-doo' },
          { serbian: 'Vidim te!', english: 'I see you!', phonetic: 'VEE-deem teh' },
          { serbian: 'Ne razumem dobro.', english: 'I don\'t understand well.', phonetic: 'neh rah-ZOO-mem DOH-broh' }
        ],
        notes: 'Key -iti/-eti verbs to memorize: govoriti (speak), videti (see), voleti (love/like), raditi (work), živeti (live), slušati (listen — -ati), učiti (learn), sedeti (sit), stajati (stand). With practice, the patterns become automatic!'
      })
    },
    {
      topic: 'adjective_agreement',
      title: 'Adjective Gender Agreement',
      difficulty: 'A1',
      order_index: 10,
      content: JSON.stringify({
        explanation: `In Serbian, adjectives must match the gender and number of the noun they describe. This means the same adjective has different forms depending on whether the noun is masculine, feminine, or neuter.`,
        table: {
          headers: ['Gender', 'Ending', 'dobar (good)', 'lep (beautiful)', 'nov (new)', 'Example'],
          rows: [
            ['Masculine', '-(consonant)', 'dobar', 'lep', 'nov', 'dobar dan (good day)'],
            ['Feminine', '-a', 'dobra', 'lepa', 'nova', 'dobra knjiga (good book)'],
            ['Neuter', '-o / -e', 'dobro', 'lepo', 'novo', 'dobro dete (good child)'],
            ['Plural (m)', '-i', 'dobri', 'lepi', 'novi', 'dobri ljudi (good people)'],
            ['Plural (f)', '-e', 'dobre', 'lepe', 'nove', 'dobre knjige (good books)'],
            ['Plural (n)', '-a', 'dobra', 'lepa', 'nova', 'dobra deca (good children)']
          ]
        },
        key_phrases: [
          { serbian: 'Lep grad.', english: 'Beautiful city. (m)', phonetic: 'lehp grahd' },
          { serbian: 'Lepa žena.', english: 'Beautiful woman. (f)', phonetic: 'LEH-pah ZHEH-nah' },
          { serbian: 'Lepo dete.', english: 'Beautiful child. (n)', phonetic: 'LEH-poh DEH-teh' },
          { serbian: 'Novi telefon.', english: 'New phone. (m)', phonetic: 'NOH-vee teh-leh-FON' },
          { serbian: 'Hladna voda.', english: 'Cold water. (f)', phonetic: 'HLAD-nah VOH-dah' }
        ],
        notes: 'A useful trick: if the noun ends in -a it\'s usually feminine → adjective ends in -a. If it ends in -o/-e it\'s neuter → adjective ends in -o. If it ends in a consonant it\'s usually masculine → adjective has no vowel ending. This rule has exceptions, but it works most of the time!'
      })
    },

    // ── A2 Lessons 11–12 ────────────────────────────────────────────────────
    {
      topic: 'accusative_case',
      title: 'The Accusative Case (Direct Object)',
      difficulty: 'A2',
      order_index: 11,
      content: JSON.stringify({
        explanation: `The Accusative case is used for the direct object of a verb — the thing being acted upon. It answers "what?" or "whom?". Masculine animate nouns (people, animals) change their ending; others stay the same as nominative.`,
        rules: [
          { label: 'Masculine animate (people/animals): add -a', example: 'Vidim brata. (I see the brother.) — brat → brata' },
          { label: 'Masculine inanimate: same as nominative', example: 'Čitam roman. (I read a novel.) — roman stays roman' },
          { label: 'Feminine: -a → -u', example: 'Volim majku. (I love my mother.) — majka → majku' },
          { label: 'Neuter: same as nominative', example: 'Vidim dete. (I see the child.) — dete stays dete' }
        ],
        table: {
          headers: ['Gender', 'Nominative', 'Accusative', 'Example'],
          rows: [
            ['Masc. animate', 'brat', 'brata', 'Vidim brata.'],
            ['Masc. animate', 'čovek (man)', 'čoveka', 'Pitam čoveka.'],
            ['Masc. inanimate', 'grad', 'grad', 'Volim grad.'],
            ['Feminine', 'sestra', 'sestru', 'Zovem sestru.'],
            ['Feminine', 'knjiga', 'knjigu', 'Čitam knjigu.'],
            ['Neuter', 'dete', 'dete', 'Vidim dete.']
          ]
        },
        key_phrases: [
          { serbian: 'Volim kafu.', english: 'I love coffee.', phonetic: 'VOH-leem KAH-foo' },
          { serbian: 'Gledam film.', english: 'I am watching a film.', phonetic: 'GLEH-dahm feelm' },
          { serbian: 'Pitam nastavnicu.', english: 'I am asking the teacher (f).', phonetic: 'PEE-tahm nah-STAV-nee-tsoo' },
          { serbian: 'Kupujem hleb.', english: 'I am buying bread.', phonetic: 'KOO-poo-yem hleb' }
        ],
        notes: 'Verbs that take the accusative (direct object): voleti (love), videti (see), čuti (hear), imati (have), čitati (read), gledati (watch), kupiti (buy), jesti (eat), piti (drink), pitati (ask), zvati (call). These are the most common verbs, so you\'ll use accusative constantly!'
      })
    },
    {
      topic: 'past_tense',
      title: 'Past Tense (Perfekat)',
      difficulty: 'A2',
      order_index: 12,
      content: JSON.stringify({
        explanation: `The most common past tense in Serbian is the "perfekat" (perfect tense). It is formed with two parts: the short form of "biti" (to be) + the past verbal adjective (which changes for gender). This is the tense you will use in everyday conversation.`,
        rules: [
          { label: 'Step 1: Take the infinitive', example: 'govoriti, raditi, videti, ići' },
          { label: 'Step 2: Replace -ti with -o (m) / -la (f) / -lo (n)', example: 'govor-io (m), govor-ila (f), govor-ilo (n)' },
          { label: 'Step 3: Add the short form of biti', example: 'Ja sam govorio. (I spoke. [m]) / Ja sam govorila. (I spoke. [f])' }
        ],
        table: {
          headers: ['Subject', 'Biti (short)', 'Masc. form', 'Fem. form', 'English'],
          rows: [
            ['ja', 'sam', 'radio sam / sam radio', 'radila sam / sam radila', 'I worked'],
            ['ti', 'si', 'radio si / si radio', 'radila si', 'you worked'],
            ['on', 'je', 'radio je / radio je*', '—', 'he worked'],
            ['ona', 'je', '—', 'radila je', 'she worked'],
            ['mi', 'smo', 'radili smo', 'radile smo', 'we worked'],
            ['vi', 'ste', 'radili ste', 'radile ste', 'you worked'],
            ['oni', 'su', 'radili su', 'radile su', 'they worked']
          ]
        },
        key_phrases: [
          { serbian: 'Juče sam radio.', english: 'Yesterday I worked. (speaker is male)', phonetic: 'YOO-cheh sahm RAH-dyoh' },
          { serbian: 'Juče sam radila.', english: 'Yesterday I worked. (speaker is female)', phonetic: 'YOO-cheh sahm RAH-dee-lah' },
          { serbian: 'Jela sam kafu.', english: 'I drank coffee. (f)', phonetic: 'YEH-lah sahm KAH-foo' },
          { serbian: 'Gde si bio?', english: 'Where were you? (to a male)', phonetic: 'gdeh see BEE-oh' },
          { serbian: 'Nisam razumeo.', english: 'I didn\'t understand. (m)', phonetic: 'NEE-sahm rah-zoo-MEH-oh' }
        ],
        notes: '* When "je" (3rd person singular) comes at the end or is emphasized, it keeps its long form: "Bio je." (He was.) When "je" follows another word, it can go second: "On je bio." The order is flexible! The adjective form must match the SUBJECT\'s gender, not the object\'s.'
      })
    }
  ];

  // Upsert by topic — safe to run on existing DB
  const upsert = db.prepare(`
    INSERT INTO grammar_lessons (topic, title, content, difficulty, order_index)
    VALUES ($topic, $title, $content, $difficulty, $order_index)
    ON CONFLICT(topic) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      difficulty = excluded.difficulty,
      order_index = excluded.order_index
  `);

  db.exec('BEGIN');
  try {
    for (const l of lessons) {
      upsert.run({ $topic: l.topic, $title: l.title, $content: l.content, $difficulty: l.difficulty, $order_index: l.order_index });
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  // Create blank progress rows for any lesson that doesn't have one
  const lessonRows = db.prepare('SELECT id FROM grammar_lessons').all();
  const insertProgress = db.prepare('INSERT OR IGNORE INTO grammar_progress (lesson_id) VALUES ($id)');
  db.exec('BEGIN');
  try {
    for (const l of lessonRows) insertProgress.run({ $id: l.id });
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const count = db.prepare('SELECT COUNT(*) as c FROM grammar_lessons').get().c;
  console.log(`Grammar lessons ready: ${count} total.`);
}

// Call this whenever a learning activity happens (vocab review, grammar, etc.)
// Handles streak increment, reset, and last_activity update atomically.
function recordActivity() {
  const db = getDb();
  const today = new Date().toISOString().split('T')[0];
  const row = db.prepare('SELECT streak, last_activity FROM user_stats WHERE id = 1').get();
  if (!row) return;

  if (row.last_activity === today) return; // already recorded today

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];

  const newStreak = row.last_activity === yesterdayStr ? (row.streak || 0) + 1 : 1;
  db.prepare('UPDATE user_stats SET streak = $s, last_activity = $d WHERE id = 1')
    .run({ $s: newStreak, $d: today });
}

module.exports = { initDb, getDb, recordActivity };
