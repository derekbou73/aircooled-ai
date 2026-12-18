// Local development server. It runs the same handlers that Vercel runs on the public site
// (frontend/api), so run `npm install` in frontend/ as well as here.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3001;

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Missing ANTHROPIC_API_KEY. Copy .env.example to .env and add your key.');
}

app.use(cors());
app.use(express.json({ limit: '1mb' }));

async function start() {
  const { default: chat } = await import('../frontend/api/chat.js');
  const { default: summary } = await import('../frontend/api/summary.js');
  app.post('/api/chat', chat);
  app.post('/api/summary', summary);
  app.listen(PORT, () => {
    console.log(`Backend listening on http://localhost:${PORT}`);
  });
}

start();
