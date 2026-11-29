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
    const userMessage = (body.message || body.question || body.prompt || '').toString().trim();

    if (!userMessage) {
      return res.status(400).json({ error: "Savol matni bo‘sh bo‘lishi mumkin emas" });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const systemPrompt =
      "Sen PhysAI — Urganch davlat pedagogika instituti talabalari uchun o‘zbek tilidagi fizika repetitorisan. " +
      "Savollarga aniq, tushunarli, bosqichma-bosqich, formulalar va qisqa misollar bilan o‘zbek tilida javob ber.";

    let lastError = null;

    for (const modelName of MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(`${systemPrompt}\n\nTalaba savoli: ${userMessage}`);
        const response = await result.response;
        const reply = (response.text() || '').trim();

        if (reply) {
          return res.status(200).json({
            reply,
            answer: reply,
            model: modelName
          });
        }
      } catch (err) {
        lastError = err;
        console.error(`Model (${modelName}) xatoligi:`, err?.message || err);
      }
    }

    console.error('Tutor API barcha modellarda xato berdi:', lastError?.message || lastError);
    return res.status(503).json({
      error: "AI repetitor hozir vaqtincha band. Bir necha soniyadan so‘ng qayta urinib ko‘ring."
    });
  } catch (err) {
    console.error('Tutor API umumiy xatolik:', err?.message || err);
    return res.status(500).json({ error: "Serverda kutilmagan xatolik yuz berdi" });
  }
};
