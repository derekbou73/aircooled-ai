import process from 'node:process';
import Anthropic from '@anthropic-ai/sdk';

// Shared by the Vercel functions in frontend/api and the local Express server in backend/.
// The key comes from ANTHROPIC_API_KEY; the model can be overridden with CLAUDE_MODEL.

// The public site has no login, so cap what one request can send to Claude.
const MAX_MESSAGES = 60;
const MAX_USER_CHARS = 4000;
const MAX_TOTAL_CHARS = 60000;

export class BadRequest extends Error {}

export function checkMessages(messages) {
  if (!Array.isArray(messages) || !messages.some(m => m?.sender === 'user' && typeof m.text === 'string' && m.text.trim())) {
    throw new BadRequest('Please type a question first.');
  }
  if (messages.some(m => m?.sender === 'user' && typeof m.text === 'string' && m.text.length > MAX_USER_CHARS)) {
    throw new BadRequest(`That message is too long. Please keep each one under ${MAX_USER_CHARS} characters.`);
  }
  const total = messages.reduce((n, m) => n + (typeof m?.text === 'string' ? m.text.length : 0), 0);
  if (messages.length > MAX_MESSAGES || total > MAX_TOTAL_CHARS) {
    throw new BadRequest('This conversation has reached its length limit. Please refresh the page to start a new one.');
  }
}

// Turn the frontend's [{sender, text}] list into Claude's message format.
// Claude needs the first message to be from the user, so leading bot messages are dropped,
// and back-to-back messages from the same side are merged.
function toClaudeMessages(messages) {
  const out = [];
  for (const msg of messages) {
    if (typeof msg?.text !== 'string' || msg.text.trim() === '') continue;
    if (msg.sender !== 'user' && msg.sender !== 'bot') continue;
    const role = msg.sender === 'user' ? 'user' : 'assistant';
    if (out.length === 0 && role !== 'user') continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += '\n\n' + msg.text;
    else out.push({ role, content: msg.text });
  }
  return out;
}

let client;

// maxTokens covers the model's thinking as well as the visible reply, so leave plenty of room.
async function askClaude(system, messages, maxTokens) {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const response = await client.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5',
    system,
    messages: toClaudeMessages(messages),
    max_tokens: maxTokens,
  });
  return response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('');
}

// Builds a (req, res) handler that works in both Vercel and Express.
// field is the JSON property the frontend reads: "reply" or "summary".
export function claudeHandler({ system, field, maxTokens, errorText }) {
  return async function handler(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ [field]: 'Method not allowed.' });
    }
    try {
      const messages = req.body?.messages;
      checkMessages(messages);
      res.status(200).json({ [field]: await askClaude(system, messages, maxTokens) });
    } catch (error) {
      if (error instanceof BadRequest) return res.status(400).json({ [field]: error.message });
      console.error(`Claude API error (${field}):`, error.status, error.message);
      res.status(500).json({ [field]: errorText });
    }
  };
}
