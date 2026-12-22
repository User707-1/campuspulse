// Vercel Serverless Function: /api/chat
// Supports live streaming chat/resume rewrites + structured JSON quiz generation using gemini-3.5-flash-lite.

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (req.method === 'GET') {
    return res.status(200).json({ status: 'ok', hasKey: Boolean(apiKey) });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const prompt = String(body.prompt || '').trim().slice(0, 2200);
    const context = String(body.context || '').trim().slice(0, 1500);
    const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const mode = String(body.mode || 'chat');
    const wantStream = body.stream !== false && mode !== 'quiz';

    if (!prompt) return res.status(400).json({ error: 'Prompt is required.' });

    const model = 'gemini-3.5-flash-lite';
    const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

    // MODE: QUIZ (returns structured JSON for Cheat Sheet, Flashcards & MCQs)
    if (mode === 'quiz') {
      const quizPrompt =
        'Convert the following student notes into a valid JSON object ONLY (no markdown fences) with two keys:\n' +
        '1. "items": array of 5 objects with {"term": "short concept name", "def": "clear 1-sentence explanation"}\n' +
        '2. "quiz": array of 4 MCQ objects with {"question": "...", "options": ["A", "B", "C", "D"], "answer": "exact matching option string"}\n\n' +
        `Notes:\n${prompt}`;

      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: quizPrompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1000, responseMimeType: 'application/json' }
          })
        }
      );
      if (!r.ok) return res.status(502).json({ error: 'Quiz generation failed' });
      const data = await r.json();
      const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      return res.status(200).json(parsed);
    }

    // MODE: CHAT / RESUME (Streaming)
    const systemPrompt =
      'You are CampusAI, a fast, friendly AI assistant inside the CampusPulse student website. ' +
      'Format answers cleanly with Markdown (bold, bullets, and fenced code blocks when sharing code). ' +
      'Keep answers crisp (2-6 short sentences unless asked for details). Match the student language (English or Hinglish).\n' +
      `Live Student Context: ${context}`;

    const contents = [
      { role: 'user', parts: [{ text: systemPrompt }] },
      { role: 'model', parts: [{ text: 'Got it! Ready to help fast.' }] }
    ];
    for (const msg of history) {
      if (msg && msg.text) {
        contents.push({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: String(msg.text).slice(0, 800) }]
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });

    const payloads = [
      { contents, generationConfig: { temperature: 0.6, maxOutputTokens: 550, thinkingConfig: { thinkingBudget: 0 } } },
      { contents, generationConfig: { temperature: 0.6, maxOutputTokens: 550 } }
    ];

    if (wantStream) {
      let upstream = null;
      let lastErr = '';
      for (const pl of payloads) {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
          { method: 'POST', headers, body: JSON.stringify(pl) }
        );
        if (r.ok && r.body) { upstream = r; break; }
        lastErr = `HTTP ${r.status}: ${(await r.text()).slice(0, 180)}`;
      }
      if (upstream) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('X-Accel-Buffering', 'no');
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(jsonStr);
              for (const p of (parsed?.candidates?.[0]?.content?.parts || [])) {
                if (p.text) res.write(p.text);
              }
            } catch (e) {}
          }
        }
        return res.end();
      }
      return res.status(502).json({ error: 'Gemini stream failed', details: lastErr });
    }

    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { method: 'POST', headers, body: JSON.stringify(payloads[1]) }
    );
    if (!r.ok) return res.status(502).json({ error: 'Gemini API failed', details: `HTTP ${r.status}` });
    const data = await r.json();
    const reply = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    return res.status(200).json({ reply: reply || 'Please try asking again!' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error', details: err.message });
  }
};
