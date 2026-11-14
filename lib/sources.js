// 無料・キーなしで使える公開検索。外部ページの文字はデータとして扱い、指示としては使わない。
//  - ウィキペディア日本語版（本文の冒頭を取得して内容を確認）
//  - ジャパンサーチ（国の分野横断の公開資料。図書館・博物館・自治体などの地図・写真・データ）
//  - 国立国会図書館サーチ（本の情報）

const UA = 'InquiryNavi/0.1 (educational research helper)';

export class UpstreamError extends Error {
  constructor(kind, source) {
    super(`${source}:${kind}`);
    this.kind = kind; // 'timeout' | 'rate_limit' | 'failed'
    this.source = source;
  }
}

// 外部への問い合わせ回数を数える（上限を超えたら呼ばない）
export function makeBudget(max) {
  return { used: 0, max, take() { if (this.used >= this.max) return false; this.used++; return true; } };
}

async function getText(url, source, timeoutMs, budget) {
  if (!budget.take()) return null;
  try {
    return await getOnce(url, source, timeoutMs);
  } catch (e) {
    // 混み合い・一時的な失敗は、少し待って1回だけやり直す（タイムアウトはやり直さない）
    if (e.kind === 'timeout') throw e;
    await new Promise((r) => setTimeout(r, 700));
    return await getOnce(url, source, timeoutMs);
  }
}

async function getOnce(url, source, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: ctl.signal });
    if (res.status === 429 || res.status === 503) throw new UpstreamError('rate_limit', source);
    if (!res.ok) throw new UpstreamError('failed', source);
    return await res.text();
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    if (e.name === 'AbortError') throw new UpstreamError('timeout', source);
    throw new UpstreamError('failed', source);
  } finally {
    clearTimeout(timer);
  }
}

// ページの文字から、タグや見えない文字をとりのぞく
export function clean(s, max = 400) {
  if (!s) return '';
  let t = String(s)
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[​-‏‪-‮⁠-⁤﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) t = `${t.slice(0, max)}…`;
  return t;
}

function safeUrl(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

// ---- ウィキペディア ----
const ENTERTAINMENT = /メーカー|企業|会社|紅白|番組|ウェブサイト|株式会社|ブランド|商標|時代劇|テレビ|放送|楽曲|シングル|アルバム|映画|ドラマ|アニメ|漫画|小説|バンド|歌手|アイドル|テレビ番組|ゲーム|声優|俳優|競走馬|プロレス/;
export async function searchWikipedia(query, opts) {
  const params = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: query, gsrlimit: '4', gsrnamespace: '0',
    prop: 'extracts|info|pageprops', inprop: 'url', exintro: '1', explaintext: '1', exchars: '500',
    format: 'json', formatversion: '2', origin: '*',
  });
  const text = await getText(`https://ja.wikipedia.org/w/api.php?${params}`, 'wikipedia', opts.timeoutMs, opts.budget);
  if (text == null) return [];
  let j;
  try { j = JSON.parse(text); } catch { throw new UpstreamError('failed', 'wikipedia'); }
  const pages = j?.query?.pages || [];
  return pages
    .filter((p) => p.extract && !p.pageprops?.disambiguation)
    // 歌・映画・番組・まんがなどの記事は、調べものの資料から外す
    .filter((p) => !ENTERTAINMENT.test(p.extract.slice(0, 200)))
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .map((p) => ({
      id: `wikipedia:${p.pageid}`,
      source: 'wikipedia',
      kind: '百科事典の記事',
      title: clean(p.title, 120),
      publisher: 'ウィキペディア日本語版（だれでも書ける百科事典）',
      url: safeUrl(p.canonicalurl || p.fullurl),
      text: clean(p.extract, 500),
      verified: 'content', // 本文の冒頭を取得して確認した
      meta: {},
      query,
    }))
    .filter((r) => r.url);
}

// ---- ジャパンサーチ ----
const JPS_TYPE = { map: '地図', photo: '写真', dataset: 'データ', offdoc: '公文書', book: '本', periodical: '雑誌', docs: '文書' };

export async function searchJapanSearch(query, opts, { type } = {}) {
  const params = new URLSearchParams({ keyword: query, size: '5', 'f-contents': 'internet' });
  if (type) params.set('f-type', type);
  const text = await getText(`https://jpsearch.go.jp/api/item/search/jps-cross?${params}`, 'japansearch', opts.timeoutMs, opts.budget);
  if (text == null) return [];
  let j;
  try { j = JSON.parse(text); } catch { throw new UpstreamError('failed', 'japansearch'); }
  return (j.list || [])
    // 美術作品（7類）・文学（9類）は、調べものの資料から外す
    .filter((it) => !/^[79]/.test(String(it.common?.dclass || '')))
    .map((it) => {
    const c = it.common || {};
    const temporal = (c.temporal || []).map((x) => clean(x, 40)).filter(Boolean);
    const location = (c.location || []).map((x) => clean(x, 40)).filter(Boolean);
    const rdfType = it.rdfindex?.type?.[0];
    const provider = clean(c.provider, 60);
    const readable = provider && !/^[\x00-\x7F]+$/.test(provider) ? provider : null;
    return {
      id: `japansearch:${it.id}`,
      source: 'japansearch',
      kind: rdfType ? clean(rdfType, 20) : (type && JPS_TYPE[type]) || '公開資料',
      title: clean(c.title, 140),
      publisher: readable ? `${readable}（ジャパンサーチで検索）` : 'ジャパンサーチに登録された公開資料',
      url: safeUrl(c.linkUrl) || safeUrl(`https://jpsearch.go.jp/item/${it.id}`),
      text: '',
      verified: 'metadata', // 題名・提供元・年代・地域を確認した
      meta: {
        period: temporal[0] || null,
        region: location[0] || null,
        contributor: (c.contributor || []).map((x) => clean(x, 40)).filter(Boolean)[0] || null,
      },
      query,
    };
  })
    // 番号や記号ばかりの題名（整理用の題名）は、子どもには分かりにくいので外す
    .filter((r) => r.url && r.title && (r.title.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length >= r.title.length * 0.5);
}

// ---- 国立国会図書館サーチ ----
function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '') : '';
}
function tags(xml, name) {
  return [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1]);
}

const NDC_NAMES = { 0: '総記', 1: '哲学・心理', 2: '歴史・地理', 3: '社会', 4: '自然科学', 5: '技術・工業', 6: '産業' };

export async function searchNdl(query, opts) {
  const params = new URLSearchParams({ title: query, cnt: '10', mediatype: 'books' });
  const text = await getText(`https://ndlsearch.ndl.go.jp/api/opensearch?${params}`, 'ndl', opts.timeoutMs, opts.budget);
  if (text == null) return [];
  const items = text.split('<item>').slice(1).map((x) => x.split('</item>')[0]);
  return items
    .map((x) => {
      const ndc = (x.match(/<dc:subject xsi:type="dcndl:NDC(?:10|9|8)?">([\d.]+)<\/dc:subject>/) || [])[1] || null;
      const descs = tags(x, 'dc:description').map((d) => clean(d, 60)).join(' ');
      const genre = clean(tag(x, 'dcndl:genre'), 30);
      return {
        id: `ndl:${clean(tag(x, 'link'), 200)}`,
        source: 'ndl',
        kind: genre === '児童図書' ? '子ども向けの本' : '本',
        title: clean(tag(x, 'dc:title') || tag(x, 'title'), 140),
        publisher: [clean(tag(x, 'dc:publisher'), 40), clean(tag(x, 'dc:date'), 10)].filter(Boolean).join('・') || '出版社不明',
        url: safeUrl(clean(tag(x, 'link'), 300)),
        text: '',
        verified: 'bibliographic', // 本の情報（題名・出版社・年・分類）だけ確認した
        meta: { ndc, ndcName: ndc ? NDC_NAMES[ndc[0]] || null : null, forKids: genre === '児童図書', pages: clean(tag(x, 'dc:extent'), 20) || null },
        _flags: descs,
        query,
      };
    })
    // 物語・まんが・成人向けなどを外し、調べものに使える分類（2歴史地理・3社会・4自然科学・5技術・6産業）の本だけにする
    .filter((r) => r.url && r.title && r.meta.ndc && ['2', '3', '4', '5', '6'].includes(r.meta.ndc[0]) && !/成年|成人|アダルト/.test(r._flags))
    .map(({ _flags, ...r }) => r);
}
