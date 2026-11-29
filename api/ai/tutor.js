const PRIMARY_MODEL = 'gemini-3.8-flash';
const FALLBACK_MODEL = 'gemini-2.5-flash';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callGemini(model, prompt, apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text:
              'Siz PhysAI — fizika fanidan tajribali va mehribon AI repetitorsiz. ' +
              'Faqat o‘zbek tilida (lotin alifbosida), tushunarli, aniq va tartibli javob bering. ' +
              'Formulalarni, fizik kattaliklarning birliklarini (SI tizimida) va hayotiy misollarni aniq yozing. ' +
              'Agar savol fizikaga oid bo‘lmasa, muloyimlik bilan uni fizika mavzusiga bog‘lab tushuntiring.'
          }
        ]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 2048
      }
    })
  });

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function generateWithRetry(prompt, apiKey) {
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const result = await callGemini(model, prompt, apiKey);

        if (result.ok) {
          const text = result.data?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || '')
            .join('')
            .trim();

          if (text) {
            return { text, model };
          }
          lastError = new Error('Bo‘sh javob qaytdi');
        } else if (result.status === 429 || result.status === 503 || result.status >= 500) {
          lastError = new Error(result.data?.error?.message || `HTTP ${result.status}`);
          await sleep(600 * attempt);
        } else {
          throw new Error(result.data?.error?.message || `HTTP ${result.status}`);
        }
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await sleep(600 * attempt);
        }
      }
    }
  }

  throw lastError || new Error('Gemini API bilan bog‘lanib bo‘lmadi');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY sozlanmagan' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const message = (body.message || body.question || body.prompt || '').toString().trim();

    if (!message) {
      return res.status(400).json({ error: 'Iltimos, fizika bo‘yicha savol kiriting' });
    }

    const { text, model } = await generateWithRetry(message, apiKey);
    return res.status(200).json({
      reply: text,
      answer: text,
      model
    });
  } catch (error) {
    console.error('Tutor API xatoligi:', error);
    return res.status(503).json({
      error: 'AI repetitor hozir vaqtincha yuqori yuklama sabab javob bera olmadi. Bir necha soniyadan so‘ng qayta urinib ko‘ring.'
    });
  }
}
