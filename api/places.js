import { BoundsError, fetchPlaces, parseBox } from '../lib/overpass.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  let box;
  try {
    box = parseBox(new URL(req.url, 'https://sportly-warsaw.vercel.app').searchParams.get('bbox'));
  } catch (error) {
    if (error instanceof BoundsError) return res.status(400).json({ error: error.message });
    throw error;
  }
  try {
    const data = await fetchPlaces(box);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || 'Map data is temporarily unavailable' });
  }
}
