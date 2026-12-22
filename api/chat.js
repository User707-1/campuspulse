// Vercel Serverless Function: /api/chat
// Supports AIzaSy... and AQ... keys across Gemini Developer API & Vertex AI Express.

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (req.method === 'GET') {
    return res.status(200).json({
      status: 'ok',
      hasKey: Boolean(apiKey),
      keyPrefix: apiKey ? apiKey.slice(0, 3) : 'none'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const prompt = String(body.prompt || '').trim().slice(0, 2000);
    const context = String(body.context || '').trim().slice(0, 2000);
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

    if (!prompt) return res.status(400).json({ error: 'Prompt is required.' });

    const systemPrompt =
      'You are CampusAI, a friendly, smart, conversational AI assistant built into the CampusPulse student website. ' +
      'Answer any question naturally — whether it is casual chat, doubts about the website (using the live student context below), or any study/exam/coding/career doubt. ' +
      'Keep answers clear, concise, and helpful. Match the user language (English or Hinglish).\n' +
      `Live Student Context: ${context}`;

    // Build universal contents array compatible with ALL Gemini & Vertex Express REST endpoints
    const contents = [
      { role: 'user', parts: [{ text: systemPrompt }] },
      { role: 'model', parts: [{ text: 'Understood! I am CampusAI, ready to help.' }] }
    ];

    for (const msg of history) {
      if (msg && msg.text) {
        contents.push({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: String(msg.text).slice(0, 1000) }]
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });

    const payload = {
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 700 }
    };

    const endpoints = [
      {
        name: 'gemini-3.5-flash-lite (AI Studio)',
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }
      },
      {
        name: 'gemini-3.5-flash (AI Studio)',
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }
      },
      {
        name: 'gemini-2.5-flash (AI Studio)',
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }
      }
    ];

    if (apiKey.startsWith('AQ.')) {
      endpoints.push(
        {
          name: 'gemini-2.5-flash (Vertex Express v1)',
          url: `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          headers: { 'Content-Type': 'application/json' }
        },
        {
          name: 'gemini-2.0-flash (Vertex Express v1)',
          url: `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          headers: { 'Content-Type': 'application/json' }
        }
      );
    }

    const errors = [];
    for (const ep of endpoints) {
      try {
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
            return res.status(200).json({ reply, provider: ep.name });
          }
        } else {
          const txt = await upstream.text();
          let msg = txt.slice(0, 180);
          try {
            const j = JSON.parse(txt);
            if (j && j.error && j.error.message) msg = j.error.message;
          } catch (e) {}
          errors.push(`${ep.name}: HTTP ${upstream.status} - ${msg}`);
        }
      } catch (e) {
        errors.push(`${ep.name}: ${e.message}`);
      }
    }

    return res.status(502).json({
      error: 'All Gemini endpoints rejected the API key.',
      details: errors[0] || 'Unknown error'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error', details: err.message });
  }
};
