const recentRequests = new Map();

function limited(ip) {
  const now = Date.now();
  const entries = (recentRequests.get(ip) || []).filter(t => now - t < 10 * 60_000);
  if (entries.length >= 25) return true;
  entries.push(now);
  recentRequests.set(ip, entries);
  if (recentRequests.size > 2000) recentRequests.clear();
  return false;
}

const VALID_SPORTS = ['all', 'padel', 'squash', 'tennis', 'table_tennis', 'football', 'basketball', 'volleyball', 'badminton', 'climbing', 'swimming', 'fitness', 'sauna'];
const VALID_AREAS = [
  'all', 'Warszawa',
  'Śródmieście', 'Mokotów', 'Wola', 'Ursynów', 'Bielany', 'Praga-Południe', 'Praga-Północ',
  'Targówek', 'Bemowo', 'Ochota', 'Białołęka', 'Wawer', 'Żoliborz', 'Wilanów', 'Włochy',
  'Ursus', 'Wesoła', 'Rembertów',
  'Pruszków', 'Piastów', 'Piaseczno', 'Konstancin-Jeziorna', 'Lesznowola', 'Raszyn',
  'Michałowice', 'Nadarzyn', 'Brwinów', 'Podkowa Leśna', 'Milanówek', 'Grodzisk Mazowiecki',
  'Ożarów Mazowiecki', 'Stare Babice', 'Izabelin', 'Łomianki', 'Czosnów', 'Jabłonna',
  'Legionowo', 'Wieliszew', 'Nieporęt', 'Marki', 'Ząbki', 'Zielonka', 'Kobyłka',
  'Wołomin', 'Radzymin', 'Sulejówek', 'Halinów', 'Wiązowna', 'Józefów', 'Otwock',
  'Karczew', 'Celestynów', 'Góra Kalwaria', 'Prażmów', 'Tarczyn', 'Żabia Wola',
  'Błonie', 'Leszno', 'Nowy Dwór Mazowiecki', 'Dębe Wielkie', 'Klembów', 'Dąbrówka',
  'Serock', 'Pomiechówek', 'Zakroczym', 'Kołbiel', 'Mińsk Mazowiecki', 'Stanisławów',
  'Poświętne', 'Nasielsk', 'Sobienie-Jeziory', 'Somianka', 'Tłuszcz', 'Chynów',
  'Leoncin', 'Siennica', 'Osieck', 'Pokrzywnica', 'Grójec'
];
const VALID_CHAINS = ['all', 'zdrofit', 'calypso', 'well_fitness', 'cityfit', 'just_gym', 'xtreme', 'energy', 'total_fitness', 'osir', 'other_club'];

const AGENT_SCHEMA = {
  type: 'json_schema',
  name: 'sportly_agent_reply',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['answer', 'applyFilters', 'recommendedIds'],
    properties: {
      answer: {
        type: 'string',
        description: 'Полезный, живой и лаконичный ответ на русском языке (с короткими пунктами и названиями конкретных клубов/площадок из переданного списка).'
      },
      applyFilters: {
        anyOf: [
          { type: 'null' },
          {
            type: 'object',
            additionalProperties: false,
            required: ['sport', 'area', 'chain', 'water', 'sauna', 'jacuzzi'],
            properties: {
              sport: { type: ['string', 'null'], enum: [...VALID_SPORTS, null] },
              area: { type: ['string', 'null'], enum: [...VALID_AREAS, null] },
              chain: { type: ['string', 'null'], enum: [...VALID_CHAINS, null] },
              water: { type: ['boolean', 'null'] },
              sauna: { type: ['boolean', 'null'] },
              jacuzzi: { type: ['boolean', 'null'] }
            }
          }
        ],
        description: 'Если пользователь просит найти конкретный вид спорта, район или удобства — верни фильтры для переключения карты; иначе null.'
      },
      recommendedIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'До 5 точных id площадок (например "node/10739857162" или "way/34982243") из переданного списка, которые ты рекомендуешь, в порядке приоритета.'
      }
    }
  }
};

function extractText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text;
  return (data?.output || [])
    .flatMap(item => item.content || [])
    .filter(item => item.type === 'output_text' || typeof item.text === 'string')
    .map(item => item.text)
    .join('\n');
}

function sanitizeAgentReply(parsed, allowedIds) {
  const answer = String(parsed?.answer || '').trim() || 'Не удалось подобрать площадки по этому запросу.';
  const recommendedIds = Array.isArray(parsed?.recommendedIds)
    ? [...new Set(parsed.recommendedIds.filter(id => typeof id === 'string' && (!allowedIds.size || allowedIds.has(id))))].slice(0, 5)
    : [];
  let applyFilters = null;
  const raw = parsed?.applyFilters;
  if (raw && typeof raw === 'object') {
    const clean = {};
    if (VALID_SPORTS.includes(raw.sport)) clean.sport = raw.sport;
    if (VALID_AREAS.includes(raw.area)) clean.area = raw.area;
    if (VALID_CHAINS.includes(raw.chain)) clean.chain = raw.chain;
    if (typeof raw.water === 'boolean') clean.water = raw.water;
    if (typeof raw.sauna === 'boolean') clean.sauna = raw.sauna;
    if (typeof raw.jacuzzi === 'boolean') clean.jacuzzi = raw.jacuzzi;
    if (Object.keys(clean).length) applyFilters = clean;
  }
  return { answer, applyFilters, recommendedIds };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'Добавьте OPENAI_API_KEY в переменные окружения сервера / Vercel.' });
  const ip = req.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) return res.status(429).json({ error: 'Слишком много запросов. Попробуй немного позже.' });

  try {
    const { question = '', places = [], filters = {}, history = [] } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) return res.status(400).json({ error: 'Напиши вопрос для AI-агента.' });

    const compactPlaces = Array.isArray(places)
      ? places.slice(0, 60).map(p => ({
          id: p.id,
          name: p.name,
          chain: p.chain || undefined,
          sports: p.sports,
          amenities: p.amenities,
          address: p.address,
          area: p.area,
          distanceKm: p.distanceKm,
          hours: p.hours || undefined,
          website: p.website || undefined
        }))
      : [];
    const allowedIds = new Set(compactPlaces.map(p => p.id).filter(Boolean));
    const compactHistory = Array.isArray(history)
      ? history.slice(-6).map(m => `${m.role === 'user' ? 'Пользователь' : 'Агент'}: ${String(m.text || '').slice(0, 400)}`).join('\n')
      : '';

    const model = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
    const result = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        instructions:
          'Ты — умный русскоязычный спортивный AI-агент Sportly по Варшаве и пригородам (Прушкув, Пястув, Пясечно). ' +
          'Твоя задача — подобрать лучшие реальные спортивные клубы и площадки строго из переданного списка, управлять фильтрами карты (поле applyFilters) и возвращать точные id лучших вариантов (поле recommendedIds), чтобы пользователь мог в один клик перелететь к ним на карте. ' +
          'Правила: ' +
          '1) Никогда не выдумывай названия клубов, адреса, цены или часы работы, которых нет в переданном списке. ' +
          '2) Предпочитай именованные клубы и комплексы безымянным школьным площадкам, указывай район/адрес и расстояние. ' +
          '3) Если в OpenStreetMap мало точных совпадений (например, падел + сауна в одном объекте не размечены одновременно), честно скажи об этом, предложи ближайшие падел-клубы или велнес-комплексы из списка и напомни уточнить наличие сауны/джакузи на сайте или по телефону клуба. ' +
          '4) Заполняй applyFilters, когда запрос подразумевает смену спорта, района или удобств на карте; ставь null в тех полях applyFilters, которые менять не нужно.',
        input:
          (compactHistory ? `Предыдущий контекст диалога:\n${compactHistory}\n\n` : '') +
          `Текущий запрос пользователя: ${question.slice(0, 1500)}\n` +
          `Активные фильтры карты: ${JSON.stringify(filters)}\n` +
          `Доступные площадки (${compactPlaces.length}): ${JSON.stringify(compactPlaces)}`,
        text: { format: AGENT_SCHEMA },
        max_output_tokens: 750
      }),
      signal: AbortSignal.timeout(45_000)
    });

    const data = await result.json();
    if (!result.ok) return res.status(result.status).json({ error: data.error?.message || 'Ошибка OpenAI API' });

    const rawText = extractText(data);
    let parsed = null;
    try { parsed = JSON.parse(rawText); } catch { /* plain text fallback (e.g. unit test mocks) */ }
    if (parsed && typeof parsed === 'object' && typeof parsed.answer === 'string') {
      return res.status(200).json(sanitizeAgentReply(parsed, allowedIds));
    }
    return res.status(200).json({ answer: rawText || 'Не удалось получить ответ.', applyFilters: null, recommendedIds: [] });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'Ошибка сервиса AI' });
  }
}
