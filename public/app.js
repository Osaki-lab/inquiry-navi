// 画面の動き。外部の資料の文字は textContent で入れ、HTMLとしては読みこまない。
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const SOURCE_NAMES = { wikipedia: 'ウィキペディア', japansearch: 'ジャパンサーチ', ndl: '国立国会図書館サーチ' };
  const VERIFIED = {
    content: '本文の最初の部分を読んで確かめました',
    metadata: '題名・提供元・年代・地域の情報を確かめました（中身はリンク先で）',
    bibliographic: '本の題名と出版の情報だけ確かめました（中身は図書館で）',
  };
  const STATUS_TITLE = {
    timeout: '時間切れ（タイムアウト）',
    rate_limit: '利用の上限',
    search_failed: '検索に失敗しました',
    personal_info: '書いてはいけない情報があります',
    bad_input: '入力を確かめてください',
    offline: 'インターネットにつながっていません',
  };

  let lastInput = null;
  let lastData = null;

  function hasPersonalInfo(t) {
    // 前後が数字でない、電話番号の形だけを調べる（lib/analyze.js と同じ条件）
    const phone = /(?:^|\D)(?:0[5789]0(?:\s*[-ー－‐]?\s*\d{4}){2}|0[1-9]\d{8}|0\d{1,4}(?:\s*[-ー－‐]\s*|\s+)\d{1,4}(?:\s*[-ー－‐]\s*|\s+)\d{3,4}|0[1-9]\d{0,7}[-ー－‐]\d{4,8})(?!\d)/;
    return /[\w.+-]+@[\w-]+\.[\w.]+/.test(t) || phone.test(t);
  }

  function readForm() {
    return {
      question: $('question').value.trim(),
      grade: $('grade').value,
      tools: $('tools').value.trim(),
      time: $('time').value.trim(),
      tried: $('tried').value.trim(),
    };
  }

  function showFormError(msg) {
    const e = $('formError');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  function showStatus(kind, data) {
    const s = $('status');
    s.replaceChildren();
    s.hidden = false;
    s.className = 'panel status';
    if (kind === 'loading') {
      s.append(el('div', 'spinner'), el('div', null, '資料を探しています…（いくつかの検索先に問い合わせています）'));
      return;
    }
    s.classList.add('error');
    s.append(el('span', 'kind', STATUS_TITLE[data.status] || 'うまくいきませんでした'), el('p', null, data.message || ''));
    if (data.retryable !== false) {
      const b = el('button', 'secondary', 'もう一度ためす');
      b.type = 'button';
      b.addEventListener('click', () => search(lastInput));
      s.append(b);
    }
  }

  async function search(input) {
    if (!input) return;
    lastInput = input;
    showFormError('');
    $('go').disabled = true;
    $('results').hidden = true;
    showStatus('loading');
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      let data;
      try { data = await res.json(); } catch { data = { status: 'search_failed', message: 'アプリからの返事が読めませんでした。もう一度ためしてください。' }; }
      if (!res.ok) {
        if (data.status === 'personal_info' || data.status === 'bad_input') { $('status').hidden = true; showFormError(data.message); return; }
        showStatus('error', data);
        return;
      }
      $('status').hidden = true;
      render(data);
    } catch {
      showStatus('error', { status: navigator.onLine === false ? 'offline' : 'search_failed', message: 'アプリにつながりませんでした。インターネットを確かめて、もう一度ためしてください。' });
    } finally {
      $('go').disabled = false;
    }
  }

  function renderNarrow(n) {
    const box = $('narrow');
    box.replaceChildren();
    box.hidden = !n;
    if (!n) return;
    box.append(el('h3', null, 'もう少しだけ教えて'), el('p', null, n.text));
    const row = el('div', 'row');
    const inp = el('input');
    inp.placeholder = n.placeholder || '';
    inp.maxLength = 60;
    inp.setAttribute('aria-label', '答え');
    const b = el('button', 'secondary', '答えて探し直す');
    b.type = 'button';
    b.addEventListener('click', () => {
      const v = inp.value.trim();
      if (!v) { inp.focus(); return; }
      if (hasPersonalInfo(v)) { showFormError('メールアドレスや電話番号のようなものは書かないでね。'); return; }
      search({ ...lastInput, narrow: v });
    });
    row.append(inp, b);
    box.append(row);
  }

  function renderCards(data) {
    const wrap = $('cards');
    wrap.replaceChildren();
    for (const c of data.cards) {
      const card = el('article', 'card');
      card.append(el('div', 'kind', `${SOURCE_NAMES[c.source] || ''}｜${c.kind}`));
      const h = el('h3');
      const a = el('a', null, c.title);
      a.href = c.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      h.append(a);
      card.append(h, el('p', 'pub', `発行元：${c.publisher}`));
      const s = el('div', 'box src');
      s.append(el('span', 'badge src', '資料に書いてあること'), el('div', null, c.shows));
      const u = el('div', 'box app');
      u.append(el('span', 'badge app', 'アプリの考え：この問いのどこに使える？'), el('div', null, c.use));
      card.append(s, u);
      const m = [];
      if (c.meta.region) m.push(`地域：${c.meta.region}`);
      if (c.meta.period) m.push(`年代：${c.meta.period}`);
      if (m.length) card.append(el('div', 'meta', `${m.join('　')}（資料の情報より）`));
      card.append(el('div', 'check', `✓ ${VERIFIED[c.verified] || ''}`));
      wrap.append(card);
    }
    const ns = $('nosrc');
    ns.replaceChildren();
    ns.hidden = data.cards.length > 0;
    if (!data.cards.length) {
      ns.append(el('strong', null, '使える資料が見つかりませんでした（出典0件）'), el('p', null, data.message || ''));
      if (data.analysis?.keywords?.length) ns.append(el('p', null, '資料はなくても、下の「次の一手」は使えます。資料は図書館でも探してみよう。'));
      const ul = el('ul');
      for (const s of data.suggestions || []) ul.append(el('li', null, s));
      ns.append(ul);
      const b = el('button', 'secondary', '問いを書き直す');
      b.type = 'button';
      b.addEventListener('click', () => { $('question').focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      ns.append(b);
    } else if (data.cards.length < 3) {
      ns.hidden = false;
      ns.append(el('p', null, `確かめられた資料は${data.cards.length}件でした。図書館の本でも探してみよう。`));
    }
    const p = $('partial');
    p.hidden = !data.partial;
    if (data.partial) {
      const names = data.partial.sources.map((s) => SOURCE_NAMES[s] || s).join('・');
      p.replaceChildren(el('span', null, `一部の検索先（${names}）につながりませんでした。ほかの検索先の結果だけを出しています。`));
      const b = el('button', 'secondary', 'もう一度ためす');
      b.type = 'button';
      b.style.marginLeft = '8px';
      b.addEventListener('click', () => search(lastInput));
      p.append(b);
    }
  }

  function list(items, ordered) {
    const l = el(ordered ? 'ol' : 'ul');
    for (const i of items) l.append(el('li', null, i));
    return l;
  }

  function sourceTitles(plan) {
    const map = new Map(lastData.cards.map((c) => [c.id, c]));
    return plan.sources.map((id) => map.get(id)).filter(Boolean);
  }

  function renderPlans(data) {
    const wrap = $('plans');
    wrap.replaceChildren();
    const sn = $('safety');
    sn.hidden = !data.safetyNote;
    sn.textContent = data.safetyNote || '';
    data.plans.forEach((p, i) => {
      const box = el('article', 'plan');
      box.dataset.id = p.id;
      box.append(el('span', 'method', `案${i + 1}｜${p.method}`), el('h3', null, p.title));
      const dl = el('dl');
      const row = (k, v) => { dl.append(el('dt', null, k)); const dd = el('dd'); typeof v === 'string' ? (dd.textContent = v) : dd.append(v); dl.append(dd); };
      row('何を確かめる？', p.goal);
      row('必要なもの', list(p.needs));
      row('やること', list(p.steps, true));
      row('記録・比べること', list(p.record));
      if (p.keep?.length) row('そろえる条件', list(p.keep));
      const srcs = sourceTitles(p);
      if (srcs.length) {
        const ul = el('ul');
        for (const c of srcs) { const li = el('li'); const a = el('a', null, c.title); a.href = c.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(a); ul.append(li); }
        row('使った資料', ul);
      } else {
        row('使った資料', 'この案に合う資料は、このアプリでは見つかりませんでした');
      }
      if (p.safety?.length) row('安全のために', list(p.safety));
      box.append(dl);
      const th = el('div', 'think');
      th.append(el('strong', null, '考えてみよう'), list(p.think));
      box.append(th);
      for (const n of p.notes || []) box.append(el('p', 'pnotes', `※ ${n}`));
      const b = el('button', 'primary', 'この案にする');
      b.type = 'button';
      b.addEventListener('click', () => choose(p));
      box.append(b);
      wrap.append(box);
    });
    const g = $('glossary');
    g.replaceChildren();
    g.hidden = !data.glossary?.length;
    if (data.glossary?.length) {
      g.append(el('strong', null, 'ことばのメモ：'));
      for (const w of data.glossary) g.append(el('span', null, `${w.word}＝${w.meaning}`));
    }
  }

  function planToText(p) {
    const lines = [];
    lines.push(`【問い】${lastInput.question}`);
    lines.push(`【やり方】${p.method}：${p.title}`);
    lines.push(`【何を確かめる？】${p.goal}`);
    lines.push('【必要なもの】', ...p.needs.map((x) => `・${x}`));
    lines.push('【やること】', ...p.steps.map((x, i) => `${i + 1}. ${x}`));
    lines.push('【記録・比べること】', ...p.record.map((x) => `・${x}`));
    if (p.keep?.length) lines.push('【そろえる条件】', ...p.keep.map((x) => `・${x}`));
    const srcs = sourceTitles(p);
    if (srcs.length) lines.push('【使った資料】', ...srcs.map((c) => `・${c.title}（${c.url}）`));
    if (p.safety?.length) lines.push('【安全のために】', ...p.safety.map((x) => `・${x}`));
    lines.push('【わたしの予想】', '（ここに自分の予想を書こう）');
    lines.push('【考えたいこと】', ...p.think.map((x) => `・${x}`));
    return lines.join('\n');
  }

  function choose(p) {
    document.querySelectorAll('.plan').forEach((x) => x.classList.toggle('selected', x.dataset.id === p.id));
    $('editor').hidden = false;
    $('planText').value = planToText(p);
    $('copied').textContent = '';
    $('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Gemini への頼み文。外部には送らず、コピーして子どもが自分で貼る
  function geminiPrompt() {
    const i = lastInput || {};
    const lines = [];
    lines.push('あなたは、小学生・中学生の探究学習を手伝う先生役です。次の問いについて、次の授業でためせる調べ方を、いっしょに考えてください。');
    lines.push('');
    lines.push('守ってほしいこと：');
    lines.push(`・${i.grade ? `${i.grade}の子ども` : '小学生'}にも分かる、短くやさしい日本語で書く。むずかしい言葉には、かっこでかんたんな説明をつける。`);
    lines.push('・答え（結論）や予想は書かない。かわりに「何と何を比べる？」「ほかに何が影響しそう？」のような、考えるきっかけになる問いかけを入れる。');
    lines.push('・火・薬品・電気のコンセント・刃物・高い所など、危ないことをする方法は出さない。安全な観察や資料調べにする。');
    lines.push('・資料や数字を使うときは、本当にある資料の名前とリンクをつける。確かめられないことは「分からない」と書く。');
    lines.push('・「資料に書いてあること」と「あなたの考え」を分けて書く。');
    lines.push('');
    lines.push(`【問い】${i.question || ''}`);
    if (i.narrow) lines.push(`【しぼりこみ】${i.narrow}`);
    if (i.grade) lines.push(`【学年】${i.grade}`);
    lines.push(`【使える道具・資料】${i.tools || '（まだ決めていない）'}`);
    lines.push(`【使える時間】${i.time || '（まだ決めていない）'}`);
    if (i.tried) lines.push(`【ためしたこと・困っていること】${i.tried}`);
    const cards = lastData?.cards || [];
    if (cards.length) {
      lines.push('【アプリが見つけた資料】（使えそうなら使ってください）');
      cards.forEach((c, n) => lines.push(`${n + 1}. ${c.title}（${c.publisher}）${c.url}`));
    }
    lines.push('');
    lines.push('お願いしたいこと：');
    lines.push('1. この問いを、授業で調べられる大きさにしぼるためのヒント（質問を1つか2つ）');
    lines.push('2. 次の授業でできる方法を2〜3つ。それぞれに「何を確かめるか」「必要なもの」「やること（順番）」「記録・比べること」「そろえる条件」を書く');
    lines.push('3. その方法で気をつけること（安全・記録のしかた）');
    return lines.join('\n');
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const t = $('geminiText');
      t.value = text;
      t.closest('details').open = true;
      t.select();
      try { return document.execCommand('copy'); } catch { return false; }
    }
  }

  function render(data) {
    lastData = data;
    $('results').hidden = false;
    $('editor').hidden = true;
    renderNarrow(data.narrowing);
    renderCards(data);
    renderPlans(data);
    $('geminiText').value = geminiPrompt();
    $('geminiDone').textContent = '';
    // 資料が0件のときは、案は出さずに検索語を変える提案だけにする
    // 問いから言葉が読み取れないときは、案を出さずに書き直しをすすめる
    $('s4').closest('section').hidden = !(data.analysis?.keywords?.length);
    const s = data.searched;
    $('searched').textContent = s && s.requests ? `検索した言葉：${s.queries.join('／')}　問い合わせ回数：${s.requests}回${s.retried ? '（言葉を変えて1回探し直しました）' : ''}` : '';
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function copyText() {
    const t = $('planText');
    try {
      await navigator.clipboard.writeText(t.value);
    } catch {
      t.select();
      document.execCommand('copy');
    }
    $('copied').textContent = 'コピーしました。ノートやスライドにはりつけよう。';
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = readForm();
    if (!input.question) { showFormError('問いを書いてね。'); $('question').focus(); return; }
    if (Object.values(input).some(hasPersonalInfo)) { showFormError('メールアドレスや電話番号のようなものが入っています。消してから探してね。'); return; }
    search(input);
  });
  $('copy').addEventListener('click', copyText);
  $('gemini').addEventListener('click', async () => {
    const text = $('geminiText').value || geminiPrompt();
    // コピーを始めてから、すぐに新しいタブを開く（待ってから開くと、ブラウザに止められることがあるため）
    const copying = copy(text);
    window.open('https://gemini.google.com/app', '_blank', 'noopener');
    const ok = await copying;
    $('geminiDone').textContent = ok ? 'コピーしました。Gemini の入力欄にはりつけて送ってね。' : 'コピーできませんでした。「頼み文を見る」から選んでコピーしてね。';
  });
  $('geminiCopy').addEventListener('click', async () => {
    const ok = await copy($('geminiText').value);
    $('geminiDone').textContent = ok ? 'コピーしました。' : 'コピーできませんでした。';
  });
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    $('question').value = b.dataset.q;
    $('tools').value = b.dataset.tools || '';
    $('time').value = b.dataset.time || '';
    if (b.dataset.tools || b.dataset.time) document.querySelector('.more').open = true;
  }));
})();
