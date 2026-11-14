// いろいろな問いで、型・テーマ・資料・案のあらましを出す
import { handleSearch } from '../lib/handler.js';
const qs = process.argv.slice(2).length ? process.argv.slice(2) : [
  'カラスは色が分かるの？',
  'クラスで一番人気の遊びは何？',
  '雲はどうやってできるの？',
  'セミの抜けがらは、どこに多いの？',
  '電池を2個にすると、モーターは速く回るの？',
  '給食の残りを減らすにはどうすればいい？',
  '心臓は1分間に何回動くの？',
  '月の形はなぜ変わるの？',
  '通学路で危ない場所はどこ？',
  'シャボン玉を大きくするには？',
  '地域のお祭りはいつから続いているの？',
  '鉄はなぜさびるの？',
];
for (const q of qs) {
  await new Promise((r) => setTimeout(r, 4000)); // 本番に近づけるため、問いの間をあける
  const r = await handleSearch({ question: q });
  const b = r.body;
  console.log(`\n■ ${q} [${b.status}] 型=${b.analysis?.type}`);
  console.log('  資料:', (b.cards || []).map((c) => c.title).join(' / ') || '(なし)', b.partial ? `一部失敗:${b.partial.sources}` : '');
  for (const p of b.plans || []) console.log(`  → ${p.method}｜${p.title}\n      ${p.steps[0]}`);
}
