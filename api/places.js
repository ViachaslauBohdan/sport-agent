const FALLBACK_BOX = [52.20, 20.95, 52.26, 21.08];

export default async function handler(req, res) {
  try {
    const rawBox = new URL(req.url, 'https://sportly-warsaw.vercel.app').searchParams.get('bbox');
    let box = FALLBACK_BOX;
    if (rawBox) {
      const parsed = rawBox.split(',').map(Number);
      if (parsed.length !== 4 || parsed.some(n => !Number.isFinite(n))) return res.status(400).json({ error: 'Invalid map bounds' });
      const [south, west, north, east] = parsed;
      if (south < 52.02 || north > 52.48 || west < 20.62 || east > 21.38 || south >= north || west >= east) return res.status(400).json({ error: 'Map bounds are outside the Warsaw area' });
      const lat = (south + north) / 2, lon = (west + east) / 2;
      const halfLat = Math.min((north - south) / 2, 0.105), halfLon = Math.min((east - west) / 2, 0.145);
      box = [lat - halfLat, lon - halfLon, lat + halfLat, lon + halfLon];
    }
    const [south, west, north, east] = box;
    const area = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;
    const query = `[out:json][timeout:8];(nwr[leisure~"sports_centre|stadium|pitch|fitness_centre|swimming_pool"](${area});nwr[amenity~"sauna|public_bath|fitness_centre|swimming_pool"](${area});nwr[sport~"padel|squash|tennis|table_tennis|football|basketball|volleyball|badminton|climbing|swimming|fitness"](${area}););out center tags 300;`;
    const response = await fetch('https://ovp.dresel.systems/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
        'User-Agent': 'Sportly-Warsaw/1.0 (+https://sportly-warsaw.vercel.app/)'
      },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.timeout(9_000)
    });
    const raw = await response.text();
    if (!response.ok) {
      const details = raw.slice(0, 300);
      throw new Error(`OpenStreetMap service returned ${response.status}: ${details}`);
    }
    let data;
    try { data = JSON.parse(raw); }
    catch {
      const details = raw.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      throw new Error(`Map service returned an unexpected response: ${details.slice(0, 260)}`);
    }
    if (data.remark) throw new Error(data.remark);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || 'Map data is temporarily unavailable' });
  }
}
