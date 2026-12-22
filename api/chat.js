// Vercel Serverless Function: /api/chat
// Keeps your GEMINI_API_KEY 100% hidden on the server while giving students live AI answers.

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY environment variable is not configured on Vercel.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const prompt = String(body.prompt || '').trim().slice(0, 2000);
    const context = String(body.context || '').trim().slice(0, 2000);

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }

    const systemInstruction =
      'You are CampusAI, a friendly, sharp, concise AI assistant built into the CampusPulse student website. ' +
      'Answer doubts about the website features (using the live student context provided) OR any academic/study/career doubt clearly. ' +
      'Keep answers crisp, easy to read on mobile, and practical. Reply in the same language the student uses (English or Hinglish).';

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: `Live Student Context: ${context}\n\nStudent Question: ${prompt}` }]
          }
        ],
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 600
        }
      })
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return res.status(502).json({ error: 'Gemini API request failed', details: errText.slice(0, 300) });
    }

    const data = await upstream.json();
    const reply =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map((p) => p.text || '').join('').trim();

    return res.status(200).json({
      reply: reply || 'Sorry, I could not generate an answer right now. Please try rephrasing your question.'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error', message: err.message });
  }
};
