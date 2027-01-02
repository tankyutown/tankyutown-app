// ページ（index.html・group.html・staff.html）の表示と通信を、偽のデータで確かめる
// 実行: node tests/page.test.js（GAS のテストは tankyutown/tankyutown の tests/member_directory.test.js）
const fs = require('fs');
const assert = require('assert');
// GAS が渡す列（tankyutown/tankyutown の gas/member_directory.gs の PUBLIC_COLUMNS と同じ。変えるときは両方直す）
const PUBLIC_COLUMNS = [
  "入会日", "会員番号", "読み仮名", "名前", "探究ネーム", "主な活動地域", "活動地域タグ", "誕生日", "MBTI", "SNSリンク",
  "職業・取組紹介", "趣味・特技・好きなこと", "探究したいこと・やってみたいこと", "皆へ一言",
  "探究タグ", "世代タグ", "新メンバータグ", "写真URL",
  "thread_url", // メンバールーム（Discordのフォーラムのスレッド）へのリンク。Discordのツールが書き込む
  "emoji",      // メンバールームのタイトルの絵文字。Discordのツールが書き込む（1on1のお誘いの名前の一覧に使う）
  "インタビュー本文", "インタビュー画像URL", "インタビュー概要", "インタビュー担当者",
  "クイズ",     // × の人は「このメンバーだれ？」クイズに出さない（quiz.html が使う）
];
// index.html の FIELD_MAP の見出しが、すべて GAS から渡されること
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const keys = Object.keys(eval('(' + html.match(/const FIELD_MAP = (\{[\s\S]*?\});/)[1] + ')'));
assert.deepStrictEqual(keys.filter(k => !PUBLIC_COLUMNS.includes(k)), []);
console.log('index.html: FIELD_MAP OK', keys.length, 'columns');

// 誕生日：GAS から届く「○月○日」を読む。空欄は「非公開」
{
  const pageFn = (name) => html.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}\\n'))[0];
  const page = new Function(['parseBirthdayMD', 'formatBirthday', 'birthdayToNum'].map(pageFn).join('') + '; return { formatBirthday, birthdayToNum };')();
  assert.strictEqual(page.formatBirthday('12月3日'), page.formatBirthday('2010/12/3'));
  assert.ok(page.birthdayToNum('1月2日') < page.birthdayToNum('12月3日'));
  assert.strictEqual(page.formatBirthday(''), '非公開');
  // トップの「今日お誕生日のメンバー」：月日が今日の人だけ。非公開・空欄は出さない
  const born = new Function(['parseBirthdayMD', 'birthdayToNum', 'birthdayMembers'].map(pageFn).join('') + '; return birthdayMembers;')();
  const people = ['12月28日', '1月28日', '', '非公開', '2月28日', '2月29日', '3月1日', '12月28日'].map((birthday, id) => ({ id, birthday }));
  const on = (day) => born(people, day).map((m) => m.id);
  assert.deepStrictEqual(on('2026-12-28'), [0, 7]);
  assert.deepStrictEqual(on('2026-12-29'), []);
  assert.deepStrictEqual([on('2027-02-28'), on('2027-03-01')], [[4, 5], [6]]);  // うるう年でない年は、2月29日の人も28日に出す
  assert.deepStrictEqual([on('2028-02-28'), on('2028-02-29')], [[4], [5]]);
  // 出すのは探究ネームだけ（本名・誕生日は出さない）。文字は innerHTML に入れない。タウンニュースのすぐ下に置く
  const draw = pageFn('renderHomeBirthdays');
  assert.ok(!/m\.name|m\.birthday|innerHTML/.test(draw));
  assert.ok(/id="homeNews"><\/div>\s*<\/section>\s*<section [^>]*id="homeBirthday"[^>]* hidden>/.test(html));
  // カードは一覧と同じ部品。お誕生日の欄には、本名・世代・タグを出さない
  assert.ok(pageFn('renderHomeBirthdays').includes('makeMemberCard(m, true)') && pageFn('renderCards').includes('makeMemberCard(m)'));
  const card = new Function('document', 'makeAvatar', 'escapeHtml', 'openPopup', pageFn('makeMemberCard') + '; return makeMemberCard;')(
    { createElement: () => ({ kids: [], appendChild(x) { this.kids.push(x); } }) }, (m) => ({ initials: m.name }), (s) => s, () => {});
  const shown = (only) => JSON.stringify(card({ tanq: 'たんきゅう', name: '本名', gen: '世代', tags: ['タグ'] }, only));
  assert.ok(/たんきゅう/.test(shown(true)) && !/本名|世代|タグ|さん/.test(shown(true)));
  assert.ok(/たんきゅう/.test(shown()) && /本名/.test(shown()) && /世代/.test(shown()));
  console.log('index.html: birthday OK');
}

// 活動地域タグ：「活動地域タグ」列を「、」で区切って読む。絵文字は省略してもよい。「なし」は付けない
{
  const code = html.slice(html.indexOf('const REGION_TAGS = '), html.indexOf('// ---- データ取得 ----'));
  const { split, gen, tags, gens } = new Function(code + '; return { split: (v) => splitSheetTags(v, REGION_TAGS), gen: (v) => splitSheetTags(v, GEN_TAGS), tags: REGION_TAGS, gens: GEN_TAGS };')();
  assert.deepStrictEqual(split('🗼東京、🌆関東'), ['🗼東京', '🌆関東']);
  assert.deepStrictEqual(split('東京, 北海道・東北'), ['🗼東京', '❄️北海道・東北']);
  assert.deepStrictEqual(split('東京、🗼東京'), ['🗼東京']);
  for (const none of ['', undefined, 'なし', '-']) assert.deepStrictEqual(split(none), []);
  assert.deepStrictEqual(split('あたらしい地域'), ['あたらしい地域']);
  for (const t of tags) assert.deepStrictEqual(split(t.replace('\uFE0F', '')), [t]);
  // 世代タグも同じ読み方（「大学生・学生」は1つのタグ）
  assert.deepStrictEqual(gen('🎓大学生・学生'), ['🎓大学生・学生']);
  assert.deepStrictEqual(gen('高校生'), ['🏫高校生']);
  for (const t of gens) assert.deepStrictEqual(gen(t), [t]);
  console.log('index.html: region / generation tags OK');
}

// グループ分け：送り先は決めた所だけ。履歴は受け取らない
{
  const group = fs.readFileSync(__dirname + '/../group.html', 'utf8');
  const tools = fs.readFileSync(__dirname + '/../tools.js', 'utf8');   // ツールのページの共通の部品
  const menu = ['id="accountBtn"', 'id="refreshBtn"', 'id="themeToggle"', 'id="toolsLink" href="tools.html"', 'id="linksLink" href="links.html"', 'id="staffLink"'].map((x) => html.indexOf(x));
  assert.ok(menu.every((x, i) => x > (menu[i - 1] || 0)));   // 設定 → タウンツール・リンク集 → 運営用
  assert.ok(group.includes('connect-src https://script.google.com https://*.googleusercontent.com https://aplyuvydodtifivlmcio.supabase.co;'));
  for (const name of ['APPS_SCRIPT_URL', 'LOGIN_API']) {   // index.html と同じ相手に聞く
    const url = (t) => t.match(new RegExp(name + ' = "([^"]+)"'))[1];
    assert.strictEqual(url(tools), url(html));
  }
  assert.ok(!/action: '(history|reset)'/.test(group) && !/innerHTML = [^'']/.test(group) && !tools.includes('innerHTML'));
  const fn = (name) => (name === 'shuffle' ? tools.match(/function shuffle\([\s\S]*?\n\}\n/) : group.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n  \\}\\n')))[0];
  const pairs = new Function(fn('shuffle') + fn('chunkIntoPairs') + '; return n => chunkIntoPairs(shuffle(n));')();
  for (let n = 2; n <= 9; n++) {
    const names = Array.from({ length: n }, (_, i) => 'さん' + i), got = pairs(names);
    assert.deepStrictEqual(got.flat().sort(), names);   // 全員が1回ずつ
    assert.deepStrictEqual(got.map(g => g.length).filter(x => x !== 2), n % 2 ? [3] : []);
  }
  // 属性ごとの人数も、グループ全体の人数も、差は1人まで。全員が1回ずつ入る
  const spread = new Function(fn('shuffle') + fn('spread') + '; return spread;')();
  const even = (list) => Math.max(...list) - Math.min(...list) <= 1;
  for (let t = 0; t < 2000; t++) {
    const groups = Array.from({ length: 1 + t % 8 }, (_, i) => ({ members: [{ name: 'f' + i, col: 'fasili' }] }));
    const cols = ['attr1', 'attr2', 'attr3', 'attr4', 'fasili'];
    let total = groups.length;
    for (const c of cols) { const n = Math.floor(Math.random() * 10); total += n; spread(groups, Array.from({ length: n }, (_, i) => c + '-' + i), c); }
    assert.ok(even(groups.map(g => g.members.length)));
    for (const c of cols) assert.ok(even(groups.map(g => g.members.filter(m => m.col === c).length)));
    assert.strictEqual(new Set(groups.flatMap(g => g.members.map(m => m.name))).size, total);
    groups.forEach((g, i) => assert.strictEqual(g.members[0].name, 'f' + i));   // 進行役が先頭
  }
  // GAS に聞く：ログインがあれば証明だけ、無ければ合言葉。おかしな返事・つながらないときは、くじ引きのまま
  (async () => {
    const code = tools.slice(tools.indexOf('/* ==================== 裏側'), tools.indexOf('/* ==================== メンバーからえらぶ')) + group.slice(group.indexOf('  async function avoidRepeats('), group.indexOf('  var results = {};'));
    const soon = Date.now() / 1000;
    const run = async (saved, answer) => {
      const sent = [];
      const fetch = async (url, o) => { const b = Object.fromEntries(o.body); sent.push([url, b]); if (answer === 'down') throw new Error('down');
        return { json: async () => (b.action === 'renew' ? { access: 'new', accessUntil: soon + 3600 } : answer) }; };
      const api = new Function('fetch', 'localStorage', code + '; return avoidRepeats;')(fetch, { getItem: (k) => saved[k] || null, setItem: (k, v) => { saved[k] = v; } });
      const g = [{ members: [{ name: 'A', col: 'fasili', lead: true }, { name: 'B', col: 'attr1' }] }, { members: [{ name: 'C', col: 'fasili', lead: true }, { name: 'D', col: 'attr1' }] }];
      const r = await api('group', g);
      return { sent, ok: r.ok, note: r.note, got: g.map(x => x.members.map(m => m.name).join('')).join(), saved };
    };
    const good = { groups: [[0, 3], [2, 1]] }, pass = { memberDirectoryPass: 'p' };
    const a = await run({ ...pass }, good);
    assert.deepStrictEqual([a.ok, a.got], [true, 'AD,CB']);
    assert.ok(!a.sent[0][0].includes('?'));
    assert.deepStrictEqual(a.sent[0][1], { pass: 'p', page: 'group', action: 'arrange', kind: 'group', groups: '[[["A","lead"],["B","attr1"]],[["C","lead"],["D","attr1"]]]' });
    const login = (until) => ({ ...pass, discordLogin: JSON.stringify({ session: 's', access: 'old', accessUntil: until }) });
    const b = await run(login(soon + 3000), good), c = await run(login(soon - 1), good);
    assert.deepStrictEqual([b.sent.length, b.sent[0][1].login, b.sent[0][1].pass], [1, 'old', undefined]);
    assert.deepStrictEqual([c.sent.length, c.sent[1][1].login, JSON.parse(c.saved.discordLogin).access], [2, 'new', 'new']);
    assert.strictEqual((await run({}, good)).sent.length, 0);   // 入っていない端末からは、名前を送らない
    for (const bad of ['down', null, {}, { error: 'wrong_passphrase' }, { groups: [[0, 1], [2, 2]] }, { groups: [[0, 1]] }, { groups: [[0], [1, 2, 3]] }, { groups: [[0, 1], [2, 9]] }]) {
      const x = await run({ ...pass }, bad);
      assert.deepStrictEqual([x.ok, x.got, x.saved], [false, 'AB,CD', pass], JSON.stringify(bad));   // 合言葉も消さない
      assert.ok(x.note);
    }
    // 証明が切れていると言われたら、出し直して1回だけ聞き直す
    const d = await run(login(soon + 3000), { error: 'login_expired' });
    assert.deepStrictEqual([d.sent.map((x) => x[1].login || x[1].action), d.ok], [['old', 'renew', 'new'], false]);
    // メンバー一覧：いつも聞き直す。つながらないときだけ、覚えている一覧。入り直しが要るときは、覚えている一覧も使わない
    const load = async (answer, cache) => {
      const src = tools.slice(tools.indexOf('function needsEntry('), tools.indexOf('/* ==================== メンバーからえらぶ')) + tools.match(/async function loadMemberNames\([\s\S]*?\n\}/)[0];
      const f = new Function('ask', 'kept', src + '; return loadMemberNames;')(async () => { if (answer === 'down') throw new Error('x'); return answer; }, () => cache);
      return f().then((r) => r.map((m) => m.name).join(), (e) => 'NG:' + e.message);
    };
    const old = JSON.stringify([{ '探究ネーム': 'たいかい' }]);
    assert.strictEqual(await load([{ '探究ネーム': 'あお' }], old), 'あお');
    assert.strictEqual(await load('down', old), 'たいかい');
    assert.strictEqual(await load('down', null), 'NG:members');
    assert.strictEqual(await load('down', '{こわれた'), 'NG:members');
    assert.strictEqual(await load({ error: 'wrong_passphrase' }, old), 'NG:wrong_passphrase');
    console.log('group.html: asking OK');
  })().catch((e) => { console.error(e); process.exit(1); });
  console.log('group.html: OK');
}

// いちばん上の帯とメニュー：どのページにも出る。中身は index.html のメニューと同じ
{
  const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');
  const head = read('header.js');
  const inApp = [...html.slice(html.indexOf('id="toolsLink"'), html.indexOf('</header>')).matchAll(/href="([^"]+)"><span aria-hidden="true">([^<]+)<\/span>([^<]+)</g)].map((m) => [m[2], m[3], m[1]]);
  const menu = new Function(head.match(/const PAGES = \[[\s\S]*?\n  \];/)[0] + head.match(/const STAFF = [^\n]*/)[0] + 'return [...PAGES, STAFF];')();
  assert.deepStrictEqual(menu, inApp);
  // ツールは「タウンツール」に並べる。共通の部品を使うページが、どれも載っていること（載せ忘れると、開く道が無くなる）
  const shelf = read('tools.html');
  const listed = [...shelf.matchAll(/<a class="card tool" href="([^"]+)"><span class="tool-icon" aria-hidden="true">[^<]+<\/span><span class="tool-text"><span class="tool-name">[^<]+<\/span><span class="tool-about">[^<]+</g)].map((m) => m[1]);
  const made = fs.readdirSync(__dirname + '/..').filter((f) => /\.html$/.test(f) && /<script src="tools\.js/.test(read(f)) && !['links.html', 'staff.html'].includes(f));
  assert.deepStrictEqual([...listed].sort(), made.sort());
  assert.ok(shelf.includes("connect-src 'none'"));
  for (const href of [...menu.map((m) => m[2]), ...listed]) {
    const page = read(href);
    assert.ok(page.includes('<link rel="stylesheet" href="header.css?v=4">') && page.includes('<body>\n<script src="header.js?v=4"></script>'), href);
    assert.ok(!page.includes('← 探究タウンアプリにもどる'), href);
  }
  assert.ok(!/innerHTML|\bpass|discordLogin/i.test(head));
  assert.ok(head.includes("list.append(account, ") && head.includes("'./#account'") && html.includes('location.hash === "#account"'));
  assert.strictEqual(head.match(/getItem\('(\w+Account)'\)/)[1], html.match(/ACCOUNT_KEY = "(\w+)"/)[1]);
  // 「探究が近い人」はメニューではなく、メンバー一覧の上（トップ・イベントでは出ない .controls の中）に置く
  const at = html.indexOf('id="nearBtn"');
  assert.ok(at > html.indexOf('<div class="controls">') && at < html.indexOf('id="viewCard"') && !/近い人/.test(head));
  console.log('header.js: OK');
}

// リンク集：http/https のリンクだけを、文字として（innerHTML を使わず）出す。リンクをページに直接書かない
{
  const page = fs.readFileSync(__dirname + '/../links.html', 'utf8');
  assert.ok(!/innerHTML|fetch\(/.test(page) && page.includes("rel = 'noopener noreferrer'") && page.includes("ask({ page: 'links' })"));
  const safe = new Function(page.match(/function safeUrl\([\s\S]*?\n  \}/)[0] + '; return safeUrl;')();
  assert.deepStrictEqual(['https://a.jp/x?y=1', 'http://a.jp/', 'javascript:alert(1)', 'data:text/html,x', '/x', ''].map(safe), ['https://a.jp/x?y=1', 'http://a.jp/', '', '', '', '']);
  console.log('links.html: OK');
}

// 探究が近い人・クイズ・日程合わせ
{
  const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');
  const tools = read('tools.js'), quiz = read('quiz.html'), sch = read('schedule.html');
  const csp = 'connect-src https://script.google.com https://*.googleusercontent.com https://aplyuvydodtifivlmcio.supabase.co;';
  for (const page of [quiz, sch]) assert.ok(page.includes(csp) && !/innerHTML|fetch\(/.test(page));
  const fn = (page, name) => page.match(new RegExp('  (?:async )?function ' + name + '\\([\\s\\S]*?\\n  \\}\\n'))[0];
  const shuffle = tools.match(/function shuffle\([\s\S]*?\n\}\n/)[0];

  // 近い人：共通のタグ・紹介文の言葉で選ぶ。珍しいタグほど上。手がかりの無い人・自分は出さない。1文字のタグは文から探さない
  const near = new Function(html.match(/function findNearMembers\([\s\S]*?\n\}\n/)[0] + 'return findNearMembers;')();
  const m = (tanq, tags, hobby = '') => ({ tanq, tags, hobby, tankyuu: '', work: '', genTags: ['🏫高校生'], loc: '東京' });
  const me = m('わたし', ['料理', '宇宙', '本'], '写真をとること');
  const all = [me, m('A', ['料理']), m('B', ['料理']), m('C', ['宇宙']), m('D', ['まち'], '休日は宇宙の動画'), m('E', ['写真']), m('F', [], '日本の山'), m('G', [])];
  const got = near(me, all);
  assert.deepStrictEqual(got.map((x) => x.m.tanq).slice(0, 3), ['C', 'A', 'B']);
  assert.deepStrictEqual(got.map((x) => x.m.tanq).sort(), ['A', 'B', 'C', 'D', 'E']);
  assert.deepStrictEqual([got.find((x) => x.m.tanq === 'D').mine, got.find((x) => x.m.tanq === 'E').theirs], [['宇宙'], ['写真']]);
  assert.deepStrictEqual(near(m('x', []), all), []);
  assert.ok(!/さん"/.test(html));   // 名前に「さん」を付けない（お誕生日の欄も、近い人も）

  // クイズ：× の人は、正解にも選択肢にも出ない。名前は隠す。答えは1つに決まる。ひとまわりするまで同じ人は出ない
  const consts = quiz.match(/const CHOICES[^\n]*/)[0];
  const q = new Function(shuffle + consts + ['quizPeople', 'hideName', 'makeQuiz'].map((n) => fn(quiz, n)).join('') + 'return { quizPeople, hideName, makeQuiz };')();
  const row = (n, tags, more = {}) => ({ '探究ネーム': n, '名前': '山田 ' + n, '探究タグ': tags, 'クイズ': '', '趣味・特技・好きなこと': '', ...more });
  const rows = [row('あお', '料理・宇宙'), row('いと', '料理・宇宙'), row('うみ', '旅・海'), row('えま', '本・詩'), row('おと', '音楽・歌'), row('かぜ', '山'),
    row('だめ', '料理・夢', { 'クイズ': '× 本人の希望' }), row('ふた', 'a・b'), row('ふた', 'c・d')];
  const people = q.quizPeople(rows);
  assert.deepStrictEqual(people.map((x) => x.name), ['あお', 'いと', 'うみ', 'えま', 'おと', 'かぜ']);
  for (let t = 0; t < 100; t++) {
    const used = new Set(), names = [];
    for (let i = 0; i < 5; i++) {
      const x = q.makeQuiz(people, used);
      names.push(x.answer.name);
      assert.strictEqual(new Set(x.choices).size, 4);
      assert.ok(x.choices.includes(x.answer.name));
      assert.ok(!(x.choices.includes('あお') && x.choices.includes('いと') && ['あお', 'いと'].includes(x.answer.name)));   // 同じタグの2人
    }
    assert.deepStrictEqual(names.sort(), ['あお', 'いと', 'うみ', 'えま', 'おと']);   // タグが1つの人は、正解にしない
  }
  assert.strictEqual(q.makeQuiz(people.slice(0, 3), new Set()), null);
  assert.strictEqual(q.hideName('あおです。山田と呼んで', { name: 'あお', real: '山田 太郎' }), '○○です。○○と呼んで');
  assert.strictEqual(q.hideName('空が好き', { name: '空', real: '' }), '');
  assert.ok(quiz.includes("'クイズ' in rows[0]") && !/世代|誕生日|写真URL/.test(quiz.slice(quiz.indexOf('<script src'))));

  // 日程合わせ：日付×時間帯を順に並べる。年をまたいでも順番どおり。Discord の絵文字は最大20個
  const s = new Function(['buildSlots', 'slotEmoji', 'slotText', 'tally', 'resultText'].map((n) => fn(sch, n)).join('') + 'return { buildSlots, slotEmoji, slotText, tally, resultText };')();
  const slots = s.buildSlots(['2027-01-05', '2026-12-31'], [{ from: '20:00', to: '21:00' }, { from: '09:30', to: '' }, { from: '', to: '' }, { from: '20:00', to: '21:00' }]);
  assert.deepStrictEqual(slots, ['12/31(木) 9:30〜', '12/31(木) 20:00〜21:00', '1/5(火) 9:30〜', '1/5(火) 20:00〜21:00']);
  assert.deepStrictEqual(s.buildSlots(['2027-01-05'], []), ['1/5(火)']);
  assert.strictEqual(s.slotText('会議', ['1/5(火)'], false), '📅 **会議**\n・1/5(火)');
  assert.strictEqual(s.slotText('', ['1/5(火)'], false), '・1/5(火)');
  assert.ok(s.slotText(' 会議 ', ['1/5(火)'], true).startsWith('📅 **会議の日程調整**\n') && s.slotText('', ['1/5(火)'], true).endsWith('\n1️⃣ 1/5(火)'));
  for (const n of [10, 20]) assert.strictEqual(new Set(Array.from({ length: n }, (_, i) => s.slotEmoji(i, n))).size, n);
  assert.deepStrictEqual([s.slotEmoji(9, 10), s.slotEmoji(0, 11), s.slotEmoji(19, 20)], ['🔟', '🇦', '🇹']);
  const p = { title: 't', slots: ['a', 'b', 'c'], answers: [{ name: 'A', marks: '○○×' }, { name: 'B', marks: '○○△' }, { name: 'C', marks: '△×△' }] };
  assert.deepStrictEqual(s.tally(p).map((x) => x.best), [true, false, false]);
  assert.deepStrictEqual(s.tally({ ...p, answers: [] }).map((x) => x.best), [false, false, false]);
  assert.strictEqual(s.resultText(p), '📅 **t** の答え（3人）\n⭐ a　○2 △1 ×0\n・b　○2 △0 ×1\n・c　○0 △2 ×1');
  assert.strictEqual(sch.match(/const MAX_SLOTS = (\d+)/)[1], '20');   // tankyutown/tankyutown の gas/date_poll.gs の POLL_MAX_SLOTS と同じ
  console.log('near, quiz.html, schedule.html: OK');
}

// 進行ツール：話題ガチャ・順番くじ・タイマー
{
  const host = fs.readFileSync(__dirname + '/../host.html', 'utf8'), tools = fs.readFileSync(__dirname + '/../tools.js', 'utf8');
  assert.ok(host.includes('connect-src https://script.google.com https://*.googleusercontent.com https://aplyuvydodtifivlmcio.supabase.co;'));
  assert.ok(!/innerHTML|\bask\(|fetch\(/.test(host));   // このページからは、名前を送らない
  const shuffle = tools.match(/function shuffle\([\s\S]*?\n\}\n/)[0];
  const fn = (name) => host.match(new RegExp('  function ' + name + '\\([\\s\\S]*?\\n  \\}\\n'))[0];
  // 話題：ひとまわりするまで同じものが出ない。ひとまわりしたあとも、続けて同じものは出ない
  const TOPICS = new Function(host.match(/const TOPICS = \{[\s\S]*?\n  \};/)[0] + 'return TOPICS;')();
  assert.deepStrictEqual(Object.values(TOPICS).map(t => new Set(t).size), [10, 10, 10]);
  const pick = new Function(shuffle + fn('pickTopic') + 'return pickTopic;')();
  for (let t = 0; t < 200; t++) {
    const pool = TOPICS['探究'], used = new Set(), got = [];
    for (let i = 0; i < 20; i++) got.push(pick(pool, used, got[i - 1]));
    assert.strictEqual(new Set(got.slice(0, 10)).size, 10);
    assert.notStrictEqual(got[10], got[9]);
  }
  // 順番：全員が1回ずつ。役割は重ならず、人が足りなければ前の役割から
  const draw = new Function(shuffle + fn('drawOrder') + 'return drawOrder;')();
  for (let t = 0; t < 200; t++) {
    const a = draw(['A', 'B', 'C'], ['司会', '記録', '発表', '計時']), b = draw(['A', 'B', 'C'], ['司会']);
    assert.deepStrictEqual([a.map(m => m.name).sort(), a.map(m => m.role).sort()], [['A', 'B', 'C'], ['司会', '記録', '発表'].sort()]);
    assert.strictEqual(b.filter(m => m.role).length, 1);
  }
  const text = new Function(fn('orderText') + 'return orderText;')();
  assert.strictEqual(text([{ name: 'あ', list: [{ name: 'A', role: '司会' }, { name: 'B', role: '' }] }]), '【あ】\n1. A（司会）\n2. B');
  // タイマー：進む・止める・のばす・次へ。長く離れて戻っても、残り時間が合う
  const T = new Function(host.slice(host.indexOf('  function newTimer('), host.indexOf('  // --- 画面 ---')) + 'return { newTimer, isDone, leftMs, tickTimer, pauseTimer, resumeTimer, extendTimer, skipStep, clockText };')();
  const M = 60000, make = () => T.newTimer([5, 10, 1].map((m, i) => ({ name: 's' + i, ms: m * M })), 0);
  const at = (t, now) => [t.index, T.leftMs(t, now) / M];
  let t = make();
  assert.deepStrictEqual([T.tickTimer(t, M), T.tickTimer(t, 4 * M), T.tickTimer(t, 4.5 * M), T.tickTimer(t, 5 * M)], ['', 'soon', '', 'next']);
  assert.deepStrictEqual(at(t, 5 * M), [1, 10]);
  T.pauseTimer(t, 7 * M);
  assert.deepStrictEqual([T.tickTimer(t, 99 * M), ...at(t, 99 * M)], ['', 1, 8]);
  T.extendTimer(t, 99 * M); T.resumeTimer(t, 100 * M);
  assert.deepStrictEqual(at(t, 101 * M), [1, 8]);
  T.skipStep(t, 101 * M);
  assert.deepStrictEqual([T.tickTimer(t, 101 * M), ...at(t, 101 * M)], ['', 2, 1]);   // 1分の行では「残り1分」を鳴らさない
  assert.deepStrictEqual([T.tickTimer(t, 102 * M), T.isDone(t), T.tickTimer(t, 103 * M)], ['end', true, '']);
  t = make();
  assert.deepStrictEqual([T.tickTimer(t, 12 * M), ...at(t, 12 * M)], ['next', 1, 3]);
  t = make();
  assert.deepStrictEqual([T.tickTimer(t, 500 * M), T.isDone(t), T.leftMs(t, 500 * M)], ['end', true, 0]);
  t = make(); T.pauseTimer(t, M); T.skipStep(t, 2 * M);
  assert.deepStrictEqual([t.endAt, ...at(t, 50 * M)], [null, 1, 10]);   // 止めたまま次へ
  assert.deepStrictEqual([T.clockText(600000), T.clockText(59001), T.clockText(0)], ['10:00', '1:00', '0:00']);
  console.log('host.html: OK');
}

// 合言葉が変わったときの案内：GAS に聞くページは、どれも共通の部品で知らせる（staff.html は、その場で入り口の画面を出す。decisions #77）
{
  const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8'), tools = read('tools.js');
  const askers = fs.readdirSync(__dirname + '/..').filter((f) => /\.html$/.test(f) && f !== 'staff.html' && /tools\.js/.test(read(f)) && /\bask\(|loadMemberNames\(/.test(read(f)));
  assert.deepStrictEqual(askers.sort(), ['common.html', 'group.html', 'links.html', 'quiz.html', 'schedule.html']);
  for (const f of askers) {
    assert.ok(/tellFailure\(/.test(read(f)), f);
    assert.ok(!/wrong_passphrase|login_expired|入り直/.test(read(f)), f + ' に、別の案内が書いてある');
  }
  const tell = new Function('make', tools.match(/function needsEntry\(.*\n/)[0] + tools.match(/function tellFailure\([\s\S]*?\n\}/)[0] + '; return tellFailure;')((t, c, text) => ({ text }));
  const say = (error) => { const el = { append(...x) { this.more = x; } }; tell(el, error, '少し待って', '押してね', 'だめでした。'); return el; };
  for (const e of ['wrong_passphrase', 'login_expired', 'not_allowed']) {
    const el = say(e);
    assert.ok(el.textContent.startsWith('だめでした。合言葉が変わったか'));
    assert.deepStrictEqual([el.more[0].href, el.more[0].target, el.more[1]], ['./', '_blank', '入り直したら、ここにもどって、押してね']);
  }
  for (const e of [undefined, 'offline', 'too_many']) assert.deepStrictEqual([say(e).textContent, say(e).more], ['だめでした。少し待って', undefined]);
  console.log('entry note: OK');
}

// 入力を残す：もどす・消してはじめから・空なら覚えない
{
  const tools = fs.readFileSync(__dirname + '/../tools.js', 'utf8');
  const open = (kept, now) => {
    const t = { kept, written: null, leave: null, button: null, reloads: 0 };
    new Function('recall', 'remember', 'make', 'makeButton', 'document', 'window', 'location', tools.match(/function keepDraft\([\s\S]*?\n\}/)[0] + '; return keepDraft;')(
      () => t.kept, (k, v) => { t.kept = v; }, () => ({ append() {} }), (c, x, f) => { t.button = f; }, { querySelector: () => ({ after() {} }) },
      { addEventListener: (n, f) => { assert.strictEqual(n, 'pagehide'); t.leave = f; } }, { reload() { t.reloads++; } })('k', () => now, (d) => { t.written = d; });
    return t;
  };
  let t = open(null, 'あ'); t.leave();
  assert.deepStrictEqual([t.written, t.button, t.kept], [null, null, 'あ']);
  t = open('あ', 'い'); assert.strictEqual(t.written, 'あ'); t.leave(); assert.strictEqual(t.kept, 'い');
  t = open('あ', 'い'); t.button(); t.leave(); assert.deepStrictEqual([t.reloads, t.kept], [1, null]);
  // 休会・退会 の見分け方（GAS の isInactive と同じ）
  const inactive = new Function(html.match(/const INACTIVE_MARKS[\s\S]*?\n\}/)[0] + '; return isInactive;')();
  assert.deepStrictEqual(['退会', '休会（2025/3）', '×', 'ｘ', '△', '〇', '', 'メモ'].map(inactive), [true, true, true, true, true, true, false, false]);
  console.log('drafts / inactive: OK');
}

// 問いづくりカード・共通点さがし
{
  const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');
  const tools = read('tools.js'), question = read('question.html'), common = read('common.html');
  const shuffle = tools.match(/function shuffle\([\s\S]*?\n\}\n/)[0];
  const csp = (page) => page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1];
  assert.ok(/script-src 'self' 'unsafe-inline'; connect-src 'none';/.test(csp(question)));   // 書いた問いは、どこにも送れない
  assert.ok(csp(common).includes('connect-src https://script.google.com https://*.googleusercontent.com https://aplyuvydodtifivlmcio.supabase.co;'));
  assert.ok(!/innerHTML|\bask\(|fetch\(|localStorage\.set/.test(question + common) && !/remember\(/.test(question + common));
  // 部品を変えたとき、古い tools.js が端末に残っていても混ざらないよう、全部のページで同じ番号を付ける
  const vers = ['group.html', 'host.html', 'question.html', 'common.html', 'quiz.html', 'schedule.html', 'links.html', 'tools.html'].flatMap((f) => [...read(f).matchAll(/tools\.(?:js|css)\?v=(\d+)/g)].map((m) => m[1]));
  assert.deepStrictEqual([vers.length, new Set(vers).size], [15, 1]);

  const q = new Function(shuffle + question.slice(question.indexOf('  const LENSES = '), question.indexOf('  const used = ')) + 'return { LENSES, takeThree, fillWord };')();
  assert.ok(q.LENSES.length === 12 && q.LENSES.every(([, t]) => t.split('○○').length === 2));
  assert.strictEqual(q.fillWord('なぜ○○は？', "$&<b>"), "なぜ「$&<b>」は？");
  for (let t = 0; t < 100; t++) {   // 4回で12枚ひとまわり。5回目も、直前の3枚は出ない
    const used = new Set(), got = [];
    for (let i = 0; i < 5; i++) got.push(q.takeThree(q.LENSES, used, got[i - 1] || []));
    assert.strictEqual(new Set(got.slice(0, 4).flat()).size, 12);
    assert.ok(got[4].length === 3 && got[4].every((x) => !got[3].includes(x)));
  }

  const c = new Function(common.slice(common.indexOf('  function findCommon('), common.indexOf('  function pickPeople(')) + 'return { findCommon, commonText };')();
  const f = c.findCommon([{ name: 'A', tags: ['料理', 'ＡＩ', '宇宙'] }, { name: 'B', tags: ['料理', 'ai', 'ai'] }, { name: 'C', tags: ['料理', '写真'] }]);
  assert.deepStrictEqual(f, { all: ['料理'], some: [{ tag: 'ＡＩ', who: ['A', 'B'] }], only: [{ name: 'A', tags: ['宇宙'] }, { name: 'C', tags: ['写真'] }] });
  assert.strictEqual(c.commonText(f), '🔗 **共通点さがし**\nみんなの共通点：料理\nA・B：ＡＩ\nAさんに聞いてみよう：宇宙\nCさんに聞いてみよう：写真');
  assert.deepStrictEqual(c.findCommon([{ name: 'A', tags: [] }, { name: 'B', tags: [] }]), { all: [], some: [], only: [] });
  // ツールのページが受け取った一覧から使うのは、探究ネーム・読み・探究タグだけ
  const load = tools.match(/async function loadMemberNames\([\s\S]*?\n\}/)[0];
  assert.deepStrictEqual([...load.matchAll(/r\['([^']+)'\]/g)].map((m) => m[1]), ['探究ネーム', '読み仮名', '探究タグ']);
  console.log('question.html / common.html: OK');
}

// 詳細のボタンと、人に見せる用の画面
{
  assert.ok(html.includes('<script src="vendor/qrcode.js"></script>'));
  const lib = fs.readFileSync(__dirname + '/../vendor/qrcode.js', 'utf8');
  const fn = (name) => html.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}\\n'))[0];
  const code = ['makeActionButton', 'renderRoomButton', 'openShowView', 'makeQrCanvas', 'roomUrl', 'escapeHtml'].map(fn).join('');
  const setup = (lib_) => {
    const el = () => ({ style: {}, children: [], classList: { add() {} }, focus() {}, setAttribute() {},
      append(...c) { this.children.push(...c); }, appendChild(c) { this.children.push(c); }, getContext: () => ({ fillRect() {} }) });
    const byId = {};
    const document = { getElementById: (id) => byId[id] || (byId[id] = el()), createElement: el };
    const history = { state: null, pushState() {} };
    const render = new Function('document', 'history', lib_ + ';' + code + '; return renderRoomButton;')(document, history);
    return { byId, render };
  };
  const labels = (t) => t.byId.pRoom.children.map(b => b.children[1].textContent);
  const room = 'https://discord.com/channels/111111111111111111/222222222222222222';
  const m = { room, tanq: 'たんきゅう', name: 'ほんみょう', birthday: '2010-01-02', gen: '🏫高校生', tags: ['宇宙', '<b>'] };
  const t = setup(lib);
  t.render(m);
  assert.deepStrictEqual(labels(t), ['QRコードを表示', 'メンバールームへ']);
  // 見せる用の画面に出すのは、探究ネーム・探究タグ・QRコードだけ
  t.byId.pRoom.children[0].onclick();
  assert.strictEqual(t.byId.showName.textContent, 'たんきゅう');
  assert.strictEqual(t.byId.showQr.children.length, 1);
  assert.ok(t.byId.showTags.innerHTML.includes('&lt;b&gt;'));
  const shown = t.byId.showName.textContent + t.byId.showTags.innerHTML;
  for (const secret of [m.name, m.birthday, m.gen]) assert.ok(!shown.includes(secret));
  // Discord 以外のリンクでは、どちらのボタンも出さない
  for (const bad of ['', undefined, 'javascript:alert(1)', 'https://example.com/x']) {
    const x = setup(lib);
    x.render({ ...m, room: bad });
    assert.strictEqual(x.byId.pRoom.children.length, 0);
  }
  // QRコードの部品が無くても、メンバールームのボタンは出る
  const y = setup('');
  y.render(m);
  assert.deepStrictEqual(labels(y), ['メンバールームへ']);
  console.log('index.html: buttons / QR OK');
}

// 合言葉の画面：合ったときだけ端末に覚えて、一覧を出す
(async () => {
  // 合言葉もログインもまだなら、入り口の画面だけを出す。Discord から戻ってきた code は、すぐ URL から消す
  {
    const code = html.slice(html.indexOf('const LOGIN_START = '), html.indexOf('</script>', html.indexOf('const LOGIN_START = ')));
    const open = (search, saved = {}) => {
      const log = { locked: false, url: null };
      const start = new Function('location', 'history', 'localStorage', 'document', code + '; return LOGIN_START;')(
        { search, pathname: '/app/' }, { replaceState: (a, b, url) => { log.url = url; } }, { getItem: (k) => saved[k] || null },
        { documentElement: { classList: { add: (c) => { log.locked = c === 'locked'; } } } });
      return { ...log, start };
    };
    const pass = { memberDirectoryPass: 'x' }, login = { discordLogin: '{}' };
    assert.deepStrictEqual([open('').locked, open('', pass).locked, open('', login).locked, open('?login=try', pass).locked], [true, false, false, true]);
    const back = open('?code=c&state=s&iss=https%3A%2F%2Fdiscord.com', pass);
    assert.deepStrictEqual([back.locked, back.url, back.start.back], [true, '/app/', { code: 'c', state: 's', error: '', iss: 'https://discord.com' }]);
    assert.deepStrictEqual([open('?x=1').url, open('?x=1').start.back], [null, null]);
    assert(/id="loginSubmit">[^<]*<\/button>\s*<p class="pass-help">探究タウンに参加しているアカウントで/.test(html));
    // 入り口の画面のあいだは、ほかの部品を全部隠す（名前を挙げて隠すと、あとから足した部品が下に写り込む）
    assert(html.includes('html.locked body > :not(.pass-gate) { display: none !important; }'));
    assert(/<body>\s*(<!--[\s\S]*?-->\s*)*<main class="pass-gate" id="passGate">/.test(html));
  }
  const code = html.slice(html.indexOf('const PASS_MESSAGES = {'), html.indexOf('document.getElementById("passForm").onsubmit'));
  const run = async (answer, typed) => {
    const saved = {}, byId = {}, log = { unlocked: false, shown: null };
    const el = () => ({ value: '', textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, focus() {} });
    const document = { getElementById: (id) => byId[id] || (byId[id] = el()),
      documentElement: { classList: { add() {}, remove() { log.unlocked = true; } } } };
    const submit = new Function('document', 'localStorage', 'window', 'fetch', 'processMemberRows', 'APPS_SCRIPT_URL', 'PASS_STORAGE_KEY', 'MEMBER_CACHE_KEY', 'goHome',
      code + '; return submitPass;')(document, { setItem: (k, v) => { saved[k] = v; }, removeItem() {} }, { scrollTo() {} },
      async (url, opt) => { log.sent = [url, opt.method, String(opt.body)]; if (answer === 'down') throw new Error('down'); return { json: async () => answer }; },
      (rows) => { log.shown = rows; }, 'https://example.com', 'pass', 'cache', () => { log.home = true; });
    document.getElementById('passInput').value = typed;
    await submit({ preventDefault() {} });
    return { saved, ...log, error: byId.passError.textContent, busy: byId.passSubmit && byId.passSubmit.disabled };
  };
  const rows = [{ '名前': 'ざいせき' }];
  const ok = await run(rows, ' あいことば ');
  assert.deepStrictEqual([ok.unlocked, ok.shown, ok.saved.pass, ok.error, ok.home], [true, rows, 'あいことば', '', true]);
  // 合言葉は URL に付けず、本文で送る
  assert.deepStrictEqual(ok.sent, ['https://example.com', 'POST', String(new URLSearchParams({ page: 'members', pass: 'あいことば' }))]);
  for (const f of ['index.html', 'group.html', 'host.html', 'question.html', 'common.html', 'quiz.html', 'schedule.html', 'links.html', 'tools.js', 'staff.html']) {
    const page = fs.readFileSync(__dirname + '/../' + f, 'utf8');
    assert.ok(!/[?&]pass=/.test(page) && !/APPS_SCRIPT_URL\s*(\+|\})/.test(page), f + ' が合言葉を URL に付けている');
  }
  for (const [answer, typed, message] of [[{ error: 'wrong_passphrase' }, 'x', /違います/], [{ error: 'not_configured' }, 'x', /準備中/], [{ error: 'too_many_attempts' }, 'x', /10分/], ['down', 'x', /通信/], [rows, ' ', /入れて/]]) {
    const ng = await run(answer, typed);
    assert.deepStrictEqual([ng.unlocked, ng.shown, ng.saved], [false, null, {}]);
    assert.ok(message.test(ng.error));
    assert.ok(!ng.busy);
  }
  console.log('index.html: passphrase screen OK');

  // Discord ログイン：窓口・GAS とのやり取りと、端末に残すもの
  {
    const code = html.slice(html.indexOf('const LOGIN_KEY = '), html.indexOf('function setPassError(kind)'))
    const NOW = Date.now() / 1000;
    const setup = (saved, answers) => {
      const store = { ...saved }, session = {}, sent = [], byId = {}, log = { reloads: 0, went: '' };
      const document = { getElementById: (id) => byId[id] || (byId[id] = {}), documentElement: { classList: { add() { log.locked = true; }, remove() { log.locked = false; } } } };
      const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
      const fetch = async (url, opt) => {
        const body = Object.fromEntries(opt.body);
        sent.push({ url, ...body });
        assert.ok(!opt.headers);   // ヘッダーを足すと GAS が答えられない
        const a = answers(url, body);
        if (a === 'down') throw new Error('down');
        return { json: async () => a };
      };
      const api = new Function('document', 'localStorage', 'sessionStorage', 'fetch', 'location', 'LOGIN_API', 'LOGIN_REDIRECT_URI', 'PASS_STORAGE_KEY', 'MEMBER_CACHE_KEY', 'CAL_CACHE_KEY', 'NEWS_CACHE_KEY', 'MAP_CACHE_KEY', 'OOO_SELF_KEY',
        'const askGas = async (p) => (await fetch("gas", { body: new URLSearchParams(p) })).json();' + code + '; return { startLogin, finishLogin, askMember, lostAccess, logout };')(
        document, localStorage, { setItem: (k, v) => { session[k] = v; }, clear: () => { Object.keys(session).forEach((k) => delete session[k]); } }, fetch,
        { assign: (u) => { log.went = u; }, reload: () => { log.reloads++; } }, 'login', 'https://r/', 'pass', 'cache', 'cal', 'news', 'map', 'self');
      return { ...api, store, session, sent, byId, log };
    };
    const got = { session: 'S', sessionUntil: NOW + 9e5, access: 'A', accessUntil: NOW + 3600 };

    // 押す → Discord へ（state と PKCE を付ける） → 戻る → 証明を覚え、合言葉と控えを消す
    const t = setup({ pass: 'p' }, (u, b) => (b.action === 'config' ? { clientId: 'app' } : got));
    await t.startLogin();
    const went = new URL(t.log.went), q = Object.fromEntries(went.searchParams), kept = JSON.parse(t.store.discordLoginPending);
    assert.deepStrictEqual([went.origin + went.pathname, q.scope, q.redirect_uri, q.code_challenge_method, q.state], ['https://discord.com/oauth2/authorize', 'identify', 'https://r/', 'S256', kept.state]);
    assert.strictEqual(q.code_challenge, require('crypto').createHash('sha256').update(kept.verifier).digest('base64url'));
    assert.ok(!t.log.went.includes(kept.verifier) && kept.verifier.length === 43);
    assert.strictEqual(await t.finishLogin({ code: 'c', state: kept.state, error: '', iss: 'https://discord.com' }), true);
    assert.deepStrictEqual([Object.keys(t.store), t.log.locked, t.sent[1].verifier], [['discordLogin'], false, kept.verifier]);

    // はじめに出すのは Discord ログイン。合言葉の画面へも移れる。合言葉が変わったときだけ、合言葉の画面から始める
    assert.ok(html.includes('<div id="loginBox">') && html.includes('<div id="passBox" hidden>') && html.includes('id="loginToPass"') && html.includes('id="passToLogin"'));
    const gate = new Function('msg', 'showPassGate', 'showLoginGate', html.match(/    (if \(msg && [^\n]*)/)[1]);
    for (const [msg, want] of [['', 'login '], ['login:login_expired', 'login login_expired'], ['changed', 'pass changed']]) {
      let got = '';
      gate(msg, (k) => { got = 'pass ' + k; }, (k) => { got = 'login ' + k; });
      assert.strictEqual(got, want);
    }

    // 前にログインした人の名前は、ログイン・ログアウトで消える
    const old = setup({ loginAccount: 'x', discordLoginPending: JSON.stringify({ state: 's', verifier: 'v', until: Date.now() + 1e5 }) }, () => got);
    await old.finishLogin({ code: 'c', state: 's', error: '', iss: null });
    assert.deepStrictEqual(Object.keys(old.store), ['discordLogin']);
    old.store.loginAccount = 'y';
    old.logout();
    assert.deepStrictEqual(old.store, {});

    // state ちがい・控えなし（別のブラウザ）・時間切れ・発行元ちがい・やめた：窓口に聞かず、もう一度ログインを出す
    const pend = (o) => ({ discordLoginPending: JSON.stringify({ state: 's', verifier: 'v', until: Date.now() + 1e5, ...o }) });
    const back = { code: 'c', state: 's', error: '', iss: null };
    for (const [saved, b, message] of [[pend(), { ...back, state: 'x' }, /もう一度/], [{}, back, /もう一度/], [pend({ until: 1 }), back, /もう一度/],
      [pend(), { ...back, iss: 'https://evil.example' }, /もう一度/], [pend(), { ...back, code: '', error: 'access_denied' }, /やめました/]]) {
      const x = setup(saved, () => got);
      assert.strictEqual(await x.finishLogin(b), false);
      assert.deepStrictEqual([x.sent, x.store, x.byId.loginBox.hidden, x.byId.loginSubmit.disabled], [[], {}, false, false]);
      assert.ok(message.test(x.byId.loginError.textContent));
    }
    for (const [answer, message] of [[{ error: 'not_allowed' }, /見られません/], ['down', /確かめられません/]]) {
      const x = setup(pend(), () => answer);
      assert.strictEqual(await x.finishLogin(back), false);
      assert.ok(message.test(x.byId.loginError.textContent) && !x.store.discordLogin);
    }

    // GAS には証明だけを送る（合言葉は送らない）。切れていたら1回だけ出し直す。同時に聞いても、出し直しは1回
    const saved = (o) => ({ discordLogin: JSON.stringify({ ...got, ...o }) });
    const a = setup({ ...saved(), pass: 'p' }, () => []);
    await a.askMember({ page: 'members' });
    assert.deepStrictEqual(a.sent, [{ url: 'gas', page: 'members', login: 'A' }]);
    const b = setup(saved({ accessUntil: 1 }), (u) => (u === 'login' ? { access: 'B', accessUntil: NOW + 3600 } : []));
    await Promise.all([b.askMember({ page: 'members' }), b.askMember({ page: 'events' })]);
    assert.deepStrictEqual(b.sent.map((x) => x.action || x.login), ['renew', 'B', 'B']);
    const c = setup(saved(), (u, p) => (u === 'login' ? { access: 'B', accessUntil: NOW + 3600 } : { error: 'login_expired' }));
    assert.deepStrictEqual(await c.askMember({ page: 'members' }), { error: 'login_expired' });
    assert.strictEqual(c.sent.length, 3);
    const d = setup(saved({ accessUntil: 1 }), () => ({ error: 'unavailable' }));
    await assert.rejects(d.askMember({ page: 'members' }));   // 確かめられないだけなら、ログインは消さない
    assert.ok(d.store.discordLogin);
    const p = setup({ pass: 'p' }, () => []);
    await p.askMember({ page: 'members' });
    assert.deepStrictEqual(p.sent, [{ url: 'gas', page: 'members', pass: 'p' }]);

    // 見てよい人でなくなった・ログアウト：端末のデータを全部消して、開き直す
    for (const run of [(x) => x.lostAccess('not_allowed'), (x) => x.lostAccess('login_expired'), (x) => x.logout()]) {
      const x = setup({ ...saved(), cache: '[]', cal: '[]', map: 'm', self: '1', pass: 'p', theme: 'dark' }, () => []);
      run(x);
      assert.deepStrictEqual([x.store, x.log.reloads], [{ theme: 'dark' }, 1]);
    }
    const w = setup({ cache: '[]', cal: '[]', pass: 'p' }, () => []);
    assert.ok(!w.lostAccess('too_many_attempts') && w.store.pass);
    assert.ok(w.lostAccess('wrong_passphrase') && !w.store.cache && !w.store.cal);
    // 入り口の画面が出ているあいだは、端末に残った古い合言葉でも証明でも、データを聞かない
    {
      const code = html.match(/function canAskMember\(\) \{[\s\S]*?\n\}/)[0];
      const can = (locked, login, pass) => new Function('document', 'readLogin', 'localStorage', 'PASS_STORAGE_KEY', code + '; return canAskMember();')(
        { documentElement: { classList: { contains: () => locked } } }, () => login, { getItem: () => pass }, 'pass');
      assert.deepStrictEqual([can(true, null, 'p'), can(true, {}, null), can(false, null, 'p'), can(false, {}, null), can(false, null, null)], [false, false, true, true, false]);
    }
    console.log('index.html: discord login OK');
  }

  // 運営用へは、リンクで開くだけ。メンバーの合言葉を渡したり、統計のデータを読んだりしない
  assert.ok(/<a [^>]*id="staffLink" href="staff\.html">/.test(html));
  assert.ok(!html.includes('page=stats'));
  console.log('index.html: staff link OK');

  // 詳細：その人のタグを全部、世代 → 活動地域 → 探究の順に出す。タグの文字は escapeHtml を通す
  {
    let shown = [];
    const code = html.slice(html.indexOf('function renderPopupTags(m) {'), html.indexOf('// 詳細を閉じて、そのタグの人だけの'));
    assert.ok(!code.includes('innerHTML'));
    const pressed = [];
    const draw = new Function('document', 'evEl', 'showTagMembers', `const activeGens = 'gen', activeRegions = 'region', activeTags = 'tag'; ${code}; return renderPopupTags;`)(
      { getElementById: () => ({ replaceChildren: (...k) => { shown = k; } }) }, (tag, cls, text) => ({ text, setAttribute() {} }), (kind, tag) => pressed.push(kind + ':' + tag));
    draw({ genTags: ['🏫高校生'], regionTags: ['🗼東京', '🌆関東'], tags: ['宇宙', '<b>写真'] });
    assert.deepStrictEqual(shown.map(b => b.text), ['🏫高校生', '🗼東京', '🌆関東', '宇宙', '<b>写真']);
    [0, 1, 3].forEach(i => shown[i].onclick()); // 押すと、その種類のタグで絞り込む
    assert.deepStrictEqual(pressed, ['gen:🏫高校生', 'region:🗼東京', 'tag:宇宙']);
    draw({ genTags: [], regionTags: [], tags: [] });
    assert.strictEqual(shown.length, 0);
    console.log('index.html: popup tags OK');
  }

  // タグの絞り込み：いくつでも選べる。同じ種類の中は「どれか」、種類が違うものは「両方」
  {
    const code = html.slice(html.indexOf('function matchTagFilters(m) {'), html.indexOf('// ヘッダーのロゴ/タイトルをクリックした際に'));
    const people = [['A', '🗼東京', '🏫高校生', ['宇宙']], ['B', '🌆関東', '🏫高校生', ['音楽']], ['C', '🌺九州・沖縄', '🎒小学生', ['宇宙', '音楽']]]
      .map(([id, r, g, tags]) => ({ id, regionTags: [r], genTags: [g], tags }));
    const pick = (regions, gens, tags) => people.filter(new Function('activeRegions', 'activeGens', 'activeTags', code + '; return matchTagFilters;')(new Set(regions), new Set(gens), new Set(tags))).map(m => m.id).join('');
    assert.strictEqual(pick([], [], []), 'ABC');
    assert.strictEqual(pick(['🗼東京', '🌆関東'], [], []), 'AB');
    assert.strictEqual(pick(['🗼東京', '🌆関東'], ['🏫高校生', '🎒小学生'], ['音楽']), 'B');
    assert.strictEqual(pick([], ['🎒小学生'], ['宇宙', '音楽']), 'C');
    console.log('index.html: tag filters OK');
  }

  // 詳細を下にフリックして閉じる：大きく引くか、すばやくはじいたときだけ閉じる
  {
    const code = html.slice(html.indexOf('function isCloseSwipe('), html.indexOf('function setUpPopupSwipe'));
    const close = new Function(code + '; return isCloseSwipe;')();
    assert.deepStrictEqual([close(150, 900), close(60, 80), close(60, 900), close(20, 10), close(-200, 100)], [true, true, false, false, false]);
    console.log('index.html: swipe to close OK');
  }

  // イベント一覧：日付の書き方・これからのイベントの見分け・種類の名前の分け方
  {
    const code = html.slice(html.indexOf('function splitKind('), html.indexOf('// フライヤー。無い'));
    const f = new Function(code + '; return { splitKind, eventDate, isUpcoming };')();
    assert.deepStrictEqual(f.splitKind('🎉｜メンバー交流会！'), { icon: '🎉', label: 'メンバー交流会！' });
    assert.deepStrictEqual(f.splitKind('読書会'), { icon: '🎪', label: '読書会' });
    assert.strictEqual(f.eventDate('2026-12-20T21:00'), '2026年12月20日(日) 21:00');
    assert.strictEqual(f.eventDate('2026-12-20', true), '12/20(日)');
    const now = new Date('2026-12-20T12:30:00Z');   // 日本時間 21:30
    assert.deepStrictEqual(['2026-12-20T21:00', '2026-12-20T22:00', '2026-12-20', '2026-12-19'].map(w => f.isUpcoming(w, now)), [false, true, true, false]);
    console.log('index.html: events OK');
  }

  // カレンダーのスクロール：週はどの日からでも7日間、月はどの週の頭からでも1か月。「‹ ›」は範囲の中で動く
  {
    const code = html.slice(html.indexOf('function calMonthsWithData('), html.indexOf('// 営業日の時間（その月で'));
    const f = new Function('todayJst', `let calView, calWeek, calTop, calDay, calLead = false, calSunday = false, calEvents = [{ when: '2026-11-05' }, { when: '2027-01-20' }, { when: '2027-03-09' }];
      const localStorage = { setItem() {} };
      const renderCalendar = () => {}, scrollCal = d => { if (calView === 'week') calWeek = d; else calTop = d; };${code}
      return { weekDays, dowOf, monthTop, calLimits, window(top) { calTop = top; const w = monthWindow(); return [w.month, w.days[0], w.days.at(-1), w.days.length / 7]; },
        start(top, sunday) { calTop = top; calSunday = !sunday; setWeekStart(sunday); const got = calTop; calSunday = false; return got; },
        run(state, act) { ({ calView, calWeek, calTop, calDay } = state); act({ moveCalendar, switchCalView }); return [calView, calWeek, calTop, calDay]; } };`)(() => '2026-12-30');
    assert.deepStrictEqual(['2026-12-28', '2027-01-02', '2027-01-03'].map(f.dowOf), [0, 5, 6]);
    assert.deepStrictEqual([f.weekDays('2026-12-30')[0], f.weekDays('2026-12-30')[6]], ['2026-12-30', '2027-01-05']);
    assert.deepStrictEqual(f.calLimits(), { first: '2026-11-01', end: '2027-01-31' });
    // 1日のある週からなら、その月。途中の週からなら、5週間
    assert.deepStrictEqual(f.window('2026-11-30'), ['2026-12', '2026-11-30', '2027-01-03', 5]);
    assert.deepStrictEqual(f.window('2026-10-26'), ['2026-11', '2026-10-26', '2026-12-06', 6]);
    assert.deepStrictEqual(f.window('2026-12-14'), ['', '2026-12-14', '2027-01-17', 5]);
    const month = { calView: 'month', calWeek: '', calTop: '2026-11-30', calDay: '2026-12-09' };
    const week = { calView: 'week', calWeek: '2026-12-30', calTop: '2026-11-30', calDay: '2026-12-30' };
    const toWeek = (calTop, calDay) => f.run({ ...month, calTop, calDay }, a => a.switchCalView('week'))[1];
    assert.deepStrictEqual([toWeek('2026-11-30', '2026-12-09'), toWeek('2026-12-28', '2027-01-20'), toWeek('2026-12-28', ''), toWeek('2026-12-14', '')], ['2026-12-30', '2027-01-20', '2027-01-01', '2026-12-30']);
    assert.deepStrictEqual(f.run(week, a => a.switchCalView('month')), ['month', '2026-12-30', '2026-11-30', '2026-12-30']);
    assert.strictEqual(f.run({ ...week, calWeek: '2027-01-06' }, a => a.switchCalView('month'))[2], '2026-12-28');
    const goW = (calWeek, n) => f.run({ ...week, calWeek }, a => a.moveCalendar(n))[1], goM = (calTop, n) => f.run({ ...month, calTop }, a => a.moveCalendar(n))[2];
    assert.deepStrictEqual([goW('2026-12-30', 1), goW('2026-12-30', -1), goW('2026-11-04', -1), goW('2027-01-22', 1)], ['2027-01-06', '2026-12-23', '2026-11-01', '2027-01-25']);
    assert.deepStrictEqual([goM('2026-11-30', 1), goM('2026-11-30', -1), goM('2026-12-14', 1), goM('2026-12-14', -1)], ['2026-12-28', '2026-10-26', '2026-12-28', '2026-11-30']);
    // 日曜はじまり・月曜はじまりを切り替えても、見ている月（週）は同じ。予定が先まであっても、出すのは来月の末日まで（上の calLimits）
    assert.deepStrictEqual([f.start('2026-11-30', true), f.start('2026-11-29', false), f.start('2026-12-14', true), f.start('2026-12-13', false)], ['2026-11-29', '2026-11-30', '2026-12-13', '2026-12-14']);
    assert.deepStrictEqual([f.start('2026-10-26', true), f.start('2026-11-01', false)], ['2026-11-01', '2026-10-26']);   // 11/1 は日曜
    assert.ok(/calSunday = localStorage\.getItem\("calWeekStart"\) === "sun"/.test(html) && /grid-auto-rows: max-content/.test(html));
    // 左からトップ・イベント・メンバー。開いたときと、合言葉を入れたあとは、トップ
    assert.ok(/function goHome\(\) \{[^}]*openSection\("home"\);\n\}/.test(html));
    assert.ok(html.indexOf('id="secHome"') < html.indexOf('id="secEvents"') && html.indexOf('id="secEvents"') < html.indexOf('id="secMembers"'));
    assert.ok(/goHome\(\);\n\}\)\(\);\n\n[^\n]*\n\(async function start\(\) \{[\s\S]*?finishLogin\([^\n]*\n      goHome\(\);\n    \}\n  \}\n  fetchData\(\);\n/.test(html) && !/"(evMode|calView)"/.test(html));
    console.log('index.html: calendar week OK');
  }

  // カレンダーの読み込み：端末に覚えた予定をすぐ出し、裏で最新に入れ替える。合言葉が変わったら消す
  {
    const code = ['canAskMember', 'lostAccess'].map(n => html.match(new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}'))[0] + '\n').join('')
      + html.slice(html.indexOf('function useCalendar('), html.indexOf('// 「2026-12-20T21:00」→「21:00」。'));
    const run = async (saved, answer) => {
      const store = { pass: 'x', mem: '[]', ...(saved ? { cal: JSON.stringify(saved) } : {}) }, log = [];
      const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
      await new Function('localStorage', 'askMember', 'log', `let calEvents = null, calFresh = false, calLoading = false, calTop = '', calDay = '', calWeek = '', evMode = 'calendar', currentSection = 'events';
        const PASS_STORAGE_KEY = 'pass', MEMBER_CACHE_KEY = 'mem', CAL_CACHE_KEY = 'cal', NEWS_CACHE_KEY = 'news', renderHomeEvents = () => {}, PASS_MESSAGES = { too_many_attempts: '10分' }, sessionStorage = { setItem() {} }, location = { reload() { log.push('reload'); } };
        const readLogin = () => null, document = { documentElement: { classList: { contains: () => false } }, getElementById: () => ({ replaceChildren: t => log.push(t) }) }, evEl = (a, b, t) => t, setHeaderCount = () => {}, todayJst = () => '2026-12-28', monthTop = d => d;
        const renderCalendar = () => log.push(calEvents.map(e => e.title).join());${code}; return loadCalendar();`)(localStorage,
        async () => { log.push('ask'); if (answer === 'down') throw new Error('down'); return answer; }, log);
      return { log, store };
    };
    const A = [{ when: '2026-12-28', title: '前' }], B = [{ when: '2026-12-28', title: '新' }];
    assert.deepStrictEqual((await run(A, { events: B })).log, ['前', 'ask', '新']);
    assert.strictEqual((await run(A, { events: B })).store.cal, JSON.stringify(B));
    assert.deepStrictEqual((await run(A, { events: A })).log, ['前', 'ask']);        // 同じなら描き直さない
    assert.deepStrictEqual((await run(A, 'down')).log, ['前', 'ask']);               // 通信できなくても、前の予定は出したまま
    assert.deepStrictEqual((await run(null, { events: B })).log, ['カレンダーを読み込んでいます…', 'ask', '新']);
    const ng = await run(A, { error: 'wrong_passphrase' });
    assert.deepStrictEqual([ng.log.at(-1), ng.store], ['reload', {}]);
    // メンバー一覧を消すところでは、必ずカレンダーとニュースも消す
    assert.strictEqual(html.split('removeItem(NEWS_CACHE_KEY)').length, html.split('removeItem(MEMBER_CACHE_KEY)').length);
    assert.strictEqual(html.split('removeItem(CAL_CACHE_KEY)').length, html.split('removeItem(MEMBER_CACHE_KEY)').length);
    console.log('index.html: calendar cache OK');
  }

  // トップのタウンニュース：Discord の書式をほどく。文字はそのままの文字として入れる
  {
    const evEl = (tag, cls, text) => ({ tag, cls, kids: text ? [text] : [], append(...k) { this.kids.push(...k); }, setAttribute() {},
      get textContent() { return this.kids.join(''); }, set textContent(v) { this.kids = [v]; } });
    const code = html.slice(html.indexOf('function newsBlocks('), html.indexOf('// ============================================================\n// カレンダー：月ごと'));
    const blocks = new Function('evEl', code + '; return newsBlocks;')(evEl);
    const show = n => (typeof n === 'string' ? n : `<${n.tag}${n.href ? ' ' + n.href : ''}${n.src ? ' ' + n.src : ''}>${n.kids.map(show).join('')}</>`);
    const got = text => blocks(text).map(show).join('');
    assert.strictEqual(got('## 見出し\n### 小見出し\n\n---------------'), '<h3>見出し</><h4>小見出し</><div></><hr></>');
    assert.strictEqual(got('今夜は[__**【BAR！】**__](<https://discord.gg/x?event=1>)です'), '<div>今夜は<a https://discord.gg/x?event=1><u><strong>【BAR！】</></></>です</>');
    assert.strictEqual(got('__**良き探究を！**__ <:nice:123>'), '<div><u><strong>良き探究を！</></> <img https://cdn.discordapp.com/emojis/123.png?size=48></></>');
    assert.strictEqual(got('https://discord.com/channels/1/2/3'), '<div><a https://discord.com/channels/1/2/3>💬 投稿を見る</></>');
    assert.strictEqual(got('```\nA **x**\nB\n```\nあと'), '<pre>A **x**\nB</><div>あと</>');
    assert.strictEqual(got('@a\\_b\\_さん'), '<div>@a_b_さん</>');
    assert.strictEqual(got('<img src=x onerror=alert(1)>'), '<div><img src=x onerror=alert(1)></>');   // 部品ではなく、ただの文字
    assert.strictEqual(blocks('<img src=x>')[0].kids[0], '<img src=x>');
    assert.ok(!got('[x](javascript:alert(1))').includes('<a'));
    assert.ok(!/innerHTML/.test(code.replace(/\/\/.*/g, '')));
    console.log('index.html: town news text OK');
  }

  // 長いニュースだけたたむ。「つづきを読む」と「たたむ」は、1つのボタンが入れ替わる
  {
    const code = html.match(/function foldNews\(\) \{[\s\S]*?\n\}/)[0];
    const make = (scrollHeight) => {
      const cls = new Set(), log = [];
      let btn = null;
      const body = { scrollHeight, clientHeight: 200, after: b => { btn = b; },
        classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
      const fold = new Function('document', 'evEl', 'window', `let newsOpen = ''; const news = { when: 'x' }; ${code}; return foldNews;`)(
        { querySelector: () => body, getElementById: () => btn }, () => ({ setAttribute() {} }), { scrollTo: () => log.push('top') });
      return { fold, press: () => btn.onclick(), state: () => [cls.has('folded'), btn && btn.textContent, log.length] };
    };
    const short = make(230), long = make(700);
    short.fold(); long.fold(); long.fold();
    assert.deepStrictEqual([short.state(), long.state()], [[false, null, 0], [true, 'つづきを読む', 0]]);
    long.press(); long.fold();
    assert.deepStrictEqual(long.state(), [false, 'たたむ', 0]);
    long.press();
    assert.deepStrictEqual(long.state(), [true, 'つづきを読む', 1]); // たたんだら、いちばん上に戻る
    const note = new Function(html.match(/function oldNewsNote\([\s\S]*?\n\}/)[0] + '; return oldNewsNote;')();
    assert.strictEqual(note('2026-12-31T08:00', '2027-01-01'), '今日のニュースはまだ届いていません。昨日のニュースです。');
    assert.strictEqual(note('2026-12-05T08:00', '2026-12-07'), '今日のニュースはまだ届いていません。12月5日のニュースです。');
    console.log('index.html: town news fold OK');
  }

  // トップのタウンニュースの読み込み：覚えたニュースをすぐ出し、裏で最新に入れ替える
  {
    const code = html.slice(html.indexOf('let news; '), html.indexOf('function showHome(')) + html.slice(html.indexOf('async function loadNews('), html.indexOf('function renderNews('));
    const run = async (saved, answer) => {
      const store = saved ? { news: JSON.stringify(saved) } : {}, log = [];
      const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
      await new Function('localStorage', 'askMember', 'log', `const NEWS_CACHE_KEY = 'news', PASS_MESSAGES = { too_many_attempts: '10分' }, canAskMember = () => true, lostAccess = e => e === 'wrong_passphrase' && !!log.push('lost'),
        document = { getElementById: () => ({ replaceChildren: t => log.push(t) }) }, evEl = (a, b, t) => t; ${code}
        function renderNews() { log.push(news.when + (newsFresh ? '新' : newsFailed ? '失敗' : '')); } return loadNews();`)(localStorage,
        async () => { if (answer === 'down') throw new Error('down'); return answer; }, log);
      return { log, store };
    };
    const A = { when: 'A' }, B = { when: 'B' };
    assert.deepStrictEqual((await run(A, { news: B })).log, ['A', 'B新']);
    assert.strictEqual((await run(A, { news: B })).store.news, JSON.stringify(B));
    assert.deepStrictEqual((await run(A, 'down')).log, ['A', 'A失敗']);
    assert.deepStrictEqual((await run(null, { news: null })).log, ['ニュースを読み込んでいます…', '今日のニュースは、まだ届いていません。']);
    assert.match((await run(null, { error: 'unknown_page' })).log[1], /準備中/);   // GAS をまだ貼り替えていないとき
    assert.deepStrictEqual((await run(A, { error: 'wrong_passphrase' })).log, ['A', 'lost']);
    console.log('index.html: town news loading OK');
  }

  // カレンダーの画像：入れる予定・折り返し・段の高さ
  {
    const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b));
    const code = cut('const CAL_STYLES = ', '// 最初の画面：トップ') + cut('function startTime(', '// 「‹ ›」：月は前後の月の頭へ') + cut('// 営業日の時間（その月で', 'function renderCalendar(')
      + cut('// 画像に入れる予定と見出し', 'function drawPoster(');
    const make = (calView, calTop = '2026-11-30', lead = false) => new Function('calEvents', 'calView', 'calTop', 'calWeek', 'todayJst', code.replace('let calLead = false;', '') + `; var calLead = ${lead}, calSunday = false` + '; return { posterData, posterWrap, posterHeights, placeIcon, calLabel };')([
      { when: '2026-12-28T13:00', end: '2026-12-28T18:00', title: '営業日', style: '営業日' },
      { when: '2026-12-28T21:00', title: '限定', style: 'コミュニティ限定' }, { when: '2026-12-29', title: '不明', style: 'しらない' },
      { when: '2027-01-03T20:00', title: '公開', style: 'オンライン' }], calView, calTop, '2026-12-28', () => '2026-12-28');
    const w = make('week'), titles = d => d.events.map(ev => ev.title);
    assert.deepStrictEqual([w.posterData(true).title, w.posterData(true).days.length, titles(w.posterData(true))], ['12/28〜1/3', 7, ['営業日', '限定', '不明', '公開']]);
    // 「メンバー限定の予定も入れる」を外したら、メンバー限定（色が決まっていないものも）は入れない
    assert.deepStrictEqual(titles(w.posterData(false)), ['営業日', '公開']);
    // 色は「だれが来てよいか」の2つ、オンライン・オフラインは開催場所からの絵。両方あればオフライン、分からなければ付けない
    assert.deepStrictEqual(['コミュニティ限定', 'しらない', 'オンライン', 'リアル', '営業日'].map(w.calLabel), ['メンバー限定', 'メンバー限定', '外部の人もOK', '外部の人もOK', '営業日']);
    assert.deepStrictEqual([['Discord'], ['Zoom'], ['YouTubeLIVE'], ['Discord・探究横丁'], ['', '🍺｜探究酒場'], ['その他'], ['Discord・その他'], ['']].map(([place, category = '']) => w.placeIcon({ place, category })), ['\uE001', '\uE001', '\uE001', '\uE002', '\uE002', '\uE002', '\uE002', '']);
    const m = make('month').posterData(true);
    // 月の画像は、その月の日だけ（前後の月は空のマス）
    assert.deepStrictEqual([m.title, m.year, m.days.length, m.days[0].day, m.hours, titles(m).includes('公開')], ['12月', '2026', 31, '2026-12-01', '13:00〜18:00', false]);
    // 自分でスクロールしたあとでも、月の頭にいれば1日から
    const first = lead => make('month', '2026-12-28', lead).posterData(true).days[0].day;
    assert.deepStrictEqual([first(false), first(true)], ['2027-01-01', '2027-01-01']);
    const mid = make('month', '2026-12-14').posterData(true);
    assert.deepStrictEqual([mid.title, mid.days.length], ['12/14〜1/17', 35]);
    // 営業日のひとこと：題名が「営業日」などなら無し
    const word = new Function(html.match(/function shopWord\(.*\n/)[0] + 'return shopWord;')();
    assert.deepStrictEqual(['おもちゃDAY!! 13:00~15:00滞在', '営業日', '🏠 休業日', '無題'].map(title => word({ title })), ['おもちゃDAY!! 13:00~15:00滞在', '', '', '']);
    const wrap = (t, width, max) => w.posterWrap(t, width, x => [...x].length, max);
    assert.deepStrictEqual(wrap('もくもく作業会', 4, 3), { lines: ['もくもく', '作業会'], cut: false });
    assert.deepStrictEqual(wrap('探究会 vol.12', 7, 3).lines, ['探究会', 'vol.12']);
    assert.deepStrictEqual(wrap('交流会！', 3, 3).lines, ['交流', '会！']);
    assert.deepStrictEqual(wrap('【交流会!】', 5, 3).lines, ['【交流', '会!】']); // 「!】」だけの行を作らない
    assert.deepStrictEqual(wrap('【ゆるカフェ!】', 7, 3).lines, ['【ゆる', 'カフェ!】']); // 言葉の途中では切らない
    assert.ok(wrap('\uE001はじめまして会', 7, 3).lines[0].length > 2); // 絵だけの行を作らない
    assert.ok(wrap('講演「好き」', 3, 9).lines.every(l => !/「$/.test(l) && !/^」/.test(l)));
    assert.deepStrictEqual(wrap('ABCDEFGHIJ', 3, 2), { lines: ['ABC', 'DE…'], cut: true });
    assert.deepStrictEqual(w.posterHeights([10, 10, 50], 90), [20, 20, 50]);
    assert.deepStrictEqual(w.posterHeights([100, 300], 200), [50, 150]);
    console.log('index.html: calendar image OK');
  }

  // 運営用の合言葉の画面には、何のページか書かない（統計の見出しは、合言葉が合うまで隠しておく）
  const stats = fs.readFileSync(__dirname + '/../staff.html', 'utf8');
  assert.ok(stats.includes('<title>運営用</title>'));
  assert.ok(stats.includes('<header id="head" hidden>') && stats.includes('<div id="app" hidden>'));
  const gate = stats.slice(stats.indexOf('<form id="gate"'), stats.indexOf('</form>'));
  assert.ok(gate.includes('<h1>運営用</h1>') && !/統計|集計/.test(gate));
  // ログインしている人は「運営」ロールで開く。判断は GAS がする。運営でない人には、合言葉の欄も出さない
  {
    const code = stats.slice(stats.indexOf('const stored='), stats.indexOf("$('peek').onclick")) + 'return loadByLogin();';
    const run = async (answer, saved) => {
      const byId = {}, go = {}, log = { started: 0, sent: [] };
      const $ = (id) => byId[id] || (byId[id] = { querySelector: () => go });
      const store = saved ? { statsPass: saved } : {};
      await new Function('$', 'PASS_KEY', 'APPS_SCRIPT_URL', 'localStorage', 'ask', 'start', 'fetch', code)($, 'statsPass', 'u',
        { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
        async (p) => { log.sent.push(p); if (answer === 'down') throw new Error(); return answer; }, () => { log.started++; },
        async (u, o) => ({ ok: true, json: async () => ({ pass: o.body.get('pass') }) }));
      return [log.started, !!byId.passPart.hidden, byId.msg.textContent, store.statsPass, log.sent];
    };
    const ask1 = [{ page: 'stats' }];
    assert.deepStrictEqual((await run({ months: [] }, 'p')).filter((x, i) => i !== 1 && i !== 2), [1, undefined, ask1]);
    for (const error of ['staff_only', 'not_allowed']) assert.deepStrictEqual(await run({ error }, 'p'), [0, true, 'このページは、「運営」ロールの人だけがひらけます。', 'p', ask1]);
    assert.deepStrictEqual((await run({ error: 'login_expired' })).slice(0, 3), [0, false, 'ログインが切れました。もう一度ログインしてください。']);
    assert.deepStrictEqual((await run('down')).slice(0, 2), [0, true]);
    assert.deepStrictEqual((await run({ error: 'wrong_passphrase' }, 'p')).slice(0, 1), [1]);   // GAS が前の版のあいだは、覚えている合言葉で開く
    assert.deepStrictEqual((await run({ error: 'wrong_passphrase' })).slice(0, 2), [0, false]);
    const v = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8').match(/tools\.js\?v=(\d+)/)[1];
    assert.strictEqual(v('staff.html'), v('links.html'));
  }
  // 前の住所は、今の住所へ移すだけ
  const old = fs.readFileSync(__dirname + '/../stats.html', 'utf8');
  assert.ok(old.includes("location.replace('staff.html' + location.search)") && !/統計|集計/.test(old));
  console.log('staff.html: gate OK');

  // 統計サイト：開いたときは「発信用」「全期間」。発信用の画像は3サイズで、見出しの数字も5名未満をまとめたあとの項目から選ぶ
  assert.ok(stats.includes("const st={tab:'pub',period:0,shape:'sq'};"));
  assert.ok(stats.includes('const SIZE={sq:[1080,1080],tall:[1080,1350],wide:[1920,1080]}'));
  for (const v of ['sq', 'tall', 'wide']) assert.ok(stats.includes(`<button data-v="${v}">`));
  {
    const part = (a, b) => stats.slice(stats.indexOf(a), stats.indexOf(b));
    const code = part('const fold=', 'const st={') + part('function posterText(id){', 'function poster(id){');
    const head = (GEN) => new Function('GEN', "const ABROAD='海外・その他',MAX=5,L={y:2026,m:12},CH={gen:{s:'世代の構成',pie:GEN}},data=()=>[];" + code + "return posterText('gen')")(GEN);
    const t = head([{ n: '小学生', v: 3 }, { n: '中学生', v: 47 }, { n: '高校生', v: 30 }, { n: '大学生・学生', v: 20 }]);
    assert.deepStrictEqual([t.big, t.when, t.a.map(x => x.n)], [[50, '%が小・中学生'], '2026年12月時点', ['小・中学生', '高校生', '大学生・学生']]);
    // 発信用と運営用に、同じ統計を出さない。発信用に出すのは、運営が決めた6つだけ
    const groups = new Function(part('const GROUPS=', 'const shown=') + 'return GROUPS')();
    const ids = (tab) => groups[tab].flatMap(g => g[1]);
    assert.deepStrictEqual(ids('pub').sort(), ['event', 'flow', 'gen', 'keep', 'member', 'reg']);
    assert.deepStrictEqual(ids('ops').filter(id => ids('pub').includes(id)), []);
    console.log('staff.html: posters OK');
  }

  // 新しい版への自動更新
  {
    const code = html.slice(html.indexOf('function isNewerPage('), html.indexOf('document.addEventListener("visibilitychange", checkUpdate)'));
    const run = async ({ latest = 'Thu, 31 Dec 2026 07:00:00 GMT', mine = '2026-12-31T06:00:00Z', busy = false, login = '', store = {}, times = 1, visible = 'visible', down = false } = {}) => {
      const log = [];
      const check = new Function('document', 'location', 'fetch', 'sessionStorage', 'LOGIN_START', 'currentSection', code + 'return checkUpdate;')(
        { visibilityState: visible, lastModified: mine, querySelector: () => (busy ? {} : null), querySelectorAll: () => [{ value: '' }] },
        { pathname: '/app/', reload: () => log.push('reload') },
        async (url, o) => { if (down) throw new Error('down'); log.push(o.method || o.cache); return { ok: true, headers: { get: () => latest }, text: async () => '' }; },
        { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, { back: login }, 'events');
      for (let i = 0; i < times; i++) await check();
      return { log, store };
    };
    const first = await run();
    assert.deepStrictEqual(first.log, ['HEAD', 'reload', 'reload']);
    assert.strictEqual(first.store.updateSection, 'events');
    assert.deepStrictEqual((await run({ store: first.store })).log, ['HEAD']);   // 同じ版で2回は読み込み直さない
    assert.deepStrictEqual((await run({ mine: '2026-12-31T07:00:00Z', times: 3 })).log, ['HEAD']);   // 新しくなければそのまま。続けて聞かない
    for (const o of [{ busy: true }, { login: 'x' }]) assert.deepStrictEqual((await run(o)).log, ['HEAD', 'reload']);   // 取り直すだけ
    for (const o of [{ latest: null }, { latest: 'x' }]) assert.deepStrictEqual((await run(o)).log, ['HEAD']);
    for (const o of [{ visible: 'hidden' }, { down: true }]) assert.deepStrictEqual((await run(o)).log, []);
    console.log('index.html: auto update OK');
  }

  // iPhone のホーム画面のアイコン（探究タウンアプリだけ）：180×180 で、透明を含まない（PNG の色の種類 2 = 透明なし）
  assert.ok(html.includes('id="touchIcon" href="images/apple-touch-icon.png"') && !stats.includes('apple-touch-icon'));
  for (const name of ['apple-touch-icon', 'apple-touch-icon-dark']) {
    assert.ok(html.includes(`"images/${name}.png"`));
    const png = fs.readFileSync(`${__dirname}/../images/${name}.png`);
    assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [180, 180, 2]);
  }

  // アプリのように開く設定：iPhone・Android 共通。書いてあるアイコンが、書いてある大きさで置いてある
  assert.ok(html.includes('<link rel="manifest" href="app.webmanifest">'));
  const app = JSON.parse(fs.readFileSync(__dirname + '/../app.webmanifest', 'utf8'));
  assert.deepStrictEqual([app.name, app.short_name, app.display, app.start_url, app.scope], ['探究タウンアプリ', '探究タウン', 'standalone', './', './']);
  for (const icon of app.icons) {
    const png = fs.readFileSync(__dirname + '/../' + icon.src);
    assert.strictEqual(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
  assert.deepStrictEqual(app.icons.map(i => i.sizes + i.purpose), ['192x192any', '512x512any', '512x512maskable']);
  console.log('home screen icon OK');
})().catch((e) => { console.error(e); process.exit(1); });

// どのページも、プログラムの書きまちがいが無く、使っている画像やファイルがそろっていること
new (require('vm').Script)(fs.readFileSync(__dirname + '/../tools.js', 'utf8'), { filename: 'tools.js' });
for (const name of fs.readdirSync(__dirname + '/..').filter((f) => f.endsWith('.html'))) {
  const page = fs.readFileSync(__dirname + '/../' + name, 'utf8');
  const scripts = [...page.matchAll(/<script(?![^>]*(?:\bsrc=|application\/|type="module"))[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length, name);
  scripts.forEach((code) => new (require('vm').Script)(code, { filename: name }));
  const markup = page.replace(/<script[^>]*>[\s\S]*?<\/script>/g, (m) => m.slice(0, m.indexOf('>') + 1));
  const files = [...markup.matchAll(/\b(?:src|href)="([^"#?:$]+)(?:\?[^"]*)?"/g)].map((m) => m[1]);
  files.forEach((f) => assert.ok(fs.existsSync(__dirname + '/../' + f), name + ' → ' + f));
  console.log(name + ': scripts OK', scripts.length, '/ files OK', files.length);
}
