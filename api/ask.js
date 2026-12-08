const recentRequests = new Map();

function limited(ip) {
  const now = Date.now();
  const entries = (recentRequests.get(ip) || []).filter(t => now - t < 10 * 60_000);
  if (entries.length >= 12) return true;
  entries.push(now);
  recentRequests.set(ip, entries);
  if (recentRequests.size > 2000) recentRequests.clear();
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'Добавьте OPENAI_API_KEY в переменные окружения Vercel.' });
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) return res.status(429).json({ error: 'Слишком много запросов. Попробуй немного позже.' });
  try {
    const { question = '', places = [], filters = {} } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) return res.status(400).json({ error: 'Напиши вопрос для AI-гида.' });
    const compactPlaces = Array.isArray(places) ? places.slice(0, 60).map(p => ({ name: p.name, sports: p.sports, amenities: p.amenities, address: p.address })) : [];
    const result = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
        instructions: 'Ты — русскоязычный спортивный гид по Варшаве и ближайшим пригородам. Отвечай кратко и полезно. Используй только переданный список площадок, не выдумывай адреса, цены, часы работы или доступность. Объясняй, что данные OpenStreetMap могут быть неполными и сведения о сауне/джакузи стоит уточнить у клуба. Подбирай варианты под запрос и сообщай, если точных совпадений нет.',
        input: `Запрос пользователя: ${question.slice(0, 1500)}\nТекущие фильтры: ${JSON.stringify(filters)}\nНайденные места на карте: ${JSON.stringify(compactPlaces)}`,
        max_output_tokens: 500
      }),
      signal: AbortSignal.timeout(45_000)
    });
    const data = await result.json();
    if (!result.ok) return res.status(result.status).json({ error: data.error?.message || 'Ошибка OpenAI API' });
    const answer = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n');
    res.status(200).json({ answer: answer || 'Не удалось получить ответ.' });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Ошибка сервиса AI' });
  }
}
