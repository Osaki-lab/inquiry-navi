// 「資料を探す」の本体。入力を確かめ、検索し、資料を並べ、次の一手の案を作る。
// 生徒の入力や結果は保存しない（ログにも書かない）。

import { analyze, hasPersonalInfo, GLOSSARY } from './analyze.js';
import { searchWikipedia, searchJapanSearch, searchNdl, makeBudget, UpstreamError } from './sources.js';
import { buildPlans, REGISTERED_SITES } from './plans.js';

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const TIMEOUT = num(process.env.SEARCH_TIMEOUT_MS, 10000);
const MAX_REQ = num(process.env.MAX_UPSTREAM_REQUESTS, 12);
const RATE = num(process.env.RATE_LIMIT_PER_MIN, 120); // 学校は1クラスで1つの回線になりうるので、40人×3回ぶん
const MAX_LEN = 200;
const MAX_CARDS = 5;

// 1分ごとに消える回数カウンター（端末の区別にだけ使い、保存しない）
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref?.();
export function rateLimited(key) {
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  return n > RATE;
}

function validate(body) {
  const f = (k) => (typeof body?.[k] === 'string' ? body[k].trim() : '');
  const input = { question: f('question'), grade: f('grade'), tools: f('tools'), time: f('time'), tried: f('tried'), narrow: f('narrow') };
  if (!input.question) return { error: { status: 'bad_input', message: '問いを書いてください。' } };
  for (const [k, v] of Object.entries(input)) {
    if (v.length > MAX_LEN) return { error: { status: 'bad_input', message: `入力が長すぎます（${MAX_LEN}文字まで）。` } };
    if (hasPersonalInfo(v)) return { error: { status: 'personal_info', message: 'メールアドレスや電話番号のようなものが入っています。消してから、もう一度ためしてください。' } };
  }
  return { input };
}

// 資料と問いの語がどれだけ重なるか
// 語が、ほかの語の一部としてではなく出てくるか（セミ→セミナー、を外す）
export function hasWord(text, w) {
  let i = text.indexOf(w);
  while (i !== -1) {
    const next = text[i + w.length] || '';
    const prev = text[i - 1] || '';
    const kata = /[\p{Script=Katakana}ー]/u;
    const okNext = !(kata.test(w[w.length - 1]) && kata.test(next));
    const okPrev = !(kata.test(w[0]) && kata.test(prev));
    if (okNext && okPrev) return true;
    i = text.indexOf(w, i + 1);
  }
  return false;
}

function scoreAndMatch(r, a) {
  const hay = `${r.title} ${r.text}`;
  const inTitle = (w) => hasWord(r.title, w);
  const inAny = (w) => hasWord(hay, w);
  const subj = a.keywords.filter(inAny);
  const conc = a.concepts.filter(inAny);
  let score = subj.filter(inTitle).length * 3 + conc.filter(inTitle).length * 3 + subj.length + conc.length;
  // 公的機関・図書館・博物館など一次資料を優先
  if (r.source === 'japansearch') score += 1;
  if (r.source === 'ndl') score += 1;
  if (r.verified === 'content') score += 2;
  if (a.concepts.includes(r.title) || a.keywords.includes(r.title)) score += 3; // 題名がそのまま問いの語
  const elementary = /小/.test(a.grade || '');
  if (r.source === 'ndl' && r.meta.forKids) score += elementary ? 3 : 1;
  if (a.shape.type === 'change' && /地図|写真|地形|土地利用/.test(`${r.kind}${r.title}`)) score += 3;
  return { score, match: { subject: subj, concept: conc } };
}

function firstSentences(text, n = 2) {
  const parts = text.split(/(?<=。)/).filter((s) => s.trim());
  return parts.slice(0, n).join('').trim() || text;
}

// 資料カードに出す文。「資料に書いてあること」と「アプリの考え」を分ける
function toCard(r, a) {
  let shows;
  if (r.verified === 'content') shows = firstSentences(r.text);
  else if (r.verified === 'metadata') {
    shows = `${r.kind}「${r.title}」`;
    if (r.meta.contributor) shows += `（${r.meta.contributor}）`;
  } else {
    shows = `本「${r.title}」。${r.meta.ndcName ? `分類は「${r.meta.ndcName}」。` : ''}題名と出版の情報だけ確認できました。中身は図書館で確かめよう。`;
  }
  const words = [...new Set([...r.match.concept, ...r.match.subject])].slice(0, 2);
  let use;
  const w = words.map((x) => `「${x}」`).join('と');
  if (a.shape.type === 'change' && r.source === 'japansearch') {
    use = `${r.meta.period ? `${r.meta.period}ごろの` : '昔の'}ようすが分かる資料かもしれません。今の地図や写真と見比べるのに使えそう。`;
  } else if (r.match.concept.length && r.verified === 'content') {
    use = `${w}のしくみや意味が書いてあります。実験や観察の結果を考えるときの手がかりになりそう。`;
  } else if (r.source === 'ndl') {
    use = `${w || 'この問い'}についての本です。図書館で借りて、くわしく調べるのに使えそう。`;
  } else {
    use = `${w || 'この問い'}について書かれています。問いを調べる入り口になりそう。`;
  }
  const meta = {};
  if (r.meta.region) meta.region = r.meta.region;
  if (r.meta.period) meta.period = r.meta.period;
  return {
    id: r.id, source: r.source, kind: r.kind, title: r.title, publisher: r.publisher, url: r.url,
    shows, use, meta, verified: r.verified, match: r.match,
  };
}

// ウィキペディアには同時にたくさん問い合わせず、1つずつ順番に聞く（混み合いを避ける）
function wikiSequential(words, opts) {
  return async () => {
    const out = [];
    let firstErr = null;
    for (const w of words) {
      try { out.push(...(await searchWikipedia(w, opts))); } catch (e) { firstErr = firstErr || e; }
    }
    if (!out.length && firstErr) throw firstErr;
    return out;
  };
}

async function runRound(tasks) {
  const settled = await Promise.allSettled(tasks.map((t) => t()));
  const results = [];
  const errors = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') results.push(...s.value);
    else errors.push(s.reason instanceof UpstreamError ? s.reason : new UpstreamError('failed', 'unknown'));
  }
  return { results, errors, attempted: tasks.length };
}

function rankAndPick(raw, a) {
  const seenUrl = new Set();
  const seenTitle = new Set();
  const scored = [];
  for (const r of raw) {
    const key = r.title.split(/ [=:：] /)[0].replace(/\s|[・:：]/g, '');
    if (seenUrl.has(r.url) || seenTitle.has(key)) continue; // 同じ資料の重複を除く
    const { score, match } = scoreAndMatch(r, a);
    if (match.subject.length + match.concept.length === 0) continue; // 問いと関係のない資料は使わない
    // 公開資料（美術・写真など）は、テーマの用語が題名に入っているときだけ使う
    if (r.source === 'japansearch' && !match.concept.some((w) => !a.keywords.includes(w) && hasWord(r.title, w)) && !(a.place && r.title.includes(a.place))) continue;
    // 本は、テーマの用語（なければ問いの中心の語）が題名に入っているときだけ使う
    // 歴史・地理の本（2類）は、昔と今を比べる問いのときだけ使う
    if (r.source === 'ndl' && r.meta.ndc?.[0] === '2' && !['change', 'history'].includes(a.shape.type)) continue;
    if (r.source === 'ndl') {
      const need = a.concepts.length ? a.concepts : a.keywords.slice(0, 1);
      if (!need.some((w) => hasWord(r.title, w))) continue;
    }
    seenUrl.add(r.url);
    seenTitle.add(key);
    scored.push({ ...r, score, match });
  }
  scored.sort((x, y) => y.score - x.score);
  const picked = [];
  const perSource = {};
  for (const r of scored) {
    if ((perSource[r.source] || 0) >= 3) continue;
    perSource[r.source] = (perSource[r.source] || 0) + 1;
    picked.push(r);
    if (picked.length >= MAX_CARDS) break;
  }
  return picked;
}

function narrowingQuestion(a) {
  if (a.shape.type === 'change' && !/[都道府県市町村区]/.test(`${a.question} ${a.narrow || ''}`)) {
    return { text: '学校があるのは、どの市・町・村？ 分かると、その地域の古い地図を探しやすくなります（学校名は書かなくて大丈夫）。', placeholder: '例：○○市' };
  }
  if (a.broad) {
    const kw = a.keywords[0] || 'それ';
    return { text: `とくに知りたいのは、${kw}の何？（形・しくみ・くらし・歴史・数の変わり方 など）`, placeholder: '例：しくみ' };
  }
  return null;
}

function glossaryFor(texts) {
  const all = texts.join(' ');
  return Object.entries(GLOSSARY).filter(([w]) => all.includes(w)).map(([word, meaning]) => ({ word, meaning }));
}

function suggestionsFor(a) {
  const s = [];
  if (a.keywords.length) s.push(`「${a.keywords[0]}」だけにして、短い問いで探す`);
  if (a.concepts.length) s.push(`「${a.concepts[0]}」のような、教科書にのっている言葉で探す`);
  s.push('ひらがなで書いた言葉を、漢字やカタカナにしてみる（例：つばさ → 翼）');
  s.push('もっと広い言葉にする（例：プールの水 → 水）');
  return s;
}

export async function handleSearch(body) {
  const v = validate(body);
  if (v.error) return { httpStatus: 400, body: v.error };
  const input = v.input;
  const q = input.narrow ? `${input.question} ${input.narrow}` : input.question;
  const a = analyze({ ...input, question: q });
  a.grade = input.grade;
  a.narrow = input.narrow;
  a.toolsText = input.tools;

  const budget = makeBudget(MAX_REQ);
  const opts = { timeoutMs: TIMEOUT, budget };
  const place = (q.match(/[\p{Script=Han}\p{Script=Katakana}ー]+[都道府県市町村区]/u) || [])[0];
  a.place = place ? place.replace(/[都道府県市町村区]$/, '') : null;

  const useArchives = Boolean(a.themes[0]?.archives) || ['change', 'history', 'where'].includes(a.shape.type);
  // 1回目：切り口を変えた複数の検索語で、3つの検索先を同時に探す
  const W = [...new Set([...a.queries.concept.slice(0, 2), a.queries.subject[0]].filter(Boolean))];
  const tasks = [
    wikiSequential(W, opts),
    // 公開資料（地図・写真・記録）は、社会のテーマや「昔と今」「いつ」「どこ」の問いのときだけ探す
    ...(useArchives ? a.queries.data.slice(0, a.shape.type === 'change' ? 2 : 1).map((w) => () => searchJapanSearch(place ? `${w} ${place}` : w, opts, { type: a.shape.type === 'change' ? 'map' : undefined })) : []),
    ...(a.shape.type === 'change' ? [() => searchJapanSearch(place ? `${place} 空中写真` : '空中写真', opts, { type: 'photo' })] : []),
    ...[a.queries.subject[0] || a.queries.concept[0]].filter(Boolean).map((w) => () => searchNdl(w, opts)),
  ];
  const r1 = await runRound(tasks);
  let raw = r1.results;
  let errors = r1.errors;
  let attempted = r1.attempted;
  let picked = rankAndPick(raw, a);
  let retried = false;

  // 足りなければ、切り口を変えて1回だけ探し直す
  if (picked.length < 3 && a.retry.length) {
    retried = true;
    const words = a.retry.filter((w) => !W.includes(w)).slice(0, 2);
    const t2 = [
      ...(words.length ? [wikiSequential(words, opts)] : []),
      ...(a.concepts[0] ? [() => searchNdl(a.concepts[0], opts)] : []),
      ...(a.keywords[0] && useArchives ? [() => searchJapanSearch(a.keywords[0], opts)] : []),
    ];
    const r2 = await runRound(t2);
    raw = raw.concat(r2.results);
    errors = errors.concat(r2.errors);
    attempted += r2.attempted;
    picked = rankAndPick(raw, a);
  }

  const failedSources = [...new Set(errors.map((e) => e.source))];
  const allFailed = errors.length >= attempted && attempted > 0;
  if (allFailed) {
    const kinds = errors.map((e) => e.kind);
    const status = kinds.includes('rate_limit') ? 'rate_limit' : kinds.every((k) => k === 'timeout') ? 'timeout' : 'search_failed';
    const message = {
      rate_limit: '検索先が混み合っていて、いまは使えませんでした（利用の上限）。少し時間をおいて、もう一度ためしてください。',
      timeout: '検索先からの返事が時間内に来ませんでした（タイムアウト）。もう一度ためしてください。',
      search_failed: '検索先につながりませんでした。インターネットにつながっているか確かめて、もう一度ためしてください。',
    }[status];
    return { httpStatus: 502, body: { status, message, retryable: true } };
  }

  const cards = picked.map((r) => toCard(r, a));
  const { plans, safetyNote } = buildPlans(a, picked);
  const registered = [...new Set(plans.flatMap((p) => p.registered || []))].map((k) => ({ id: k, ...REGISTERED_SITES[k] }));

  const textForGlossary = [...cards.map((c) => `${c.title} ${c.shows} ${c.use}`), ...plans.map((p) => JSON.stringify(p))];
  return {
    httpStatus: 200,
    body: {
      status: cards.length ? 'ok' : 'no_sources',
      message: cards.length ? null : '問いに合う資料が見つかりませんでした（出典0件）。下の方法で検索語を変えて、もう一度ためしてください。',
      suggestions: cards.length ? [] : suggestionsFor(a),
      partial: failedSources.length ? { sources: failedSources } : null,
      searched: { queries: [...new Set([...W, ...a.queries.data.slice(0, 1)])], requests: budget.used, retried },
      narrowing: narrowingQuestion(a),
      cards,
      plans,
      safetyNote,
      registered,
      glossary: glossaryFor(textForGlossary),
      analysis: { type: a.shape.type, keywords: a.keywords },
    },
  };
}
