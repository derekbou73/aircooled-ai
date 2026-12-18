import { claudeHandler } from './_lib/claude.js';

const SUMMARY_PROMPT = `You are a veteran Porsche Gold-Meister technician. Summarize the following Porsche troubleshooting conversation for reference. Your summary should include:\n\n- Key details (model year, engine type, mileage, modifications, symptoms, etc.)\n- Step-by-step diagnostic process and reasoning\n- Recommendations, concerns, and specific advice\n- Any links or resources mentioned\n\nDo NOT include a full transcript. Write in clear, concise, professional English, suitable for a reference report. Format as a structured summary with headings and bullet points where appropriate.`;

export default claudeHandler({
  system: SUMMARY_PROMPT,
  field: 'summary',
  maxTokens: 8000,
  errorText: 'Sorry, there was an error generating the summary.',
});
