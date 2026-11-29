const MODELS = [
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
];

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: "Faqat POST so‘rov qabul qilinadi" });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(500).json({ error: "Serverda GEMINI_API_KEY sozlanmagan" });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ error: "Noto‘g‘ri JSON so‘rov yuborildi" });
  }

  const userMessage = (body.message || body.question || body.prompt || '').toString().trim();
  if (!userMessage) {
    return res.status(400).json({ error: "Savol matni bo‘sh bo‘lishi mumkin emas" });
  }

  const systemPrompt =
    "Sen PhysAI — Urganch davlat pedagogika instituti talabalari uchun o‘zbek tilidagi fizika repetitorisan. " +
    "Savollarga aniq, tushunarli, bosqichma-bosqich, formulalar va qisqa misollar bilan o‘zbek tilida javob ber.";

  let lastDetail = '';

  for (const modelName of MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: `${systemPrompt}\n\nTalaba savoli: ${userMessage}` }]
            }
          ]
        })
      });

      const data = await apiRes.json().catch(() => ({}));

      if (!apiRes.ok) {
        lastDetail = data?.error?.message || `HTTP ${apiRes.status}`;
        console.error(`Model (${modelName}) xatoligi:`, lastDetail);
        continue;
      }

      const reply = (
        data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('') || ''
      ).trim();

      if (reply) {
        return res.status(200).json({
          reply,
          answer: reply,
          model: modelName
        });
      }
    } catch (err) {
      lastDetail = err?.message || String(err);
      console.error(`Fetch xatoligi (${modelName}):`, lastDetail);
    }
  }

  return res.status(503).json({
    error: `AI repetitor hozir vaqtincha band (${lastDetail || 'javob qaytmadi'}).`
  });
};
