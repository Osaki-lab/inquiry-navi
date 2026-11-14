// 4つの問いで実際に検索して、結果のあらましと、リンクが開くかを確かめる
import { handleSearch } from '../lib/handler.js';

const cases = [
  { question: '学校の池とプールの水は、見た目が似ていても違うの？', tools: 'pH試験紙、塩分計', time: '50分', grade: '小5' },
  { question: '紙飛行機は、翼の広さで飛ぶ距離が変わるの？', grade: '小4' },
  { question: '昔と今で、学校の周りの土地の使われ方はどう変わった？', grade: '小6' },
  { question: process.argv.slice(2).find((x) => !x.startsWith('--')) || 'ダンゴムシはなぜ丸くなるの？', grade: '小3' },
];

const checkLinks = process.argv.includes('--links');

for (const c of cases) {
  const t0 = Date.now();
  const r = await handleSearch(c);
  const b = r.body;
  console.log(`\n■ ${c.question}  (${Date.now() - t0}ms, status=${b.status}, 型=${b.analysis?.type}, 問い合わせ=${b.searched?.requests}, 探し直し=${b.searched?.retried})`);
  if (b.message) console.log('  ', b.message);
  if (b.partial) console.log('  一部失敗:', b.partial.sources.join(','));
  if (b.narrowing) console.log('  しぼる質問:', b.narrowing.text);
  for (const card of b.cards || []) {
    let code = '';
    if (checkLinks) {
      try { code = (await fetch(card.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'InquiryNavi/0.1' } })).status; } catch { code = 'ERR'; }
    }
    console.log(`  [${card.source}] ${card.title} ${code} ${JSON.stringify(card.meta)}\n     資料: ${card.shows.slice(0, 80)}\n     考え: ${card.use}`);
  }
  for (const p of b.plans || []) console.log(`  → 案(${p.method}) ${p.title}  資料${p.sources.length}件`);
  if (b.safetyNote) console.log('  安全:', b.safetyNote);
}
