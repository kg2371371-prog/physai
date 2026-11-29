const PRIMARY_MODEL = 'gemini-3.8-flash';
const FALLBACK_MODEL = 'gemini-2.5-flash';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractJsonObject(rawText) {
  if (!rawText) return null;

  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function requestQuestion(model, prompt, apiKey) {
  const url = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 1500,
        responseMimeType: 'application/json'
      }
    })
  });

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY sozlanmagan' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const topic = (body.topic || 'Mexanika').toString().trim();
    const difficulty = (body.difficulty || 'Bakalavr').toString().trim();

    const prompt =
      `O‘zbek tilida (lotin alifbosida) fizika fanidan bitta sifatli test savoli tuz. ` +
      `Bo‘lim: ${topic}. Daraja: ${difficulty}. ` +
      `Savol aniq bo‘lsin, formulalar va birliklar to‘g‘ri yozilsin. ` +
      `Faqat quyidagi JSON ko‘rinishida javob ber (boshqa matn yozma): ` +
      `{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct":"A","explanation":"..."}`;

    const models = [PRIMARY_MODEL, FALLBACK_MODEL];
    let lastError = null;

    for (const model of models) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const result = await requestQuestion(model, prompt, apiKey);

          if (!result.ok) {
            lastError = new Error(result.data?.error?.message || `HTTP ${result.status}`);
            if (result.status === 429 || result.status === 503 || result.status >= 500) {
              await sleep(600 * attempt);
              continue;
            }
            break;
          }

          const rawText = result.data?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || '')
            .join('')
            .trim();

          const parsed = extractJsonObject(rawText);

          if (
            !parsed ||
            typeof parsed.question !== 'string' ||
            !parsed.question.trim() ||
            !parsed.options ||
            typeof parsed.options !== 'object' ||
            !parsed.correct
          ) {
            lastError = new Error('AI savol formati noto‘g‘ri qaytdi');
            await sleep(400 * attempt);
            continue;
          }

          return res.status(200).json({
            question: parsed.question.trim(),
            options: {
              A: String(parsed.options.A ?? ''),
              B: String(parsed.options.B ?? ''),
              C: String(parsed.options.C ?? ''),
              D: String(parsed.options.D ?? '')
            },
            correct: String(parsed.correct).trim().toUpperCase(),
            explanation: String(parsed.explanation ?? '').trim(),
            model
          });
        } catch (err) {
          lastError = err;
          await sleep(500 * attempt);
        }
      }
    }

    return res.status(503).json({
      error: lastError?.message || 'Savol yaratishda vaqtinchalik xatolik yuz berdi. Qayta urinib ko‘ring.'
    });
  } catch (error) {
    console.error('Generate-question API xatoligi:', error);
    return res.status(500).json({ error: 'Serverda kutilmagan xatolik yuz berdi' });
  }
};
