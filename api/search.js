// Vercel 用の入口。入力は POST の本文で受け取り、URLに入れない（アクセス記録に残さないため）。
import { handleSearch, rateLimited } from '../lib/handler.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ status: 'bad_input', message: 'POST で送ってください。' });
    return;
  }
  const key = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'x').split(',')[0];
  if (rateLimited(key)) {
    res.status(429).json({ status: 'rate_limit', message: '短い時間にたくさん検索したので、少し休けいします（利用の上限）。1分ほど待って、もう一度ためしてください。', retryable: true });
    return;
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  try {
    const out = await handleSearch(body || {});
    res.status(out.httpStatus).json(out.body);
  } catch {
    res.status(500).json({ status: 'search_failed', message: 'アプリの中でエラーが起きました。もう一度ためしてください。', retryable: true });
  }
}
