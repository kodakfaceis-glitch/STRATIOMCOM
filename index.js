require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || './chat.db';

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((v) => v.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (!allowedOrigins.length || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  }
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows || []);
    });
  });
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeStatus(input) {
  if (input === 'in-progress') return 'in_progress';
  if (input === 'new' || input === 'in_progress' || input === 'closed') return input;
  return 'new';
}

async function initDb() {
  await run(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      session_id TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL,
      intent TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      comment TEXT NOT NULL,
      status TEXT NOT NULL
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      session_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      message_text TEXT NOT NULL
    )
  `);
}

function mapLeadRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    createdAt: row.created_at,
    sessionId: row.session_id,
    source: row.source,
    intent: row.intent,
    name: row.name,
    phone: row.phone,
    comment: row.comment,
    status: row.status
  };
}

function mapMessageRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    sessionId: row.session_id,
    sender: row.sender,
    messageText: row.message_text,
    createdAt: row.created_at,
    time: new Date(row.created_at).toLocaleString('ru-RU')
  };
}

async function addMessage(sessionId, sender, messageText) {
  if (!sessionId || !sender || !messageText) return;
  await run(
    `INSERT INTO messages (created_at, session_id, sender, message_text) VALUES (?, ?, ?, ?)`,
    [nowIso(), sessionId, sender, String(messageText)]
  );
}

async function createLeadFromWidget(lead, sessionId) {
  const existing = await get(`SELECT id FROM leads WHERE session_id = ?`, [sessionId]);
  if (existing) return existing.id;

  const createdAt = nowIso();
  const source = 'site_widget';
  const status = 'new';

  const result = await run(
    `INSERT INTO leads (created_at, session_id, source, intent, name, phone, comment, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [createdAt, sessionId, source, lead.intent || '', lead.name || '', lead.phone || '', lead.comment || '', status]
  );
  return result.lastID;
}

async function listLeads() {
  const rows = await all(
    `SELECT id, created_at, session_id, source, intent, name, phone, comment, status
     FROM leads ORDER BY datetime(created_at) DESC, id DESC`
  );
  return rows.map(mapLeadRow);
}

async function getLeadById(id) {
  const row = await get(
    `SELECT id, created_at, session_id, source, intent, name, phone, comment, status
     FROM leads WHERE id = ?`,
    [id]
  );
  return mapLeadRow(row);
}

async function updateLeadStatus(id, status) {
  const safeStatus = normalizeStatus(status);
  const result = await run(`UPDATE leads SET status = ? WHERE id = ?`, [safeStatus, id]);
  return result.changes;
}

async function getConversationMessages(sessionId) {
  const rows = await all(
    `SELECT id, created_at, session_id, sender, message_text
     FROM messages WHERE session_id = ? ORDER BY datetime(created_at) ASC, id ASC`,
    [sessionId]
  );
  return rows.map(mapMessageRow);
}

app.get('/api/health', async (req, res) => {
  try {
    await get(`SELECT 1 as ok`);
    res.json({ status: 'ok', timestamp: nowIso() });
  } catch (error) {
    res.status(500).json({ status: 'error', error: 'db_unavailable' });
  }
});

app.post('/api/chat/message', async (req, res) => {
  try {
    const { sessionId, state, lead, message } = req.body || {};

    if (!sessionId || !state || !lead || typeof message !== 'string') {
      return res.status(400).json({
        error: 'invalid_payload',
        details: 'sessionId, state, lead, message are required'
      });
    }

    const safeLead = {
      intent: (lead && lead.intent) || '',
      name: (lead && lead.name) || '',
      phone: (lead && lead.phone) || '',
      comment: (lead && lead.comment) || ''
    };

    await addMessage(sessionId, 'client', message);

    let reply = '';
    let nextState = state;
    let done = false;

    if (state === 'ASK_INTENT') {
      safeLead.intent = message;
      nextState = 'ASK_NAME';
      reply = 'Как вас зовут?';
    } else if (state === 'ASK_NAME') {
      safeLead.name = message;
      nextState = 'ASK_PHONE';
      reply = 'Оставьте, пожалуйста, номер телефона.';
    } else if (state === 'ASK_PHONE') {
      safeLead.phone = message;
      nextState = 'ASK_COMMENT';
      reply = 'Кратко опишите ваш запрос.';
    } else if (state === 'ASK_COMMENT') {
      safeLead.comment = message;
      nextState = 'DONE';
      reply = 'Спасибо, заявка принята.';
      done = true;
      await createLeadFromWidget(safeLead, sessionId);
    } else if (state === 'DONE') {
      reply = 'Заявка уже собрана.';
      nextState = 'DONE';
      done = true;
    } else {
      return res.status(400).json({
        error: 'invalid_state',
        details: 'state must be one of ASK_INTENT, ASK_NAME, ASK_PHONE, ASK_COMMENT, DONE'
      });
    }

    await addMessage(sessionId, 'system', reply);

    return res.json({
      reply,
      state: nextState,
      lead: safeLead,
      done
    });
  } catch (error) {
    console.error('Error in /api/chat/message:', error);
    return res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/api/admin/leads', async (req, res) => {
  try {
    const leads = await listLeads();
    res.json(leads);
  } catch (error) {
    console.error('Error in GET /api/admin/leads:', error);
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/api/admin/leads/:id', async (req, res) => {
  try {
    const lead = await getLeadById(req.params.id);
    if (!lead) return res.status(404).json({ error: 'not_found' });
    res.json(lead);
  } catch (error) {
    console.error('Error in GET /api/admin/leads/:id:', error);
    res.status(500).json({ error: 'internal_error' });
  }
});

app.patch('/api/admin/leads/:id/status', async (req, res) => {
  try {
    const status = normalizeStatus((req.body || {}).status);
    const changes = await updateLeadStatus(req.params.id, status);
    if (!changes) return res.status(404).json({ error: 'not_found' });
    res.json({ success: true, lead: { id: String(req.params.id), status } });
  } catch (error) {
    console.error('Error in PATCH /api/admin/leads/:id/status:', error);
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/api/admin/conversations/:sessionId/messages', async (req, res) => {
  try {
    const messages = await getConversationMessages(req.params.sessionId);
    res.json(messages);
  } catch (error) {
    console.error('Error in GET /api/admin/conversations/:sessionId/messages:', error);
    res.status(500).json({ error: 'internal_error' });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Backend running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize DB:', error);
    process.exit(1);
  });
