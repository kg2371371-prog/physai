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

  const topic = (body.topic || 'Mexanika').toString().trim();
  const difficulty = (body.difficulty || 'Bakalavr').toString().trim();

  const prompt = `
O'zbek tilida fizika fanidan 1 ta test savoli tuz.
Mavzu: ${topic}
Daraja: ${difficulty}

Javobni FAQAT quyidagi toza JSON ko'rinishida qaytar (hech qanday qo'shimcha matn yoki markdown belgilarsiz):
{
  "question": "Savol matni",
  "options": {
    "A": "1-variant",
    "B": "2-variant",
    "C": "3-variant",
    "D": "4-variant"
  },
  "correct": "A",
  "explanation": "Qisqa yechim va izoh"
}
`.trim();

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
              parts: [{ text: prompt }]
            }
          ]
        })
      });

      const data = await apiRes.json().catch(() => ({}));

      if (!apiRes.ok) {
        lastDetail = data?.error?.message || `HTTP ${apiRes.status}`;
        console.error(`Generate Question (${modelName}) xatoligi:`, lastDetail);
        continue;
      }

      const rawText = (
        data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('') || ''
      ).trim();

      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);

      if (parsed && parsed.question && parsed.options && parsed.correct) {
        return res.status(200).json({
          question: parsed.question,
          options: parsed.options,
          correct: parsed.correct,
          explanation: parsed.explanation || '',
          model: modelName
        });
      }
    } catch (err) {
      lastDetail = err?.message || String(err);
      console.error(`Generate Question xatoligi (${modelName}):`, lastDetail);
    }
  }

  return res.status(503).json({
    error: `Savol generatsiya qilishda vaqtincha xatolik (${lastDetail || 'javob qaytmadi'}).`
  });
};
