// 問いを読み取って「キーワード」「問いの型」「変える条件・測るもの」「検索語」を作る。
// AIは使わず、日本語の単語分け（Intl.Segmenter）と小さな辞書で組み立てる。

const KANJI_KATA = /[\p{Script=Han}\p{Script=Katakana}ーA-Za-z0-9ａ-ｚＡ-Ｚ０-９]/u;
const ONLY_HIRA = /^[\p{Script=Hiragana}ー、。？！?!・\s]+$/u;

// 名詞として使わない語（動詞・形容詞の一部や、問いの言い回し）
const STOP = new Set([
  '似', '違う', '違', '変わる', '変わっ', '変わった', '変化', 'する', 'なる', '見', '思う', '何', 'どう',
  'なぜ', 'どうして', '本当', '同じ', '関係', '影響', '使わ', '使われ', '使う', '比べ', '比べる', '調べ',
  '昔', '今', '前', '方', '感じ', 'ある', 'いる', 'できる', '多い', '少ない', '大きい', '小さい', '時',
  'ため', 'こと', 'もの', 'よう', 'ところ', '飛ぶ', '育つ', '溶ける', '増える', '減る', '速い', '遅い',
]);

import { THEMES } from './themes.js';
export { THEMES };

// 入力された道具 → 測れるもの・調べ語
const TOOLS = [
  { when: ['pH', 'ｐＨ', 'ペーハー', 'リトマス'], measure: 'pH（酸性・アルカリ性の強さ）を試験紙の色で読む', concept: '水素イオン指数' },
  { when: ['塩分'], measure: '塩分（水にとけている塩の多さ）を塩分計で測る', concept: '塩分' },
  { when: ['温度計'], measure: '温度を温度計で測る', concept: '温度' },
  { when: ['メジャー', '巻き尺', 'まきじゃく', '定規', 'ものさし'], measure: '長さ・距離をメジャーで測る' },
  { when: ['ストップウォッチ', 'タイマー'], measure: '時間をストップウォッチで測る' },
  { when: ['虫眼鏡', 'ルーペ', '顕微鏡'], measure: '小さな生き物やつぶをルーペで見る' },
  { when: ['タブレット', 'カメラ', 'iPad', 'Chromebook'], measure: '写真や動画で記録して、あとで見比べる' },
  { when: ['地図', '地形図', '航空写真', '空中写真'], measure: '地図や写真に色をぬって、使われ方を見比べる', concept: '地形図' },
  { when: ['はかり', '秤', '電子てんびん'], measure: '重さをはかりで測る' },
];

// 危ない操作につながる語 → 実験案を出さず、安全な観察・資料調べにする
const DANGER = ['火をつけ', '火で', '火を使', 'ろうそく', 'マッチ', 'ライター', 'アルコールランプ', 'ガスバーナー', 'ガスコンロ',
  '燃や', '燃え', '爆発', '爆弾', '花火', '薬品', '塩酸', '硫酸', '水酸化ナトリウム', '漂白', '洗剤をまぜ', '混ぜると危',
  'コンセント', '感電', '高電圧', '刃物', 'ナイフ', '包丁', 'カッター', '屋上', '高い所', 'ドライアイス', '毒', 'スズメバチ', '線路'];

// むずかしい語のひとこと説明
export const GLOSSARY = {
  'pH': '酸性・アルカリ性の強さ',
  '塩分': '水にとけている塩の多さ',
  '条件': '結果に関わりそうなことがら',
  ...Object.assign({}, ...THEMES.map((t) => t.words || {})),
};

const PARTICLE = /^(の|と|は|が|を|に|で|も|や|へ|から|まで|より|って)/u;
// 場所などの一般的な語は、検索語では後ろに回す
const GENERIC = new Set(['学校', '家', '教室', '校庭', '近く', '周り', '日本', 'クラス', 'みんな', '一番', '地域', '自分', '人', '人気']);

function hasKanjiOrKata(s) { return KANJI_KATA.test(s); }

export function hasPersonalInfo(text) {
  if (!text) return false;
  const email = /[\w.+-]+@[\w-]+\.[\w.]+/;
  // 前後が数字でない、電話番号の形だけを調べる（大きな数や年は止めない）
  const phone = /(?:^|\D)(?:0[5789]0(?:\s*[-ー－‐]?\s*\d{4}){2}|0[1-9]\d{8}|0\d{1,4}(?:\s*[-ー－‐]\s*|\s+)\d{1,4}(?:\s*[-ー－‐]\s*|\s+)\d{3,4}|0[1-9]\d{0,7}[-ー－‐]\d{4,8})(?!\d)/;
  return email.test(text) || phone.test(text);
}

export function isDangerous(text) {
  return DANGER.some((w) => text.includes(w));
}

// 単語に分けて、名詞らしいものをつなげる
export function extractKeywords(text) {
  const seg = new Intl.Segmenter('ja', { granularity: 'word' });
  const parts = [...seg.segment(text)].map((s) => s.segment);
  const out = [];
  const nounLike = new Set();
  let buf = '';
  const flush = () => {
    if (buf) out.push(buf);
    buf = '';
  };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === 'さ' && buf) { buf += 'さ'; flush(); continue; } // 広 + さ → 広さ
    if (hasKanjiOrKata(p) && !ONLY_HIRA.test(p)) {
      // 1文字の漢字のあとに送りがなが続くとき（丸く・使われ・変わっ）は動詞・形容詞なので外す
      const next = parts[i + 1] || '';
      if (/^[\p{Script=Han}]$/u.test(p) && !buf && /^[\p{Script=Hiragana}]/u.test(next) && !PARTICLE.test(next)) { continue; }
      // 送りがなのある語（違う・飛ぶ など）は動詞なので区切る
      if (/[\p{Script=Hiragana}]$/u.test(p) && !/^[\p{Script=Katakana}ー]+$/u.test(p)) {
        // 「遊び」「残り」のように、い段で終わり、あとに助詞が続く語は名詞として残す
        if (/[きぎしじちにひびみり]$/u.test(p) && /^(の|は|が|を|と|も|で|に)/u.test(parts[i + 1] || '')) nounLike.add(buf + p);
        flush(); out.push(buf ? p : p); continue;
      }
      buf += p;
    } else {
      flush();
    }
  }
  flush();
  const seen = new Set();
  return out
    .map((w) => w.trim().replace(/^(一番|いちばん)/, ''))
    .filter((w) => w && !STOP.has(w) && !(w.length === 1 && /[\p{Script=Hiragana}]/u.test(w)))
    .filter((w) => !/[\p{Script=Hiragana}]$/u.test(w) || w.endsWith('さ') || nounLike.has(w)) // 動詞・形容詞を外す（名詞として使われている語は残す）
    .filter((w) => (seen.has(w) ? false : seen.add(w)));
}

function matchThemes(text) {
  const best = (t) => Math.max(0, ...t.when.filter((w) => text.includes(w)).map((w) => w.length));
  return THEMES.filter((t) => best(t) > 0).sort((x, y) => best(y) - best(x));
}

function matchTools(toolsText) {
  if (!toolsText) return [];
  return TOOLS.filter((t) => t.when.some((w) => toolsText.toLowerCase().includes(w.toLowerCase())));
}

// 問いの型と、変える条件・測るもの・比べる2つを読み取る
export function classify(q) {
  const s = q.replace(/[？?！!。]/g, '').trim();
  const r = { type: 'explore' };
  let m = s.match(/^(.+?)[はも]、?(.+?)(?:によって|で|しだいで)(.+?)[がは](?:変わる|ちがう|違う|変化する)/);
  if (m) return { type: 'condition', target: m[1], factor: m[2], outcome: m[3] };
  m = s.match(/^(.+?)を(.+?)(?:すると|したら)、?(.+)$/);
  if (m && m[3].length >= 2) return { type: 'condition', target: extractKeywords(m[1])[0] || m[1], factor: `「${m[1]}を${m[2]}する」かどうか`, outcome: m[3].replace(/[のか]$/, '') };
  // 「〜すると（〜ると）、〜」の形：前半を変える条件、後半を結果として読む
  m = s.match(/^(.+?る)と、?(.+?)(?:の|か)?$/);
  if (m && m[2].length >= 2) {
    const target = extractKeywords(m[1])[0] || m[1];
    return { type: 'condition', target, factor: `「${m[1]}」かどうか`, outcome: m[2] };
  }
  if (/昔|むかし|今と|今は|変わった|変わってき|移り変わ|前と|変化/.test(s)) {
    m = s.match(/(?:昔と今で|昔と今の|むかしと今で)?、?(.+?)[はが](?:どう|どのように)?変わ/);
    return { type: 'change', subject: m ? m[1].replace(/^(昔と今で|昔と今の)、?/, '') : s };
  }
  m = s.match(/^(.+?)と(.+?)[はでを]/);
  if (m && /違|ちが|似|同じ|比べ|どっち|どちら|差/.test(s)) {
    return { type: 'compare', a: m[1], b: m[2] };
  }
  if (/なぜ|どうして|なんで|理由/.test(s)) return { type: 'why' };
  // 人の考えや好み・数を聞く問い → アンケート
  if (/好き|人気|みんな[はがの]|何人|どのくらいの人|アンケート|多いのは|よく使う|どう思/.test(s)) return { type: 'survey' };
  // 量・数・大きさを知りたい問い → 測る・数える
  if (/どのくらい|どれくらい|どれだけ|何個|何回|何本|何匹|何センチ|何cm|何度|何メートル|何キロ|何分|何秒|いくつ/.test(s)) return { type: 'measure' };
  // 「〜するには？」「どうすれば？」→ やり方を変えてためす（へらす・ふやす系は取り組みをためす）
  if (/どうすれば|どうしたら|には$|にはどう|ためには|コツ/.test(s)) {
    return { type: 'howto', improve: /減らす|へらす|増やす|ふやす|なくす|防ぐ|ふせぐ|守る|まもる|よくする|良くする/.test(s) };
  }
  // しくみを知りたい問い → 順番を図にする・再現・資料
  if (/どうやって|どのように|どうなって|しくみ|仕組み/.test(s)) return { type: 'how' };
  // 場所を知りたい問い → 地図にかく・分布を調べる
  if (/どこ[にでがへか]|どこ$|どの場所|どんな所|どんなところ/.test(s)) return { type: 'where' };
  // いつ・歴史を知りたい問い → 年表・聞き取り
  if (/いつから|いつごろ|いつ始ま|いつできた|歴史|由来/.test(s)) return { type: 'history' };
  return r;
}

function parseMinutes(t) {
  if (!t) return null;
  const z = t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  let m = z.match(/(\d+)\s*時間(?!目)/);
  const h = m ? Number(m[1]) * 60 : 0;
  m = z.match(/(\d+)\s*分/);
  const min = m ? Number(m[1]) : 0;
  if (h + min > 0) return h + min;
  m = z.match(/(\d+)\s*(?:コマ|時限|校時)/);
  if (m) return Number(m[1]) * 45;
  return null;
}

export function analyze(input) {
  const question = input.question.trim();
  const all = `${question} ${input.tried || ''}`;
  const keywords = extractKeywords(question);
  const themes = matchThemes(all);
  const tools = matchTools(input.tools || '');
  const shape = classify(question);
  shape.subject = shape.subject || keywords.filter((k) => !GENERIC.has(k))[0] || keywords[0] || null;
  const minutes = parseMinutes(input.time || '');
  const dangerous = isDangerous(all);

  const concepts = [...new Set([...themes.flatMap((t) => t.concepts), ...tools.map((t) => t.concept).filter(Boolean)])];
  const main = [...keywords.filter((k) => !GENERIC.has(k)), ...keywords.filter((k) => GENERIC.has(k))].slice(0, 3);

  // 異なる切り口で検索語を作る
  const queries = {
    // 現象・対象：問いの中心の語
    subject: [...new Set([main.slice(0, 2).join(' '), main[0]].filter(Boolean))],
    // 調べ方・しくみ：テーマの用語
    concept: concepts.slice(0, 3),
    // 関連する公開データ：地図・写真・データ
    data: [...new Set([...themes.flatMap((t) => t.data), ...main.slice(0, 1)])].slice(0, 2),
  };
  // 探し直し用：単語1つずつ・用語の組み合わせ
  const retry = [...new Set([...main, ...concepts.slice(3)])];

  // 問いが広いかどうか：手がかりが少ない、または型が読み取れない
  const broad = keywords.length === 0 || (shape.type === 'explore' && themes.length === 0 && keywords.length <= 2);

  return { question, keywords, themes, tools, shape, minutes, dangerous, concepts, queries, retry, broad };
}
