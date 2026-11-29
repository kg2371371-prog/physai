export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Serverda GEMINI_API_KEY sozlanmagan' });
  }

  const { prompt, history = [], userContext = {} } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Savol matni bo‘sh bo‘lmasligi kerak' });
  }

  const info = [
    userContext.university ? `OTM: ${userContext.university}` : '',
    userContext.faculty ? `Fakultet: ${userContext.faculty}` : '',
    userContext.stage ? `Bosqich: ${userContext.stage}` : '',
    userContext.course ? `Kurs: ${userContext.course}` : ''
  ].filter(Boolean).join(' | ');

  const systemInstruction =
    'Sen PhysAI (Urganch davlat pedagogika instituti) fizika platformasining AI Repetitorisan. ' +
    'Faqat o‘zbek tilida, aniq va tushunarli javob ber. ' +
    'Tayyor javobni shunchaki berib qo‘yma: avval tegishli fizik qonun va formulani tushuntir, ' +
    'masalani bosqichma-bosqich yechish yo‘lini ko‘rsat, xatoni aniqlashga yordam ber va oxirida tekshirish uchun qisqa savol ber. ' +
    (info ? `Talaba ma’lumoti: ${info}` : '');

  const contents = [
    ...(Array.isArray(history)
      ? history.slice(-6).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: String(m.text || '').slice(0, 1500) }]
        }))
      : []),
    {
      role: 'user',
      parts: [{ text: prompt.trim() }]
    }
  ];

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 1200 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API xatoligi'
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text)
        .filter(Boolean)
        .join('\n')
        .trim() || 'Javob qaytarilmadi.';

    return res.status(200).json({ reply });
  } catch {
    return res.status(500).json({ error: 'Serverda xatolik yuz berdi' });
  }
}
