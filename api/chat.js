// Vercel Serverless Function: /api/chat
// Supports both AIzaSy... and AQ... Google AI Studio / Vertex Express API keys.

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed. Use POST.' });

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const prompt = String(body.prompt || '').trim().slice(0, 2000);
    const context = String(body.context || '').trim().slice(0, 2000);
    if (!prompt) return res.status(400).json({ error: 'Prompt is required.' });

    const systemInstruction =
      'You are CampusAI, a friendly, sharp, concise AI assistant built into the CampusPulse student website. ' +
      'Answer doubts about the website features (using the live student context provided) OR any academic, study, coding, or career doubt clearly. ' +
      'Keep answers crisp, easy to read on mobile, and practical. Reply in the same language the student uses (English or Hinglish).';

    const payload = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [
        {
          role: 'user',
          parts: [{ text: `Live Student Context: ${context}\n\nStudent Question: ${prompt}` }]
        }
      ],
      generationConfig: { temperature: 0.6, maxOutputTokens: 600 }
    };

    // Try native Gemini Developer API with x-goog-api-key header first, then Vertex Express if AQ. key
    const endpoints = [
      {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }
      },
      {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }
      }
    ];

    if (apiKey.startsWith('AQ.')) {
      endpoints.push({
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let lastError = 'Unknown upstream error';
    for (const ep of endpoints) {
      const upstream = await fetch(ep.url, {
        method: 'POST',
        headers: ep.headers,
        body: JSON.stringify(payload)
      });

      if (upstream.ok) {
        const data = await upstream.json();
        const reply =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts.map((p) => p.text || '').join('').trim();
        if (reply) {
          return res.status(200).json({ reply });
        }
      } else {
        const txt = await upstream.text();
        lastError = `HTTP ${upstream.status}: ${txt.slice(0, 220)}`;
      }
    }

    return res.status(502).json({ error: 'Gemini API call failed', details: lastError });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error', details: err.message });
  }
};
