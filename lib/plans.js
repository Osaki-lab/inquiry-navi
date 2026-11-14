// 「次の一手」の案を、問いの型ごとのひな形から組み立てる（AIは使わない）。
// 予想や考察の結論は書かず、考えるきっかけ（問いかけ）を残す。

const GENERIC_KEEP = ['変える条件以外（材料・大きさ・場所・やり方）は同じにする'];

// 国土地理院の地図サイト。検索結果ではなく、アプリに登録した「道具」として示す。
export const REGISTERED_SITES = {
  gsimap: { title: '地理院地図（国土地理院）', url: 'https://maps.gsi.go.jp/', note: '今の地図と、年代ごとの空中写真を切りかえて見られる' },
};

function schedule(minutes) {
  const total = minutes || 45;
  const r5 = (x) => Math.max(5, Math.round(x / 5) * 5);
  const prep = r5(total * 0.2);
  const end = r5(total * 0.25);
  const main = Math.max(5, total - prep - end);
  return { total, prep, main, end, assumed: !minutes };
}

function toolList(analysis, fallback) {
  const entered = analysis.toolsText ? analysis.toolsText.split(/[、,，\s]+/).filter(Boolean) : [];
  if (entered.length) return { items: entered, assumed: false };
  return { items: fallback, assumed: true };
}

function pickSources(sources, pred, n = 2) {
  return sources.filter(pred).slice(0, n).map((s) => s.id);
}

function conditionsNote(t, tools) {
  const notes = [];
  if (tools.assumed) notes.push('道具の入力がないので、必要なものは「例」です。学校にあるか先生と確かめよう。');
  if (t.assumed) notes.push(`時間の入力がないので、${t.total}分くらいを目安にしています。`);
  return notes;
}

function measuresFrom(analysis) {
  const fromTools = analysis.tools.map((t) => t.measure);
  const fromThemes = analysis.themes.slice(0, 2).flatMap((t) => t.measures);
  return [...new Set([...fromTools, ...fromThemes])];
}

function safetyFrom(analysis) {
  return [...new Set(analysis.themes.slice(0, 2).flatMap((t) => t.safety))];
}

function keepFrom(analysis) {
  const k = analysis.themes.slice(0, 2).flatMap((t) => t.keep);
  return k.length ? k : GENERIC_KEEP;
}

// 測るものから、必要な道具を考える
function toolsFor(measures) {
  const m = measures.join(' ');
  const out = [];
  if (/温度|気温|体温/.test(m)) out.push('温度計');
  if (/距離|長さ|高さ|草たけ|大きさ|深さ/.test(m)) out.push('メジャーかものさし');
  if (/時間|日数|1往復/.test(m)) out.push('ストップウォッチ（日数ならカレンダー）');
  if (/グラム|重さ|量/.test(m)) out.push('はかり');
  if (/写真|色|形|ようす/.test(m)) out.push('タブレット（写真をとる）');
  out.push('記録用紙');
  return [...new Set(out)];
}

function factorsFrom(a) {
  const f = [...new Set(a.themes.slice(0, 2).flatMap((t) => t.factors || []))];
  return f.length ? f : ['量', '温度', '時間', '場所', '大きさ', '明るさ'];
}

const GENERIC_MEASURES = ['数（いくつ・何回）', '長さ・大きさ', 'かかった時間', '見た目のようす（写真）'];

// ---- 型ごとの案 ----

function compareExperiment(a, sources, t) {
  const { a: A, b: B } = a.shape;
  const ms = measuresFrom(a);
  const measures = ms.length ? ms.slice(0, 4) : ['見た目（色・形）', '大きさや重さ', '手ざわり・におい'];
  const tools = toolList(a, a.themes[0]?.id === 'water' ? ['透明なコップ2つ', '白い紙', 'ラベル用シール', '記録用紙かタブレット'] : toolsFor(measures));
  return {
    method: '測って比べる',
    title: `${A}と${B}を、同じやり方で測って比べる`,
    goal: `${A}と${B}で、ちがいがあるのはどこか`,
    needs: tools.items,
    steps: [
      `【${t.prep}分】${A}と${B}を同じ入れ物・同じ量だけ用意し、ラベルをはる`,
      `【${t.main}分】決めた項目を、同じ順番・同じやり方で両方とも測る。1つの項目を2〜3回測る`,
      `【${t.end}分】表に書いた結果を見比べて、気づいたことを書く`,
    ],
    record: [`表をつくる：たて＝測る項目、よこ＝「${A}」「${B}」`, ...measures.map((m) => `測る項目：${m}`)],
    keep: keepFrom(a),
    think: ['何と何を比べる？ そろえておくことは何？', '測る前に、予想を書いておこう', 'ちがいが出たら、ほかに何が影響しそう？'],
    sources: pickSources(sources, (s) => s.match.concept),
    notes: conditionsNote(t, tools),
  };
}

function compareObserve(a, sources, t) {
  const { a: A, b: B } = a.shape;
  return {
    method: '観察',
    title: `${A}と${B}を、よく見て比べる`,
    goal: `${A}と${B}の見た目のほかに、ちがうところはあるか`,
    needs: a.themes[0]?.id === 'water' ? ['透明なコップ2つ', '白い紙', 'ルーペ（あれば）', 'タブレット（写真をとる）'] : ['タブレット（写真をとる）', 'ルーペ（あれば）', '記録用紙'],
    steps: [
      `【${t.prep}分】比べる観点を決める（例：${(a.themes[0]?.measures || ['見た目', '手ざわり', 'まわりのようす']).slice(0, 3).map((m) => m.replace(/（.*）/, '')).join('・')}）`,
      `【${t.main}分】両方を同じ向き・同じ明るさで写真にとり、観点ごとに気づいたことを書く`,
      `【${t.end}分】写真を並べて見比べ、「同じところ」「ちがうところ」に分けて書く`,
    ],
    record: ['観点ごとに「同じ」「ちがう」を書く表', '写真（同じ明るさ・同じ向きでとる）'],
    keep: ['とる時刻と明るさ', 'コップに入れる量'],
    think: ['見ただけで分からないちがいは、どうすれば分かる？', '場所や時間が変わると、結果も変わりそう？'],
    sources: pickSources(sources, (s) => s.match.subject),
    notes: conditionsNote(t, { assumed: false }),
  };
}

// 結果が「〜なる」のような文なら「〜か」、ことばなら「〜」をつけて読みやすくする
function asCompare(outcome) {
  return /[るいた]$/.test(outcome) ? `${outcome}か` : outcome;
}

function conditionExperiment(a, sources, t) {
  const { target, factor } = a.shape;
  const outcome = asCompare(a.shape.outcome);
  const ms = measuresFrom(a);
  const tools = toolList(a, a.themes[0]?.id === 'flight' ? ['メジャー（巻き尺）', 'ビニールテープ（投げる線・目印）', '記録用紙かタブレット'] : toolsFor(ms.length ? ms : GENERIC_MEASURES));
  return {
    method: '実験',
    title: `${factor}だけを変えて、${outcome}を比べる`,
    goal: /か$/.test(outcome) ? `${factor}で、${outcome}` : `${factor}を変えると、${outcome}は変わるのか`,
    needs: tools.items,
    steps: [
      factor.startsWith('「') ? `【${t.prep}分】${factor}だけがちがう組を2つ用意する（ほかは同じにする）` : `【${t.prep}分】${factor}だけがちがう${target}を2〜3種類つくる（ほかは同じにする）`,
      `【${t.main}分】1種類につき3回以上ためし、${outcome}を毎回記録する`,
      `【${t.end}分】種類ごとに結果を並べて、ちがいがあるかを見る`,
    ],
    record: [
      `変える条件：${factor}（何種類にするか決める）`,
      `測るもの：${ms[0] || outcome}`,
      '表をつくる：たて＝種類、よこ＝1回目・2回目・3回目',
    ],
    keep: keepFrom(a),
    think: ['変えるのは1つだけになっている？', 'ほかに何が影響しそう？', '何回やったら「ちがう」と言えそう？'],
    sources: pickSources(sources, (s) => s.match.concept || s.match.subject),
    notes: conditionsNote(t, tools),
  };
}

function conditionObserve(a, sources, t) {
  const { target } = a.shape;
  const outcome = a.shape.outcome;
  return {
    method: '観察',
    title: `${target}のようすを動画でとって、くわしく見る`,
    goal: `${target}をよく見ると、どんなようすが見られるか`,
    needs: ['タブレット（動画をとる）', '目印になるもの'],
    steps: [
      `【${t.prep}分】とる場所と向きを決め、目印を置く`,
      `【${t.main}分】何回か動画をとり、スロー再生で動きを見る`,
      `【${t.end}分】気づいたことを絵や言葉でかく`,
    ],
    record: ['動画の番号ごとに、気づいた動きを書く', 'くり返し出てきた動きに印をつける'],
    keep: ['とる位置と向き'],
    think: ['うまくいくときと、いかないときのちがいは？', '次の実験で、何を変えてみたい？'],
    sources: pickSources(sources, (s) => s.match.subject),
    notes: conditionsNote(t, { assumed: false }),
  };
}

function changeMaps(a, sources, t) {
  const subject = a.shape.subject || 'まちのようす';
  const mapIds = pickSources(sources, (s) => s.source === 'japansearch' || /地図|写真/.test(s.kind) || /地図|図$|写真|土地利用|地形/.test(s.title), 3);
  return {
    method: '資料比較',
    title: '昔と今の地図・写真を見比べる',
    goal: `${subject}は、昔と今でどこが変わったか`,
    needs: ['昔の地図か空中写真（下の「使った資料」や図書館で探す）', `${REGISTERED_SITES.gsimap.title}：${REGISTERED_SITES.gsimap.url}（${REGISTERED_SITES.gsimap.note}）`, '色えんぴつ・記録用紙'],
    steps: [
      `【${t.prep}分】比べる年代を2つ決め、学校を中心に同じ広さの範囲を決める`,
      `【${t.main}分】それぞれの地図で、田畑・家・店・工場・公園・道路などに色をぬる`,
      `【${t.end}分】2枚を並べて、増えたもの・減ったもの・変わらないものに分ける`,
    ],
    record: ['表をつくる：たて＝使われ方（田畑・家・道路…）、よこ＝昔・今', '変わった場所に印をつけた地図'],
    keep: keepFrom(a),
    think: ['いつといつを比べる？', '変わったものと、変わらないものは？', 'なぜ変わったのか、ほかの資料で確かめられる？'],
    sources: mapIds,
    registered: ['gsimap'],
    notes: [...conditionsNote(t, { assumed: false }), '地理院地図はアプリに登録してあるサイトで、検索結果ではありません。'],
  };
}

function changeInterview(a, sources, t) {
  return {
    method: '聞き取り',
    title: '昔のようすを知っている人に聞く',
    goal: '地図にのっていない、昔のくらしやようすはどうだったか',
    needs: ['聞きたいことのメモ', '記録用紙'],
    steps: [
      `【${t.prep}分】聞きたいことを3つ決める（例：何があったか・何をして遊んだか・いつごろ変わったか）`,
      `【${t.main}分】家の人や地域の人に聞いて、答えをメモする`,
      `【${t.end}分】地図で分かったことと、聞いたことを比べる`,
    ],
    record: ['いつごろの話か', '何があったか・どう変わったか'],
    keep: ['だれに聞いても同じ質問をする'],
    think: ['人によって話がちがったら、どう確かめる？', '地図と話が合っているところはどこ？'],
    sources: [],
    notes: ['記録に、話してくれた人の名前や住所は書かないでおこう。'],
  };
}

function changeWalk(a, sources, t) {
  return {
    method: '観察',
    title: '学校のまわりを歩いて、今のようすを記録する',
    goal: '今、学校のまわりの土地は何に使われているか',
    needs: ['地図（印刷したもの）', 'タブレット（写真をとる）', 'えんぴつ'],
    steps: [
      `【${t.prep}分】歩く道と、見る観点（田畑・家・店・工場・公園）を決める`,
      `【${t.main}分】歩きながら、見たものを地図に記号で書きこむ`,
      `【${t.end}分】書きこんだ地図を、昔の地図と並べる`,
    ],
    record: ['地図への書きこみ', '場所ごとの写真'],
    keep: ['決めた範囲だけを歩く'],
    think: ['地図と、実際に見たものにちがいはある？'],
    sources: [],
    notes: safetyFrom(a).length ? [] : ['まち歩きは決められた道とグループで。'],
  };
}

function whyObserve(a, sources, t) {
  const kw = a.shape.subject || a.keywords[0] || '調べたいもの';
  return {
    method: '観察',
    title: a.shape.type === 'why' ? `${kw}が、いつ・どんなときにそうなるかを見る` : `${kw}をよく観察して、気づいたことを記録する`,
    goal: `${kw}がそうなるのは、どんなときか`,
    needs: ['タブレット（写真・動画）', '記録用紙', 'ルーペ（あれば）'],
    steps: [
      `【${t.prep}分】観察する場所と、記録すること（時刻・場所・まわりのようす）を決める`,
      `【${t.main}分】そうなったとき・ならなかったときを、それぞれ記録する`,
      `【${t.end}分】記録を並べて、共通していることを探す`,
    ],
    record: ['「そうなった」「ならなかった」ときの時刻・場所・まわりのようす'],
    keep: ['観察する時間の長さ'],
    think: ['そうなるときに共通していることは？', '次に、どの条件を変えて確かめたい？'],
    sources: pickSources(sources, (s) => s.match.subject),
    notes: conditionsNote(t, { assumed: false }),
  };
}

function research(a, sources, t) {
  const kw = a.keywords.slice(0, 2).join('・') || '問い';
  const ids = sources.slice(0, 3).map((s) => s.id);
  return {
    method: '追加調査',
    title: '資料を読んで、分かったことと分からないことを分ける',
    goal: `${kw}について、資料で分かることはどこまでか`,
    needs: ['下の「使える資料」のリンク', '図書館の本（本の資料は図書館で探す）', '記録用紙'],
    steps: [
      `【${t.prep}分】資料を1つ選び、問いに関係しそうなところに線を引く（メモする）`,
      `【${t.main}分】「資料に書いてあること」と「自分の考え」を分けてノートに書く`,
      `【${t.end}分】資料では分からなかったことを書き出し、次に何で確かめるか決める`,
    ],
    record: ['資料の名前とリンク', '資料に書いてあったこと（そのまま写す部分は「」に入れる）', 'まだ分からないこと'],
    keep: [],
    think: ['資料によって書いてあることがちがったら、どうする？', '資料で分かったことを、自分で確かめる方法はある？'],
    sources: ids,
    notes: ids.length ? conditionsNote(t, { assumed: false }) : ['このアプリでは使える資料が見つからなかったので、図書館で先生や司書さんと探そう。'],
  };
}

// 辞書にない問いでも使える：問いを「ためせる形」に書きかえて確かめる
function testable(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  const fs = factorsFrom(a);
  const ms = measuresFrom(a);
  const measures = ms.length ? ms : GENERIC_MEASURES;
  const tools = toolList(a, toolsFor(measures));
  const watch = a.dangerous || a.themes[0]?.observeOnly;
  if (watch) {
    return {
      method: '観察',
      title: `問いを「〇〇がちがうと、${subj}の△△はどうちがう？」に書きかえて、くり返し観察する`,
      goal: `${subj}は、どんなときに・どうちがって見えるか`,
      needs: tools.items,
      steps: [
        `【${t.prep}分】比べる条件を1つ決める（候補：${fs.slice(0, 4).join('・')}）。記録するものを決める（候補：${measures.slice(0, 3).map((m) => m.replace(/（.*）/, '')).join('・')}）`,
        `【${t.main}分】条件がちがうときごとに観察し、同じやり方で記録する（何日か続けると比べやすい）`,
        `【${t.end}分】条件ごとに記録を並べて、ちがいがあるか見る`,
      ],
      record: ['比べる条件：（　　　　）', '記録するもの：（　　　　）', '表をつくる：たて＝条件（日時など）、よこ＝記録したこと'],
      keep: keepFrom(a),
      think: ['条件のほかに、ちがいに関わりそうなことは？', '何回観察したら、ちがうと言えそう？'],
      sources: pickSources(sources, (s) => s.match.concept.length || s.match.subject.length),
      notes: conditionsNote(t, tools),
    };
  }
  return {
    method: '実験',
    title: `問いを「〇〇を変えると、${subj}の△△はどうなる？」に書きかえて確かめる`,
    goal: `${subj}について、何を変えると何が変わるか`,
    needs: tools.items,
    steps: [
      `【${t.prep}分】変える条件を1つ決める（候補：${fs.slice(0, 4).join('・')}）。測るものを1つ決める（候補：${measures.slice(0, 3).map((m) => m.replace(/（.*）/, '')).join('・')}）`,
      `【${t.main}分】変える条件だけを2〜3通りにして、それぞれ2回以上ためし、毎回記録する`,
      `【${t.end}分】結果を表にして、変えた条件ごとに比べる`,
    ],
    record: ['変える条件：（　　　　）', '測るもの：（　　　　）', '表をつくる：たて＝条件、よこ＝1回目・2回目'],
    keep: keepFrom(a),
    think: ['変える条件は1つだけになっている？', 'ほかに何が影響しそう？', 'なぜその条件を選んだ？'],
    sources: pickSources(sources, (s) => s.match.concept.length || s.match.subject.length),
    notes: conditionsNote(t, tools),
  };
}

function survey(a, sources, t) {
  const subj = a.shape.subject || 'このこと';
  return {
    method: 'アンケート',
    title: `${subj}について、アンケートで調べる`,
    goal: `${subj}について、みんなはどう考えているか・どうしているか`,
    needs: ['質問を書いた紙かタブレットのフォーム', '集計用の表'],
    steps: [
      `【${t.prep}分】質問を2〜3つ決め、答え方を選ぶ形（例：よくある・ときどき・ない）にする`,
      `【${t.main}分】クラスや学年の人に答えてもらう（名前は書かない）`,
      `【${t.end}分】答えごとに人数を数えて、表やグラフにする`,
    ],
    record: ['質問ごと・答えごとの人数', '何人に聞いたか'],
    keep: ['全員に同じ質問をする', '答えの選び方をそろえる'],
    think: ['だれに聞くと、問いに答えられそう？', '人数が少ないとき、どこまで言える？', '答えが分かれたら、その理由も聞いてみる？'],
    sources: [],
    notes: ['アンケートは先生に見てもらってから配ろう。答えたくない人は答えなくてよいことにしよう。'],
  };
}

function measurePlan(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  const ms = measuresFrom(a);
  const measures = ms.length ? ms : GENERIC_MEASURES;
  const tools = toolList(a, toolsFor(measures));
  return {
    method: '測る・数える',
    title: `${subj}を、実際に測ったり数えたりする`,
    goal: `${subj}は、どのくらいか`,
    needs: tools.items,
    steps: [
      `【${t.prep}分】何を・何で・どの単位で測るか決める（候補：${measures.slice(0, 3).map((m) => m.replace(/（.*）/, '')).join('・')}）`,
      `【${t.main}分】同じものを3回以上測るか、いくつかのものを測って記録する`,
      `【${t.end}分】いちばん大きい・小さい・だいたいの値を表にまとめる`,
    ],
    record: ['測ったもの・単位・回数', '測った値の表'],
    keep: ['測り方（どこからどこまで測るか）をそろえる'],
    think: ['測るたびに値がちがったら、どうする？', '資料にある値と比べると？'],
    sources: pickSources(sources, (s) => s.match.subject.length),
    notes: conditionsNote(t, tools),
  };
}

function howPlan(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  return {
    method: '観察・再現',
    title: `${subj}ができる（はたらく）順番を図にして、見たり再現したりして確かめる`,
    goal: `${subj}は、どんな順番で、何がどうはたらいてそうなるのか`,
    needs: ['タブレット（写真・動画）', '紙とペン（図をかく）', '再現に使う身近な材料（先生と相談）'],
    steps: [
      `【${t.prep}分】${subj}がどうなっているか、自分の予想を順番の図（→でつなぐ）にかく`,
      `【${t.main}分】実物・写真・動画をよく見たり、小さく再現したりして、図の順番が合っているか確かめる`,
      `【${t.end}分】合っていた所・ちがった所・まだ分からない所に色を分けて、資料で確かめる所を決める`,
    ],
    record: ['予想の図と、確かめたあとの図', '見て分かったこと・資料で分かったこと'],
    keep: [],
    think: ['順番の中で、いちばん大事なところはどこ？', 'どれがなかったら、そうならないと思う？'],
    sources: pickSources(sources, (s) => s.match.subject.length || s.match.concept.length),
    notes: [],
  };
}

function improvePlan(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  return {
    method: '取り組みをためす',
    title: `工夫を1つ決めてやってみて、前と後で比べる`,
    goal: `その工夫で、${subj}は変わるか`,
    needs: ['記録用紙（毎日つける表）', '数えたり測ったりする道具'],
    steps: [
      `【${t.prep}分】今のようすを数える方法を決める（例：${subj}の量・回数・人数）。ためす工夫を1つ決める`,
      `【${t.main}分】工夫する前の何日か、工夫したあとの何日かを、同じ方法で数えて記録する（授業のあとも続ける）`,
      `【${t.end}分】前と後の記録を並べて、ちがいがあるか見る`,
    ],
    record: ['日ごとの数（工夫の前・後）', 'ためした工夫の中身'],
    keep: ['数える時刻と方法をそろえる', '工夫は1つずつためす'],
    think: ['工夫のほかに、結果に関わりそうなことはある？（天気・曜日・行事など）', 'どのくらい続ければ、効いたと言えそう？'],
    sources: pickSources(sources, (s) => s.match.subject.length || s.match.concept.length),
    notes: ['数を集めるときは、だれの分かが分からないようにしよう。'],
  };
}

function timelinePlan(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  return {
    method: '資料比較',
    title: `${subj}の年表をつくる`,
    goal: `${subj}は、いつごろ始まり、どう続いてきたか`,
    needs: ['図書館の本や地域の資料（下の「使える資料」も見る）', '年表を書く紙'],
    steps: [
      `【${t.prep}分】年表のじく（昔→今）をかき、分かっている年を書きこむ`,
      `【${t.main}分】資料を読んで、できごとと年を書きこむ。資料の名前もいっしょに書く`,
      `【${t.end}分】年が分からない所、資料によってちがう所に印をつける`,
    ],
    record: ['年・できごと・その資料の名前', '分からない所の印'],
    keep: ['資料の名前と年を必ずいっしょに書く'],
    think: ['資料によって年がちがったら、どうする？', 'いちばん大きく変わったのはいつ？'],
    sources: sources.slice(0, 3).map((x) => x.id),
    notes: [],
  };
}

function wherePlan(a, sources, t) {
  const subj = a.shape.subject || '調べたいもの';
  return {
    method: '分布調べ',
    title: `${subj}について、見つけた場所を地図に印をつけて調べる`,
    goal: `${subj}は、どんな場所に多いか（少ないか）・どんな場所なのか`,
    needs: ['学校のまわりや校内の地図（印刷）', 'タブレット（写真）', `${REGISTERED_SITES.gsimap.title}：${REGISTERED_SITES.gsimap.url}`],
    steps: [
      `【${t.prep}分】調べる範囲と、記録すること（場所・数・まわりのようす）を決める`,
      `【${t.main}分】見つけた場所に地図へ印をつけ、まわりのようす（日当たり・水・人通りなど）も書く`,
      `【${t.end}分】印の多い場所と少ない場所のちがいを比べる`,
    ],
    record: ['地図への印と数', '場所ごとのまわりのようす'],
    keep: ['調べる時刻と時間の長さ'],
    think: ['印が多い場所に共通していることは？', '時刻や季節が変わると、場所も変わる？'],
    sources: pickSources(sources, (s) => s.match.subject.length),
    registered: ['gsimap'],
    notes: ['地理院地図はアプリに登録してあるサイトで、検索結果ではありません。'],
  };
}

export function buildPlans(a, sources, minutesOverride) {
  const t = schedule(minutesOverride ?? a.minutes);
  let plans = [];
  switch (a.shape.type) {
    case 'compare': plans = [compareExperiment(a, sources, t), compareObserve(a, sources, t), research(a, sources, t)]; break;
    case 'condition': plans = [conditionExperiment(a, sources, t), conditionObserve(a, sources, t), research(a, sources, t)]; break;
    case 'change': plans = [changeMaps(a, sources, t), changeInterview(a, sources, t), changeWalk(a, sources, t)]; break;
    case 'why': plans = [whyObserve(a, sources, t), testable(a, sources, t), research(a, sources, t)]; break;
    case 'survey': plans = [survey(a, sources, t), research(a, sources, t)]; break;
    case 'measure': plans = [measurePlan(a, sources, t), research(a, sources, t)]; break;
    case 'how': plans = [howPlan(a, sources, t), testable(a, sources, t), research(a, sources, t)]; break;
    case 'howto': plans = a.shape.improve
      ? [improvePlan(a, sources, t), survey(a, sources, t), research(a, sources, t)]
      : [testable(a, sources, t), whyObserve(a, sources, t), research(a, sources, t)]; break;
    case 'history': plans = [timelinePlan(a, sources, t), changeInterview(a, sources, t), research(a, sources, t)]; break;
    case 'where': plans = [wherePlan(a, sources, t), research(a, sources, t)]; break;
    default:
      // 型が読み取れない問いでも、ためせる形に書きかえる案・観察・資料調べを出す
      plans = [testable(a, sources, t), whyObserve(a, sources, t), research(a, sources, t)];
      if (a.themes[0]?.id === 'survey') plans.unshift(survey(a, sources, t));
  }
  let safetyNote = null;
  if (a.dangerous) {
    // 危ない操作を伴う問いでは、実験・測定の案を外して、安全な観察と資料の比較にする
    plans = plans.filter((p) => !['実験', '測って比べる', '測る・数える', '観察・再現', '取り組みをためす'].includes(p.method));
    if (!plans.some((p) => p.method === '追加調査')) plans.push(research(a, sources, t));
    safetyNote = '危ないことにつながる言葉があったので、自分で実験する案は出していません。資料や動画で調べたり、安全な観察をしたりする案にしました。実験したいときは、必ず先生に相談しよう。';
  }
  const safety = safetyFrom(a);
  return {
    plans: plans.slice(0, 3).map((p, i) => ({ id: `plan${i + 1}`, ...p, safety })),
    safetyNote,
  };
}
