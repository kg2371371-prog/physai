const { GoogleGenerativeAI } = require('@google/generative-ai');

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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Serverda GEMINI_API_KEY sozlanmagan" });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const topic = (body.topic || 'Mexanika').toString().trim();
    const difficulty = (body.difficulty || 'Bakalavr').toString().trim();

    const genAI = new GoogleGenerativeAI(apiKey);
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

    let lastError = null;

    for (const modelName of MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const rawText = (response.text() || '').trim();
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
        lastError = err;
        console.error(`Generate Question (${modelName}) xatoligi:`, err?.message || err);
      }
    }

    console.error('Generate Question barcha modellarda xato berdi:', lastError?.message || lastError);
    return res.status(503).json({
      error: "Savol generatsiya qilishda vaqtincha xatolik. Qayta urinib ko‘ring."
    });
  } catch (err) {
    console.error('Generate Question umumiy xatolik:', err?.message || err);
    return res.status(500).json({ error: "Serverda kutilmagan xatolik yuz berdi" });
  }
};
