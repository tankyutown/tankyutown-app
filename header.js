// ツールのページと運営用のページの、いちばん上の帯（「探究タウンアプリ」と右上のメニュー）。<body> のはじめで読み込む
// 見た目は header.css。index.html には同じメニューが直接書いてある。ツールを足すときは、両方に足す（tests/page.test.js がそろっているか確かめる）
(() => {
  const TOOLS = [
    ['🌱', '探究が近い人', './?open=near'],
    ['🎲', 'グループ分け', 'group.html'],
    ['🎤', '進行ツール', 'host.html'],
    ['💡', '問いづくりカード', 'question.html'],
    ['🔗', '共通点さがし', 'common.html'],
    ['📅', '日程合わせ', 'schedule.html'],
    ['❓', 'メンバークイズ', 'quiz.html'],
  ];
  const STAFF = ['🔒', '運営用', 'staff.html'];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const root = document.documentElement, here = location.pathname.split('/').pop();
  const fill = (e, icon, text) => { const i = el('span', '', icon); i.setAttribute('aria-hidden', 'true'); e.replaceChildren(i, text); return e; };
  const link = ([icon, text, href], cls = '') => {
    const a = fill(el('a', 'app-item' + cls), icon, text);
    a.href = href;
    if (href === here) a.setAttribute('aria-current', 'page');
    return a;
  };

  const head = el('header', 'app-header'), home = el('a', 'app-home'), logo = el('img'), menu = el('div', 'app-menu'), btn = el('button', 'app-menu-btn'), list = el('nav', 'app-list'), theme = el('button', 'app-item');
  home.href = './';
  logo.src = 'images/qtan-icon.png';
  logo.alt = '';
  home.append(logo, '探究タウンアプリ');
  btn.type = theme.type = 'button';
  btn.append(el('span'), el('span'), el('span'));
  btn.setAttribute('aria-label', 'メニュー');
  btn.setAttribute('aria-controls', list.id = 'appMenuList');
  list.setAttribute('aria-label', 'メニュー');

  const isDark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const toggle = open => {
    list.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    fill(theme, isDark() ? '☀️' : '🌙', isDark() ? 'ライトモード' : 'ダークモード');   // 押すとどうなるかを書く
  };
  btn.onclick = () => toggle(list.hidden);
  theme.onclick = () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* 覚えられなくても、この画面では変わる */ }
    toggle(false);
  };
  document.addEventListener('click', e => { if (!menu.contains(e.target)) toggle(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !list.hidden) { toggle(false); btn.focus(); } });
  addEventListener('pageshow', () => toggle(false));   // 「戻る」で帰ってきたとき、開いたままにしない

  list.append(link(['🏠', 'トップにもどる', './']), theme, el('hr'), ...TOOLS.map(t => link(t)), el('hr'), link(STAFF, ' app-staff'));
  toggle(false);
  menu.append(btn, list);
  head.append(home, menu);
  document.body.prepend(head);
})();
