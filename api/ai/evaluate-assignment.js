// api/ai/evaluate-assignment.js
const MODELS = [
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
];

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return res.status(500).json({ error: 'Serverda GEMINI_API_KEY sozlanmagan' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { taskTitle, condition, givenData, expectedResult, rubric, maxScore = 100, studentAnswer } = body;

  if (!studentAnswer || !studentAnswer.trim()) {
    return res.status(400).json({ error: 'Talaba javobi bo‘sh bo‘lishi mumkin emas' });
  }

  const prompt = `
Sen PhysAI universitet fizika platformasining AI ekspert baholovchisisisan.
Talabaning amaliy topshiriqqa bergan javobini ustozning baholash mezoni asosida o'zbek tilida tahlil qil.

Topshiriq nomi: ${taskTitle || 'Amaliy masala'}
Shart: ${condition || ''}
Berilgan ma'lumotlar: ${givenData || ''}
Talab qilinadigan natija: ${expectedResult || ''}
Ustoz baholash mezoni: ${rubric || 'Formula to‘g‘riligi, birliklar va yakuniy hisob-kitob'}
Maksimal ball: ${maxScore}

Talabaning javobi:
"""
${studentAnswer}
"""

Javobni FAQAT toza JSON formatida qaytar (markdown belgilarsiz):
{
  "suggestedScore": 0,
  "errorsFound": ["Aniqlangan xato 1", "Aniqlangan xato 2"],
  "stepByStepSolution": "To'g'ri yechimga bosqichma-bosqich borish yo'li",
  "feedback": "Talaba uchun qisqa va tushunarli xulosa"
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
          contents: [{ parts: [{ text: prompt }] }]
        })
      });

      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok) {
        lastDetail = data?.error?.message || `HTTP ${apiRes.status}`;
        continue;
      }

      const rawText = (data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '').trim();
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);

      return res.status(200).json({
        suggestedScore: Math.min(Number(maxScore), Math.max(0, Number(parsed.suggestedScore || 0))),
        errorsFound: Array.isArray(parsed.errorsFound) ? parsed.errorsFound : [],
        stepByStepSolution: parsed.stepByStepSolution || '',
        feedback: parsed.feedback || '',
        model: modelName
      });
    } catch (err) {
      lastDetail = err?.message || String(err);
    }
  }

  return res.status(503).json({
    error: `AI tahlil xizmati vaqtincha band (${lastDetail || 'javob qaytmadi'})`
  });
};
