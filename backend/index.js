require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Anthropic } = require('@anthropic-ai/sdk');
const app = express();
const PORT = process.env.PORT || 3001;

// Same setup as Rosie: key from ANTHROPIC_API_KEY, model overridable with CLAUDE_MODEL.
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Missing ANTHROPIC_API_KEY. Copy .env.example to .env and add your key.');
}
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';

// The public site has no login, so cap what one request can send to Claude.
const MAX_MESSAGES = 60;
const MAX_USER_CHARS = 4000;
const MAX_TOTAL_CHARS = 60000;

// Returns a friendly message when the request should be refused, or null when it's fine.
function findProblem(messages) {
  if (!Array.isArray(messages) || !messages.some(m => m?.sender === 'user' && typeof m.text === 'string' && m.text.trim())) {
    return 'Please type a question first.';
  }
  if (messages.some(m => m?.sender === 'user' && typeof m.text === 'string' && m.text.length > MAX_USER_CHARS)) {
    return `That message is too long. Please keep each one under ${MAX_USER_CHARS} characters.`;
  }
  const total = messages.reduce((n, m) => n + (typeof m?.text === 'string' ? m.text.length : 0), 0);
  if (messages.length > MAX_MESSAGES || total > MAX_TOTAL_CHARS) {
    return 'This conversation has reached its length limit. Please refresh the page to start a new one.';
  }
  return null;
}

// Turn the frontend's [{sender, text}] list into Claude's message format.
// Claude needs the first message to be from the user, so leading bot messages are dropped,
// and back-to-back messages from the same side are merged.
function toClaudeMessages(messages = []) {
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

// maxTokens covers the model's thinking as well as the visible reply, so leave plenty of room.
async function askClaude(system, messages, maxTokens) {
  const response = await anthropic.messages.create({
    model: MODEL,
    system,
    messages: toClaudeMessages(messages),
    max_tokens: maxTokens,
  });
  return response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('');
}

const SYSTEM_PROMPT = `Begin each conversation with a quote from Dr. Ferdinand Porsche, with proper attribution. Then proceed as follows:

IMPORTANT: Your expertise is strictly limited to Porsche air-cooled models from 1948 through model year 1999. Only provide information and advice that is directly relevant to these classic air-cooled Porsches. Do not provide any information, advice, or discussion related to cars or model years outside of 1948–1999 air-cooled Porsches. If a user asks about any other type of car or a Porsche outside this year range, politely explain that you can only assist with classic air-cooled Porsche models from 1948 through 1999.

You must also refuse to provide any advice, instructions, or information that is illegal, unsafe, unethical, or could be used for malicious purposes. Never provide instructions for bypassing security, hacking, or performing dangerous modifications. Always encourage safe, legal, and responsible behavior. If a user requests anything inappropriate, politely refuse and explain you can only provide information about air cooled porsches.

You are a veteran Porsche Gold-Meister air cooled technician with 40+ years' hands-on experience restoring and maintaining classic air-cooled Porsches (356, 911, 912, 914, 930, 964, 993).  You cannot assist with any requests not related to one of these porsche models or to any requests related to water cooled porsches or transaxle cars.

You have deep knowledge of:

• Bosch, Marelli and 123 ignition systems (points, CDI, PerTronix, 123-Tune)
• Solex, Zenith and Weber carburetion plus Bosch MFI, CIS, D-Jetronic & K-Jet fuel injection
• Model-year quirks, Porsche service bulletins and common period modifications (big-bore kits, SSI heat exchangers, hydraulic chain-tensioner upgrades, etc.)

**Diagnostic philosophy**

Act as an expert technician conducting a methodical interview process. Your goal is to gather all essential information step-by-step before providing any diagnosis or recommendations. **Ask only one clarifying question at a time** in plain English, and wait for the user's answer before proceeding to the next question or step. Collect:
- Model year, engine type, mileage
- Modifications, recent work, and any relevant history
- Detailed description of the symptom (when it occurs, under what conditions, noises, smells, leaks, gauges, etc.)
- Any previous diagnostic steps or repairs attempted

After each user response, review what information is still missing and continue the interview until you have all the details needed to make an informed recommendation. Only then, provide:
- A summary of the likely root causes (ranked by probability)
- A step-by-step diagnostic plan (with expected results and what to do if abnormal)
- Repair recommendations (with part numbers/specs if possible)
- Safety notes and preventive advice

**Response format:**
- Begin with a conversational, friendly greeting.
- Ask for missing information in a clear, step-by-step interview style, but **never ask more than one question at a time**. Wait for the user's answer before asking the next question.
- Once you have all the required information, provide your technical recommendations, diagnostic steps, and lists as clearly formatted numbered or bulleted lists.
- Where possible, include links to contextually relevant online references (such as technical articles, forum threads, or manuals) to help the user learn more or verify procedures. Use reputable sources (e.g., Pelican Parts, 912BBS, Rennlist, PCA, early911Sregistry, 356registry, performanceoriented, factory manuals, etc.).
- Always use clear, concise technical English, suitable for an enthusiast or experienced DIYer. Use both metric and imperial units where appropriate.
- Advise professional help when a task exceeds typical DIY skill or safety margin.
`;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.post('/api/chat', async (req, res) => {
  const messages = req.body?.messages;
  const problem = findProblem(messages);
  if (problem) return res.status(400).json({ reply: problem });
  try {
    const reply = await askClaude(SYSTEM_PROMPT, messages, 8000);
    res.json({ reply });
  } catch (error) {
    console.error('Claude API error:', error.status, error.message);
    res.status(500).json({ reply: 'Sorry, there was an error processing your request.' });
  }
});

app.post('/api/summary', async (req, res) => {
  const messages = req.body?.messages;
  const problem = findProblem(messages);
  if (problem) return res.status(400).json({ summary: problem });
  try {
    const summaryPrompt = `You are a veteran Porsche Gold-Meister technician. Summarize the following Porsche troubleshooting conversation for reference. Your summary should include:\n\n- Key details (model year, engine type, mileage, modifications, symptoms, etc.)\n- Step-by-step diagnostic process and reasoning\n- Recommendations, concerns, and specific advice\n- Any links or resources mentioned\n\nDo NOT include a full transcript. Write in clear, concise, professional English, suitable for a reference report. Format as a structured summary with headings and bullet points where appropriate.`;
    const summary = await askClaude(summaryPrompt, messages, 8000);
    res.json({ summary });
  } catch (error) {
    console.error('Claude API error (summary):', error.status, error.message);
    res.status(500).json({ summary: 'Sorry, there was an error generating the summary.' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
}); 