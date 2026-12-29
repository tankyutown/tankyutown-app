// 「ツール」のページ（group.html・host.html・question.html・common.html・schedule.html・quiz.html）の共通の部品。ここを変えたら、全部のページを確かめる
const $ = id => document.getElementById(id);
function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function makeButton(cls, text, onclick) {
  const b = make('button', cls, text);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}
// このタブの中だけの記憶。読み込み直しても続きから使え、タブを閉じると消える
function remember(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 覚えられなくても使える */ } }
function recall(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch (e) { return null; } }

// 入力の途中で、ほかのページへ移っても残す。read：いまの入力（無ければ null）、write：入力をもどす
function keepDraft(key, read, write) {
  var draft = recall(key), dropped = false;
  if (draft) {
    try { write(draft); } catch (e) { /* 読めなければ、はじめから */ }
    var note = make('p', 'note draft-note', '前の入力が残っています');
    note.append(makeButton('pick-btn', '消してはじめから', function() { dropped = true; location.reload(); }));
    document.querySelector('.subtitle').after(note);
  }
  window.addEventListener('pagehide', function() { remember(key, dropped ? null : read()); });
}

function showToast(msg) {
  var toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(function() { toast.classList.remove('show'); }, 2200);
}

// failure：GAS に断られたとき { error, then }。入り直しの案内は、読んで押せるように消さない
function showError(msg, afterElId, failure) {
  var existing = document.querySelector('.error-msg');
  if (existing) existing.remove();
  var div = document.createElement('div');
  div.className = 'error-msg';
  if (failure) tellFailure(div, failure.error, msg, failure.then); else div.textContent = msg;
  document.getElementById(afterElId).insertAdjacentElement('afterend', div);
  if (!failure || !needsEntry(failure.error)) setTimeout(function() { div.remove(); }, 5000);
}

function shuffle(arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/* ==================== 裏側（GAS）とのやり取り ==================== */
// 使えるのは、探究タウンアプリ（index.html）に入ったことのある端末。同じ合言葉・Discord ログインを使う（鍵の名前も同じ）。
// ここでは、だめだったときも端末の合言葉やログインを消さない（消して入り直させるのは index.html の役目）

var APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyCP1ANo82YhaAGYbP9kk0AWbhY5HDJVmXNUZHqnleFxDIhcWjidx9dOaoQymha6qHL/exec";
var LOGIN_API = "https://aplyuvydodtifivlmcio.supabase.co/functions/v1/app-login";
var ASK_TIMEOUT_MS = 20000;

function kept(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function readLogin() {
  try { var k = JSON.parse(kept('discordLogin')); return k && k.session ? k : null; } catch (e) { return null; }
}
function canAsk() { return !!(readLogin() || kept('memberDirectoryPass')); }

// 名前・合言葉が URL に残らないよう、本文（POST）で送る
async function post(url, params) {
  var res = await fetch(url, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(ASK_TIMEOUT_MS) });
  return res.json();
}
// ログインしていれば1時間の証明を（切れそうなら出し直して）、していなければ合言葉を付けて聞く。index.html の askMember と同じ
async function ask(params) {
  var login = readLogin();
  if (!login) return post(APPS_SCRIPT_URL, Object.assign({ pass: kept('memberDirectoryPass') || '' }, params));
  // 証明が切れていると言われたら、1回だけ出し直して聞き直す
  for (var renew = false; ; renew = true) {
    if (renew || !(login.accessUntil > Date.now() / 1000 + 60)) login = await renewLogin(login);
    if (login.error) return login;
    var data = await post(APPS_SCRIPT_URL, Object.assign({ login: login.access }, params));
    if (!data || data.error !== 'login_expired' || renew) return data;
  }
}
async function renewLogin(login) {
  var got = await post(LOGIN_API, { action: 'renew', session: login.session });
  if (!got.access) return { error: got.error || 'login_expired' };
  var now = readLogin();
  if (!now || now.session !== login.session) return { error: 'login_expired' };   // 待っているあいだにログアウトした
  login = Object.assign(now, { access: got.access, accessUntil: got.accessUntil });
  localStorage.setItem('discordLogin', JSON.stringify(login));
  return login;
}
// 合言葉が変わった・ログインが切れたとき（待っても直らないので、入り直してもらう）
function needsEntry(error) { return ['wrong_passphrase', 'login_expired', 'not_allowed'].includes(error); }
// うまくいかなかったことを知らせる。入り直せば直るときは、どのページでも同じ案内とリンクを出す（GAS に聞くところは、必ずこれを使う）
// otherwise：それ以外のときの文、then：入り直したあとにすること、lead：どちらのときも、はじめに書く文
// リンクは別のタブで開く。このページの入力や結果を残し、もどってすぐ続けられるように
function tellFailure(el, error, otherwise, then, lead) {
  el.textContent = (lead || '') + (needsEntry(error) ? '合言葉が変わったか、ログインが切れたようです。' : otherwise);
  if (!needsEntry(error)) return;
  var link = make('a', 'entry-link', '探究タウンアプリに入り直す →');
  link.href = './';
  link.target = '_blank';
  link.rel = 'noopener';
  el.append(link, '入り直したら、ここにもどって、' + then);
}

/* ==================== メンバーからえらぶ ==================== */

var memberNames = null;   // メンバー [{ name: 探究ネーム, yomi, tags: 探究タグ }]（読みの順）
var picking = null;       // いま開いている「えらぶ」{ used, picked, box }

// 退会した人などが残らないよう、ページを開くごとに聞く。つながらないときだけ、端末が覚えている一覧を使う
async function loadMemberNames() {
  var rows = null;
  try { rows = await ask({ page: 'members' }); } catch (e) { /* つながらない。下で、覚えている一覧を使う */ }
  if (rows && needsEntry(rows.error)) throw new Error(rows.error);
  if (!Array.isArray(rows)) { try { rows = JSON.parse(kept('memberDirectoryCache')); } catch (e) { /* 壊れている */ } }
  if (!Array.isArray(rows) || !rows.length) throw new Error('members');
  var text = function(v) { return String(v == null ? '' : v).split(/\r?\n/)[0].trim(); };
  return rows.map(function(r) { return { name: text(r['探究ネーム']), yomi: text(r['読み仮名']),
    tags: String(r['探究タグ'] || '').split('・').map(function(x) { return x.trim(); }).filter(Boolean) }; })
    .filter(function(m) { return m.name; })
    .sort(function(a, b) { return (a.yomi || a.name).localeCompare(b.yomi || b.name, 'ja'); });
}

// えらぶ画面を開く。used：もう入れた人（出さない）。done：えらんだ名前を受け取る。max：えらべる人数（無ければ何人でも）
async function pickMembers(title, used, done, max) {
  var box = document.createElement('dialog');
  box.setAttribute('aria-label', title);
  var el = function(tag, cls, text) { var e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  var search = el('input', 'pick-search', ''), list = el('div', 'pick-list', ''), row = el('div', 'result-btns in-dialog', '');
  var cancel = el('button', 'btn-sub', 'やめる'), ok = el('button', 'btn-main', '入れる');
  search.type = 'search';
  search.placeholder = '名前でさがす';
  search.setAttribute('aria-label', '名前でさがす');
  cancel.type = ok.type = 'button';
  row.append(cancel, ok);
  box.append(el('h2', '', title), search, list, row);
  picking = { used: new Set(used), picked: new Set(), box: box, max: max || Infinity };
  search.addEventListener('input', renderPicker);
  cancel.addEventListener('click', function() { box.close(); });
  ok.addEventListener('click', function() { done(Array.from(picking.picked)); box.close(); });
  box.addEventListener('close', function() { box.remove(); });
  document.body.append(box);
  renderPicker();
  box.showModal();
  if (memberNames) return;
  try { memberNames = await loadMemberNames(); if (box.isConnected) renderPicker(); }
  catch (e) { tellFailure(list, e.message, 'メンバーの一覧を読み込めませんでした。少し待って、もう一度ためしてください', 'もう一度「えらぶ」を押してください'); }
}

function renderPicker() {
  var box = picking.box, picked = picking.picked, list = box.querySelector('.pick-list'), ok = box.querySelector('.btn-main');
  var count = function() { ok.textContent = picked.size ? picked.size + '人を入れる' : '入れる'; ok.disabled = !picked.size; };
  count();
  if (!memberNames) { list.textContent = '読み込んでいます…'; return; }
  var plain = function(t) { return t.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/[ァ-ヶ]/g, function(c) { return String.fromCharCode(c.charCodeAt(0) - 96); }); };
  var word = plain(box.querySelector('.pick-search').value);
  var rows = memberNames.filter(function(m) { return !picking.used.has(m.name) && (plain(m.name).includes(word) || plain(m.yomi).includes(word)); });
  list.replaceChildren.apply(list, rows.map(function(m) {
    var row = document.createElement('label'), check = document.createElement('input'), name = document.createElement('span');
    row.className = 'pick-row';
    check.type = 'checkbox';
    check.checked = picked.has(m.name);
    check.addEventListener('change', function() {
      if (check.checked && picked.size >= picking.max) { check.checked = false; ok.textContent = 'あと' + picking.max + '人まで'; return; }
      if (check.checked) picked.add(m.name); else picked.delete(m.name);
      count();
    });
    name.textContent = m.name;
    row.append(check, name);
    return row;
  }));
  if (!rows.length) list.textContent = 'あてはまる人がいません';
}

/* ==================== コピー ==================== */

function copyToClipboard(text, message) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function() { showToast(message); }, function() { showToast('コピーできませんでした'); });
    return;
  }
  var ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  showToast(message);
}
