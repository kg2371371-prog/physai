export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Serverda GEMINI_API_KEY sozlanmagan' });
  }

  const { topic = 'Mexanika', difficulty = 'Bakalavr' } = req.body || {};

  const prompt =
    `O‘zbek tilida fizika fanidan bitta test savoli tuz. Bo‘lim: ${topic}. Daraja: ${difficulty}. ` +
    `Faqat quyidagi JSON ko‘rinishida javob ber: ` +
    `{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct":"B","explanation":"..."}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, responseMimeType: 'application/json' }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API xatoligi'
      });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    if (!parsed.question || !parsed.options || !parsed.correct) {
      return res.status(502).json({ error: 'AI savol formati noto‘g‘ri qaytdi' });
    }

    return res.status(200).json({ questionData: parsed });
  } catch {
    return res.status(500).json({ error: 'AI savol yaratishda xatolik' });
  }
}
