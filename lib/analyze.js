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

// テーマの手がかり：問いにこの語があれば、関連する調べ語・難しい語の説明・そろえる条件を足す
export const THEMES = [
  {
    id: 'water',
    when: ['水', '池', 'プール', '川', '海', '水そう', '井戸', '雨水'],
    concepts: ['水質', '水素イオン指数', '透明度'],
    data: ['水質 調査'],
    measures: ['色・にごり（透明なコップに入れて白い紙の前で見る）', 'におい（手であおいでかぐ）', '水の温度', '小さな生き物がいるか'],
    keep: ['水をくむ時刻', '水をくむ深さ・場所', '入れる入れ物と量'],
    safety: ['池や水辺には必ず先生と行く', '水は口に入れない。さわったあとは手を洗う', '手袋があれば使う'],
  },
  {
    id: 'flight',
    when: ['飛行機', '紙飛行機', '翼', 'つばさ', 'ブーメラン', 'グライダー', '凧', 'たこ'],
    concepts: ['揚力', '紙飛行機', '翼'],
    data: ['紙飛行機'],
    measures: ['飛んだ距離（投げた線から落ちた所まで）', '飛んでいた時間'],
    keep: ['紙の種類と大きさ', '折り方（翼以外の部分）', '投げる強さと角度', '投げる場所と風', 'クリップなどの重り'],
    safety: ['人のいる方へ投げない', '先のとがった部分を人に向けない'],
  },
  {
    id: 'land',
    when: ['土地', '使われ方', '町', 'まち', '街', '地域', '学校の周り', '周り', '田んぼ', '畑', '住宅', '道路', '駅'],
    concepts: ['土地利用', '地形図', '空中写真'],
    data: ['土地利用図', '地形図', '空中写真'],
    measures: ['田畑・家・店・工場・公園・道路など、何に使われているか', '建物や道路の増え方・減り方'],
    keep: ['比べる範囲（学校から同じ広さ）', '比べる地図の縮尺', '色分けのルール'],
    safety: ['まち歩きは決められた道とグループで', '人の家や車をむやみに撮らない'],
  },
  {
    id: 'plant',
    when: ['植物', '花', '葉', '種', 'たね', '芽', '野菜', 'アサガオ', 'ヒマワリ'],
    concepts: ['光合成', '発芽'],
    data: ['植物 観察'],
    measures: ['草たけ（高さ）', '葉の数', '葉の色'],
    keep: ['日当たり', '水の量', '土の種類', '鉢の大きさ'],
    safety: ['知らない植物は口に入れない', 'さわったあとは手を洗う'],
  },
  {
    id: 'weather',
    when: ['天気', '雲', '雨', '風', '気温', '雪', '台風'],
    concepts: ['気象', '気温', '雲'],
    data: ['気象 観測'],
    measures: ['気温', '雲の量と形', '風の向き'],
    keep: ['測る時刻', '測る場所（日かげ・高さ）'],
    safety: ['雷が鳴ったら外の観察はやめる'],
  },
  {
    id: 'insect',
    when: ['虫', '昆虫', 'アリ', 'ダンゴムシ', 'チョウ', 'セミ', 'バッタ'],
    concepts: [],
    data: [],
    measures: ['見つけた数', 'いた場所', '動き方'],
    keep: ['探す時間の長さ', '探す範囲'],
    safety: ['ハチや毛虫にはさわらない', '観察が終わったら元の場所に返す'],
  },
  {
    id: 'sound',
    when: ['音', '声', '響'],
    concepts: ['音', '振動'],
    data: ['音'],
    measures: ['聞こえ方（大きさ・高さ）', '聞こえた距離'],
    keep: ['音を出す強さ', '聞く人の位置'],
    safety: ['大きな音を耳の近くで出さない'],
  },
  {
    id: 'magnet',
    when: ['磁石', '電磁石'],
    concepts: ['磁石', '磁力'],
    data: ['磁石'],
    measures: ['くっついたクリップの数', 'くっつく距離'],
    keep: ['磁石の種類', 'クリップの種類'],
    safety: ['パソコンやタブレットに磁石を近づけない'],
  },
  {
    id: 'shadow',
    when: ['影', 'かげ', '太陽', '日光', '光'],
    concepts: ['影', '太陽'],
    data: ['日照'],
    measures: ['影の長さと向き'],
    keep: ['測る場所', '棒の長さ'],
    safety: ['太陽を直接見ない'],
  },
  {
    id: 'ice',
    when: ['氷', '溶け', 'とけ', '凍'],
    concepts: ['融解', '寒剤', '氷'],
    data: ['氷'],
    measures: ['とけきるまでの時間', 'とけた水の量'],
    keep: ['氷の大きさ', '置く場所の温度'],
    safety: ['ドライアイスは使わない'],
  },
];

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
const DANGER = ['火', '燃や', '燃え', '爆発', '爆弾', '花火', '薬品', '塩酸', '硫酸', '漂白', 'まぜるな', '混ぜ',
  'ガス', 'コンセント', '感電', '高電圧', '刃物', 'ナイフ', '包丁', '屋上', '高い所', 'ドライアイス', '毒', 'スズメバチ', '線路'];

// むずかしい語のひとこと説明
export const GLOSSARY = {
  'pH': '酸性・アルカリ性の強さ',
  '水素イオン指数': 'pHのこと。酸性・アルカリ性の強さ',
  '水質': '水のようすや性質',
  '透明度': '水がどれだけすきとおっているか',
  '塩分': '水にとけている塩の多さ',
  '揚力': 'つばさを上に持ち上げる力',
  '土地利用': '土地が何に使われているか',
  '地形図': '土地の高さや建物・道などをかいた地図',
  '空中写真': '飛行機から真上をとった写真',
  '条件': '結果に関わりそうなことがら',
  '光合成': '植物が光を使って養分をつくるはたらき',
  '融解': '固体がとけて液体になること',
  '寒剤': '氷に塩などをまぜて、もっと冷たくしたもの',
  '磁力': '磁石が引きつけたりしりぞけたりする力',
  '振動': 'こまかくゆれること',
};

const PARTICLE = /^(の|と|は|が|を|に|で|も|や|へ|から|まで|より|って)/u;
// 場所などの一般的な語は、検索語では後ろに回す
const GENERIC = new Set(['学校', '家', '教室', '校庭', '近く', '周り', '日本']);

function hasKanjiOrKata(s) { return KANJI_KATA.test(s); }

export function hasPersonalInfo(text) {
  if (!text) return false;
  const email = /[\w.+-]+@[\w-]+\.[\w.]+/;
  const phone = /0\d{1,4}[-ー－‐]?\d{1,4}[-ー－‐]?\d{3,4}/;
  return email.test(text) || phone.test(text.replace(/\s/g, ''));
}

export function isDangerous(text) {
  return DANGER.some((w) => text.includes(w));
}

// 単語に分けて、名詞らしいものをつなげる
export function extractKeywords(text) {
  const seg = new Intl.Segmenter('ja', { granularity: 'word' });
  const parts = [...seg.segment(text)].map((s) => s.segment);
  const out = [];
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
      if (/[\p{Script=Hiragana}]$/u.test(p) && !/^[\p{Script=Katakana}ー]+$/u.test(p)) { flush(); out.push(p); continue; }
      buf += p;
    } else {
      flush();
    }
  }
  flush();
  const seen = new Set();
  return out
    .map((w) => w.trim())
    .filter((w) => w && !STOP.has(w) && !(w.length === 1 && /[\p{Script=Hiragana}]/u.test(w)))
    .filter((w) => !/[\p{Script=Hiragana}]$/u.test(w) || w.endsWith('さ')) // 動詞・形容詞を外す
    .filter((w) => (seen.has(w) ? false : seen.add(w)));
}

function matchThemes(text) {
  return THEMES.filter((t) => t.when.some((w) => text.includes(w)));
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
  m = s.match(/^(.+?)を(.+?)(?:すると|したら)(.+?)[がは]/);
  if (m) return { type: 'condition', target: m[1], factor: `${m[2]}するかどうか`, outcome: m[3] };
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
  return r;
}

function parseMinutes(t) {
  if (!t) return null;
  const z = t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  let m = z.match(/(\d+)\s*時間/);
  const h = m ? Number(m[1]) * 60 : 0;
  m = z.match(/(\d+)\s*分/);
  const min = m ? Number(m[1]) : 0;
  if (h + min > 0) return h + min;
  m = z.match(/(\d+)\s*(?:コマ|時限|校時|時間目)/);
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
