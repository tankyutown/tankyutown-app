// gas/member_directory.gs の buildMemberList を、偽のシートの値で確かめる
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../gas/member_directory.gs', 'utf8');
const Utilities = { formatDate: (d) => d.toISOString().slice(0, 10) };
const fn = new Function('Utilities', src + '; return {buildMemberList, PUBLIC_COLUMNS};');
const { buildMemberList, PUBLIC_COLUMNS } = fn(Utilities);
const assert = require('assert');
for (const statusHeader of ['休会・退会', '休会？']) {
  const data = [
    [statusHeader, 'Discord ID', '名前', '探究ネーム', '入会日', 'メモ'],
    ['', '111', 'ざいせき', 'ざい', new Date(Date.UTC(2023, 3, 1)), '内緒'],
    ['×', '222', 'たいかい', 'たい', '', ''],
    ['△ 2025/3〜', '333', 'きゅうかい', 'きゅう', '', ''],
    ['〇', '444', 'むかし', 'むか', '', ''],
    ['', '555', '', 'なまえなし', '', ''],
  ];
  const out = buildMemberList(data, 'Asia/Tokyo');
  assert.deepStrictEqual(out, [{ '名前': 'ざいせき', '探究ネーム': 'ざい', '入会日': '2023-04-01' }]);
}
// 「休会・退会」列がA列以外にあっても見つける
{
  const out = buildMemberList([['名前', '休会・退会'], ['ざいせき', ''], ['たいかい', '×']], 'Asia/Tokyo');
  assert.deepStrictEqual(out, [{ '名前': 'ざいせき' }]);
}
// 「休会・退会」列が無ければ止める(全員を渡してしまわないため)
assert.throws(() => buildMemberList([['名前'], ['だれか']], 'Asia/Tokyo'), /休会・退会/);
// index.html の FIELD_MAP の見出しが、すべて GAS から渡されること
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const keys = Object.keys(eval('(' + html.match(/const FIELD_MAP = (\{[\s\S]*?\});/)[1] + ')'));
assert.deepStrictEqual(keys.filter(k => !PUBLIC_COLUMNS.includes(k)), []);
console.log('gas member_directory: OK', keys.length, 'columns');

// 誕生日：年は渡さない。ページの表示（月日・非公開）と並び順は、元の値を読んだときと変わらない
{
  const pageFn = (name) => html.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}\\n'))[0];
  const page = new Function(['parseBirthdayMD', 'formatBirthday', 'birthdayToNum'].map(pageFn).join('') + '; return { formatBirthday, birthdayToNum };')();
  const send = (v) => buildMemberList([['休会・退会', '名前', '誕生日'], ['', 'だれか', v]], 'Asia/Tokyo')[0]['誕生日'];
  assert.strictEqual(send(new Date(Date.UTC(2010, 0, 2))), '1月2日');
  assert.strictEqual(send('2010年12月3日'), '12月3日');
  for (const v of ['2010/1/2', '2010-01-02', '２０１０／１２／３', '2010.1.2', '2010年1月2日生まれ', 'うまれは2010年1月2日', '1/2', '01-02', '１２ 月 ３ 日',
    '12月3', '', '非公開', '非公開（2010/1/2）', '2010年', '2010年1月', '20100102', 'H22.1.2', '1/2/2010', '2010/13/40', 'ひみつ']) {
    const out = send(v);
    assert.ok(out === '' || /^\d{1,2}月\d{1,2}日$/.test(out), v + ' → ' + out);   // 年が残らない
    assert.strictEqual(page.formatBirthday(out), page.formatBirthday(v), v);
    assert.strictEqual(page.birthdayToNum(out), page.birthdayToNum(v), v);
  }
  assert.strictEqual(send(undefined), '');
  assert.strictEqual(send(20100102), '');   // 数字だけのセル
  console.log('gas member_directory: birthday OK');
}

// 合言葉：合うときだけデータを返し、違う・未設定・e なしのときはシートを読まない
{
  let sheetReads = 0, slept = 0, prop = null;
  const stubs = {
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10), sleep: () => { slept++; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => prop }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, getContent() { return t; }, setMimeType() { return this; } }) },
    CacheService: { getScriptCache: () => ({ get: () => null, getAll: () => ({}), put() {}, putAll() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => ({ getDataRange: () => ({ getValues: () => {
      sheetReads++; return [['休会・退会', '名前', 'Discord ID'], ['', 'ざいせき', '111']]; } }) }) }) },
    Session: { getScriptTimeZone: () => 'Asia/Tokyo' },
    Logger: { log() {} },
  };
  const names = Object.keys(stubs);
  const g = new Function(...names, src + '; return {getMemberDirectoryJson, checkPassphrase, doGet, buildEventList, buildCalendar};')(...names.map(n => stubs[n]));
  const call = (e) => JSON.parse(g.getMemberDirectoryJson(e).text);

  assert.deepStrictEqual(call(undefined), { error: 'no_request' });
  assert.deepStrictEqual(call({ parameter: { pass: 'なんでも' } }), { error: 'not_configured' });
  prop = 'みじかい';   // 8文字未満は「未設定」と同じ扱い
  assert.deepStrictEqual(call({ parameter: { pass: 'みじかい' } }), { error: 'not_configured' });
  prop = 'たんきゅうタウン2026';
  assert.deepStrictEqual(call({ parameter: { pass: 'ちがう合言葉です' } }), { error: 'wrong_passphrase' });
  assert.deepStrictEqual(call({ parameter: {} }), { error: 'wrong_passphrase' });
  assert.strictEqual(slept, 2);
  assert.strictEqual(sheetReads, 0);
  // 全角数字・前後の空白は違いとみなさない
  assert.deepStrictEqual(call({ parameter: { pass: ' たんきゅうタウン２０２６ ' } }), [{ '名前': 'ざいせき' }]);
  assert.strictEqual(sheetReads, 1);
  // doGet：page=members のときだけ渡す。ほかの page には何も返さない
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'members', pass: 'たんきゅうタウン2026' } }).text), [{ '名前': 'ざいせき' }]);
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'other', pass: 'たんきゅうタウン2026' } }).text), { error: 'unknown_page' });
  // イベント一覧：メンバー一覧と同じ合言葉。違うときはシートを読まない
  {
    const before = sheetReads;
    assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'events', pass: 'ちがう合言葉です' } }).text), { error: 'wrong_passphrase' });
    assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'events' } }).text), { error: 'wrong_passphrase' });
    assert.strictEqual(sheetReads, before);
    assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'events', pass: 'たんきゅうタウン2026' } }).text), { kinds: [] });
    const row = (id, when, kind) => [id, 'e', when, 'T' + id, kind, 'Zoom', '説明', '', 'mark'];
    const out = g.buildEventList(
      [['ID', '更新', '日時', 'タイトル', '種類', '場所', '説明', 'フライヤー', '画像の印'],
        row('1', '2025-01-01', 'その他'), row('2', '2025-02-01', 'その他'), row('3', '2026-01-01', 'トーク'), row('4', '2026-03-01', 'トーク'),
        row('5', '2026-02-01', '会議'), row('6', '2026-02-01', '先頭'), ['', '', '', '', '', '', '', '', '']],
      [['種類', '説明', '並び順', '表示しない'], ['トーク', 'おしゃべりの会', '', ''], ['会議', '', '', '✓'], ['先頭', '', 1, '']]);
    assert.deepStrictEqual(out.kinds.map(k => [k.name, k.about, k.events.map(e => e.title).join()]),
      [['先頭', '', 'T6'], ['トーク', 'おしゃべりの会', 'T4,T3'], ['その他', '', 'T2,T1']]);
    assert.deepStrictEqual(Object.keys(out.kinds[0].events[0]), ['when', 'title', 'place', 'text', 'flyer']);   // Notion のIDなどは渡さない
  }
  // カレンダー：メンバー一覧と同じ合言葉。違うときはシートを読まない
  {
    const before = sheetReads;
    assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'calendar', pass: 'ちがう合言葉です' } }).text), { error: 'wrong_passphrase' });
    assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'calendar' } }).text), { error: 'wrong_passphrase' });
    assert.strictEqual(sheetReads, before);
    const cal = [['ID', '日時', '終わり', 'タイトル', 'カテゴリ', '種類', '場所', '告知済'],
      ['b', '2026-12-29T20:00', '', '忘年会', '公式', '交流会', 'Discord', '✓'],
      ['a', '2026-12-02', '', '営業日', '🏠｜営業日', '', '探究横丁', ''],
      ['c', '2026-12-03T20:00', '', '配信', '配信', '', 'YouTubeLIVE', ''],
      ['d', '2026-12-04', '', '内緒', '隠す', '', '', ''],
      ['e', '2026-12-05T20:00', '', 'まだ', '公式', '', '', ''],
      ['', '', '', '', '', '', '', '']];
    const style = [['カテゴリ', '表示'], ['🏠｜営業日', '営業日'], ['配信', 'オンライン'], ['隠す', '表示しない'], ['公式', 'ふしぎ']];
    const list = [['ID', '更新', '日時', 'タイトル', '種類', '場所', '説明', 'フライヤー', '画像の印'], ['b', '', '', '', '', '', '説明b', 'https://f/b', ''],
      ['e', '', '', '', '', '', '告知前に読んだ説明', '', '']];
    const out = g.buildCalendar(cal, style, list);
    assert.deepStrictEqual(out.events.map(e => [e.title, e.style, e.text, e.flyer]),
      [['営業日', '営業日', '', ''], ['配信', 'オンライン', '', ''], ['まだ', 'コミュニティ限定', '', ''], ['忘年会', 'コミュニティ限定', '説明b', 'https://f/b']]);
    assert.deepStrictEqual(Object.keys(out.events[0]), ['when', 'end', 'title', 'category', 'kind', 'place', 'style', 'text', 'flyer']);   // Notion のIDは渡さない
    assert.deepStrictEqual(g.buildCalendar(cal.slice(0, 2), [[]], [[]]).events[0].style, 'コミュニティ限定');   // 色分けのシートが無くても動く
  }
  // 運営ツールのファイル（town_tools.gs）が無いときは、group も何も返さない。news（タウンニュース生成）は廃止
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'group', pass: 'たんきゅうタウン2026' } }).text), { error: 'unknown_page' });
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'news', pass: 'たんきゅうタウン2026' } }).text), { error: 'unknown_page' });
  // 1on1のお誘いツール（one_on_one.gs）が無いときも、何も返さない
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'oneonone', pass: 'たんきゅうタウン2026' } }).text), { error: 'unknown_page' });
  // 統計サイト（stats.gs）が無いときも、何も返さない。あるときは statsPage に回す
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'stats', pass: 'たんきゅうタウン2026' } }).text), { error: 'unknown_page' });
  {
    const h = new Function(...names, src + '; function statsPage() { return jsonOutput({ ok: "stats" }); } return doGet;')(...names.map(n => stubs[n]));
    assert.strictEqual(h({ parameter: { page: 'stats' } }).text, '{"ok":"stats"}');
  }
  assert.deepStrictEqual(JSON.parse(g.doGet({ parameter: { page: 'members', pass: 'ちがう合言葉です' } }).text), { error: 'wrong_passphrase' });
  // 合言葉のまちがいの制限
  {
    const PASS = 'たんきゅうタウン2026';
    let now = 1e12;
    const store = {}, alerts = [], logs = [];
    const cache = { get: (k) => (store[k] && store[k].until > now ? store[k].v : null), put: (k, v, s) => { store[k] = { v, until: now + s * 1000 }; } };
    const guardStubs = Object.assign({}, stubs, {
      CacheService: { getScriptCache: () => cache },
      LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock() {} }) },
      Utilities: Object.assign({}, stubs.Utilities, { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
        computeDigest: (a, t) => require('crypto').createHash('sha256').update(t).digest(), base64Encode: (b) => b.toString('base64') }),
      Logger: { log: (s) => logs.push(s) },
      Date: Object.assign(function (...a) { return new Date(...a); }, { now: () => now }),
      schedConfig_: () => ({}), schedAlert_: (cfg, t) => { alerts.push(t); },
    });
    const gn = Object.keys(guardStubs);
    const build = (s) => new Function(...gn, src + '; function statsPage(e) { return jsonOutput(e.parameter.pass === "s" ? { ok: 1 } : { error: "wrong_passphrase" }); } return { doGet, doPost };')(...gn.map(n => s[n]));
    const h = build(guardStubs);
    const ask = (pass, page = 'members', how = 'doPost') => JSON.parse(h[how]({ parameter: { page, pass } }).text);
    assert.deepStrictEqual(ask(PASS), [{ '名前': 'ざいせき' }]);   // POST でも受け取れる
    for (let i = 0; i < 300; i++) assert.deepStrictEqual(ask('まえの合言葉です'), { error: 'wrong_passphrase' });   // 同じ古い合言葉は1通り
    assert.ok(Array.isArray(ask(PASS)));
    for (let i = 0; i < 28; i++) ask('ためし' + i, ['members', 'events', 'calendar'][i % 3], i % 2 ? 'doGet' : 'doPost');   // 入り口がちがっても合わせて数える
    assert.ok(Array.isArray(ask(PASS)));
    assert.strictEqual(alerts.length, 0);
    assert.deepStrictEqual(ask('さいごの1つ'), { error: 'wrong_passphrase' });
    for (const how of ['doPost', 'doGet']) assert.deepStrictEqual(ask(PASS, 'members', how), { error: 'too_many_attempts' });   // 正しくても断る
    assert.deepStrictEqual(ask('s', 'stats'), { ok: 1 });   // ほかの合言葉は止めない
    assert.ok(alerts.length === 1 && alerts[0].includes('探究タウンアプリ'));
    const kept = JSON.stringify(store) + alerts.join() + logs.join();
    for (const w of ['ためし', 'さいご', PASS]) assert.ok(!kept.includes(w));   // 試された言葉を残さない
    now += 601 * 1000;   // 時間がたてば自動で戻る。続けて試されても、知らせは6時間に1回
    assert.ok(Array.isArray(ask(PASS)));
    for (let i = 0; i < 30; i++) ask('また' + i);
    assert.deepStrictEqual(ask(PASS), { error: 'too_many_attempts' });
    assert.strictEqual(alerts.length, 1);
    now += 601 * 1000;
    const broken = build(Object.assign({}, guardStubs, { LockService: { getUserLock: () => { throw new Error('x'); } } }));   // 数えられなくても返事はする
    assert.deepStrictEqual(JSON.parse(broken.doPost({ parameter: { page: 'members', pass: 'x' } }).text), { error: 'wrong_passphrase' });
  }
  console.log('gas member_directory: passphrase OK');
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
  assert.ok(/if \(!localStorage\.getItem\("memberDirectoryPass"\)\) document\.documentElement\.classList\.add\("locked"\)/.test(html));
  const code = html.slice(html.indexOf('const PASS_MESSAGES = {'), html.indexOf('document.getElementById("passForm").onsubmit'));
  const run = async (answer, typed) => {
    const saved = {}, byId = {}, log = { unlocked: false, shown: null };
    const el = () => ({ value: '', textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, focus() {} });
    const document = { getElementById: (id) => byId[id] || (byId[id] = el()),
      documentElement: { classList: { add() {}, remove() { log.unlocked = true; } } } };
    const submit = new Function('document', 'localStorage', 'window', 'fetch', 'processMemberRows', 'APPS_SCRIPT_URL', 'PASS_STORAGE_KEY', 'MEMBER_CACHE_KEY',
      code + '; return submitPass;')(document, { setItem: (k, v) => { saved[k] = v; }, removeItem() {} }, { scrollTo() {} },
      async (url, opt) => { log.sent = [url, opt.method, String(opt.body)]; if (answer === 'down') throw new Error('down'); return { json: async () => answer }; },
      (rows) => { log.shown = rows; }, 'https://example.com', 'pass', 'cache');
    document.getElementById('passInput').value = typed;
    await submit({ preventDefault() {} });
    return { saved, ...log, error: byId.passError.textContent, busy: byId.passSubmit && byId.passSubmit.disabled };
  };
  const rows = [{ '名前': 'ざいせき' }];
  const ok = await run(rows, ' あいことば ');
  assert.deepStrictEqual([ok.unlocked, ok.shown, ok.saved.pass, ok.error], [true, rows, 'あいことば', '']);
  // 合言葉は URL に付けず、本文で送る
  assert.deepStrictEqual(ok.sent, ['https://example.com', 'POST', String(new URLSearchParams({ page: 'members', pass: 'あいことば' }))]);
  for (const f of ['index.html', 'group.html', 'staff.html']) {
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

  // 運営用へは、リンクで開くだけ。メンバーの合言葉を渡したり、統計のデータを読んだりしない
  assert.ok(/<a [^>]*id="staffLink" href="staff\.html">/.test(html));
  assert.ok(!html.includes('page=stats'));
  console.log('index.html: staff link OK');

  // 詳細：その人のタグを全部、世代 → 活動地域 → 探究の順に出す。タグの文字は escapeHtml を通す
  {
    const box = {};
    const code = html.slice(html.indexOf('function renderPopupTags(m) {'), html.indexOf('function openPopup(m) {'));
    const draw = new Function('document', 'escapeHtml', code + '; return renderPopupTags;')({ getElementById: () => box }, (t) => t.replace(/</g, '&lt;'));
    draw({ genTags: ['🏫高校生'], regionTags: ['🗼東京', '🌆関東'], tags: ['宇宙', '<b>写真'] });
    assert.deepStrictEqual([...box.innerHTML.matchAll(/>([^<]+)<\/span>/g)].map(x => x[1]), ['🏫高校生', '🗼東京', '🌆関東', '宇宙', '&lt;b>写真']);
    draw({ genTags: [], regionTags: [], tags: [] });
    assert.strictEqual(box.innerHTML, '');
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

  // 運営用の合言葉の画面には、何のページか書かない（統計の見出しは、合言葉が合うまで隠しておく）
  const stats = fs.readFileSync(__dirname + '/../staff.html', 'utf8');
  assert.ok(stats.includes('<title>運営用</title>'));
  assert.ok(stats.includes('<header id="head" hidden>') && stats.includes('<div id="app" hidden>'));
  const gate = stats.slice(stats.indexOf('<form id="gate"'), stats.indexOf('</form>'));
  assert.ok(gate.includes('<h1>運営用</h1>') && !/統計|集計/.test(gate));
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
