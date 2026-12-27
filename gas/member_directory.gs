/* ============================================================
   探究者DB メンバー一覧 用（Webページ index.html にデータを渡す）
   ============================================================
   ※ このファイルは、Apps Script のファイル「member_directory」の正本（控え）です。
     直したら、Apps Script のエディタに丸ごと貼り替えて保存し、
     「デプロイ」→「デプロイを管理」→ 鉛筆マーク →「バージョン: 新バージョン」→「デプロイ」で反映します
     （URL は変わりません）。ほかのファイルは tankyutown/Tankyutown の gas/ にあります。

   ■ Webページに渡すもの
     ・「休会・退会」列の1文字目が ×（退会）・△（休会）・〇（以前の印）の人は渡さない
       （列は見出しの名前で探すので、位置を入れ替えてもよい。見出しが無いときは止める）
     ・PUBLIC_COLUMNS に書いた列だけを渡す（Discord ID・メモなど、ページで使わない列は外に出さない）
       → Webページに新しい項目を出したいときは、ここと index.html の FIELD_MAP の両方に足す

   ■ 合言葉（メンバー以外に見せないため）
     ・スクリプト プロパティ MEMBER_DIRECTORY_PASSPHRASE に合言葉を入れる（8文字以上）。
       ページから届いた合言葉が一致したときだけデータを返す。未設定なら、だれにも返さない。
     ・合言葉を変えるときは、このプロパティを書き換えるだけ（再デプロイ不要）。
     ・ページからの問い合わせは、このファイルの doGet(e) が受け取る（このプロジェクトの doGet はここだけ）。
     ・page=events は、イベント一覧（シート「イベント一覧」「イベント種類」）を渡す。合言葉はメンバー一覧と同じ。
     ・page=calendar は、カレンダー（シート「カレンダー」「カレンダーの色分け」。告知済の回は「イベント一覧」の説明とフライヤーも）を渡す。合言葉はメンバー一覧と同じ。
     ・page=group は、運営ツール（tankyutown/Tankyutown の gas/town_tools.gs の townToolPage）に回す。
       運営ツールは別の合言葉（TOWN_TOOLS_PASSPHRASE）で守られている。
     ・page=stats は、統計サイト（tankyutown/Tankyutown の gas/stats.gs の statsPage）に回す。別の合言葉（STATS_PASSPHRASE）で守られている。
     ・page=oneonone は、1on1のお誘いツール（tankyutown/Tankyutown の gas/one_on_one.gs の oneOnOnePage）に回す。

   ★ 設定 — シート名・列名を変えた場合はここを変更してください
   ============================================================ */
const MEMBER_SHEET_NAME = "探究者DB";

// 休会・退会の列の見出し。見出しを変える途中でも動くよう、古い見出しも並べておく
const STATUS_HEADERS = ["休会・退会", "休会？"];

// この印で始まる人は、在籍していないので渡さない（×：退会　△：休会　〇：以前の印）
// ※ 同じ一覧が index.html と、Discordのツール（tankyutown/Tankyutown の member_room/member_room.py）にもある。変えるときは全部直す
const INACTIVE_MARKS = "×✕✖╳△▲〇○◯●";

// Webページに渡す列（index.html の FIELD_MAP と同じ見出し）
const PUBLIC_COLUMNS = [
  "入会日", "会員番号", "読み仮名", "名前", "探究ネーム", "主な活動地域", "活動地域タグ", "誕生日", "MBTI", "SNSリンク",
  "職業・取組紹介", "趣味・特技・好きなこと", "探究したいこと・やってみたいこと", "皆へ一言",
  "探究タグ", "世代タグ", "新メンバータグ", "写真URL",
  "thread_url", // メンバールーム（Discordのフォーラムのスレッド）へのリンク。Discordのツールが書き込む
  "emoji",      // メンバールームのタイトルの絵文字。Discordのツールが書き込む（1on1のお誘いの名前の一覧に使う）
  "インタビュー本文", "インタビュー画像URL", "インタビュー概要", "インタビュー担当者",
];

const BIRTHDAY_COLUMN = "誕生日";   // 月日だけにして渡す（birthdayMonthDay）

// キャッシュの1チャンクあたりの最大文字数
// （CacheServiceは1件あたり100KBまでのため、余裕を持って90,000文字に分割）
const CACHE_CHUNK_SIZE = 90000;
const CACHE_TTL_SECONDS = 300; // キャッシュ保持時間（5分）
// イベント一覧のシート（tankyutown/Tankyutown の events/event_archive.py と同じ名前）
const EVENT_LIST_SHEET = "イベント一覧";
const EVENT_KIND_SHEET = "イベント種類";
const EVENT_CACHE_KEY = "eventListData_v1";
// カレンダーのシート（tankyutown/Tankyutown の events/event_calendar.py と同じ名前）
const CALENDAR_SHEET = "カレンダー";
const CALENDAR_STYLE_SHEET = "カレンダーの色分け";
const CALENDAR_STYLES = ["コミュニティ限定", "オンライン", "リアル", "営業日", "休業日", "表示しない"];
const CALENDAR_CACHE_KEY = "calendarData_v1";
const MEMBER_CACHE_KEY = "memberDirectoryData_v11"; // 渡す中身を変えたら、名前を変える（古いキャッシュを使わないため）
/* ============================================================ */

// 合言葉を入れておくスクリプト プロパティの名前と、合言葉の最低の長さ
const PASSPHRASE_PROPERTY = "MEMBER_DIRECTORY_PASSPHRASE";
const PASSPHRASE_MIN_LENGTH = 8;

// 全角・半角や前後の空白の違いで弾かれないようにそろえる
function normalizePassphrase(value) {
  return String(value == null ? "" : value).normalize("NFKC").trim();
}

// 合言葉の確認。戻り値: "ok" / "not_configured"（GAS側が未設定・短すぎる） / "wrong"
function checkPassphrase(given, expected) {
  const want = normalizePassphrase(expected);
  if (want.length < PASSPHRASE_MIN_LENGTH) return "not_configured";
  return normalizePassphrase(given) === want ? "ok" : "wrong";
}

function jsonOutput(value) {
  return ContentService
    .createTextOutput(typeof value === "string" ? value : JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

// 合言葉のまちがいの制限：PASS_GUARD_SECONDS のあいだに、ちがう言葉を PASS_GUARD_LIMIT 通り試されたら、
// その時間が過ぎるまで、正しい合言葉でも受け付けない（受け付けると、総当たりで当てられてしまうため）
// 回数ではなく「何通りか」を数える。合言葉を変えた直後に、大勢の端末が同じ古い合言葉を送ってきても、1通りにしかならない
const PASS_GUARD_LIMIT = 30;
const PASS_GUARD_SECONDS = 600;
const PASS_GUARD_ALERT_SECONDS = 21600;   // 運営への知らせは、同じ合言葉につき6時間に1回まで
// 合言葉は3つ（探究タウンアプリ・グループ分け・統計サイト）。別々に数え、1つが止まってもほかは止めない
const PASS_GUARD_GROUPS = {
  members: "探究タウンアプリ", events: "探究タウンアプリ", calendar: "探究タウンアプリ", oneonone: "探究タウンアプリ",
  group: "グループ分け", stats: "統計サイト",
};

// ページからの問い合わせの入り口。「page=members」と「pass=合言葉」などを受け取る
// ページは POST（本文）で送る。合言葉が URL に入ると、履歴や通信の記録に残りうるため。
// GET（?page=…&pass=…）は、前の版のページを開いたままの端末のために残している
// ※ この Apps Script のプロジェクトで doGet・doPost はここだけ。ほかのファイルに書かない（2つあると片方しか動かない）
function doGet(e) { return answerWithGuard(e); }
function doPost(e) { return answerWithGuard(e); }

// 問い合わせに答える。合言葉のまちがいが続いているときは、確かめずに断る
function answerWithGuard(e) {
  const p = e && e.parameter ? e.parameter : {};
  const group = Object.prototype.hasOwnProperty.call(PASS_GUARD_GROUPS, p.page) ? PASS_GUARD_GROUPS[p.page] : "";
  if (group && readPassGuard(group).tried.length >= PASS_GUARD_LIMIT) return jsonOutput({ error: "too_many_attempts" });
  const out = routePage(e);
  if (group) {
    const text = out.getContent();
    if (text.length < 200 && JSON.parse(text).error === "wrong_passphrase") countWrongPassphrase(group, p.pass);
  }
  return out;
}

// { until: 数え終わる時刻（ミリ秒）, tried: [試された言葉の印] }
function readPassGuard(group) {
  try {
    const kept = JSON.parse(CacheService.getScriptCache().get("passGuard_" + group) || "null");
    if (kept && kept.until > Date.now()) return kept;
  } catch (err) { /* 読めなければ、数え直す */ }
  return { until: Date.now() + PASS_GUARD_SECONDS * 1000, tried: [] };
}

// まちがえた言葉を数える。言葉そのものは残さず、元に戻せない印（ハッシュ）にする。数えるのに失敗しても、返事は止めない
function countWrongPassphrase(group, given) {
  let reached = false;
  try {
    const mark = Utilities.base64Encode(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, normalizePassphrase(given), Utilities.Charset.UTF_8)).slice(0, 12);
    const lock = LockService.getUserLock();   // 定期実行が使う getScriptLock とは別のもの（待たせ合わないように）
    if (!lock.tryLock(5000)) return;
    try {
      const guard = readPassGuard(group);
      if (guard.tried.length >= PASS_GUARD_LIMIT || guard.tried.indexOf(mark) >= 0) return;
      guard.tried.push(mark);
      CacheService.getScriptCache().put("passGuard_" + group, JSON.stringify(guard),
        Math.max(1, Math.ceil((guard.until - Date.now()) / 1000)));
      reached = guard.tried.length === PASS_GUARD_LIMIT;
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    Logger.log("合言葉のまちがいを数えられませんでした: " + String(err && err.message || err).slice(0, 200));
  }
  if (reached) alertPassGuard(group);
}

// 運営アラートチャンネルに知らせる（tankyutown/Tankyutown の gas/gas_scheduler.gs の schedAlert_）
function alertPassGuard(group) {
  try {
    const cache = CacheService.getScriptCache(), key = "passGuardAlert_" + group;
    if (cache.get(key) || typeof schedAlert_ !== "function" || typeof schedConfig_ !== "function") return;
    cache.put(key, "1", PASS_GUARD_ALERT_SECONDS);
    schedAlert_(schedConfig_(), "🔐「" + group + "」の合言葉に、短い時間に" + PASS_GUARD_LIMIT + "通りのまちがった言葉が試されました。"
      + "最大" + PASS_GUARD_SECONDS / 60 + "分のあいだ、合言葉の受け付けを止めています（自動で戻ります）。"
      + "何度も届くときは、合言葉を変えてください（手順は docs/runbook.md の T）");
  } catch (err) {
    Logger.log("合言葉のまちがいを知らせられませんでした: " + String(err && err.message || err).slice(0, 200));
  }
}

function routePage(e) {
  const page = e && e.parameter ? e.parameter.page : "";
  if (page === "members") return getMemberDirectoryJson(e);
  if (page === "events") return getEventListJson(e);
  if (page === "calendar") return getCalendarJson(e);
  // 運営ツール（グループ分け）。合言葉の確認は townToolPage が行う
  if (page === "group" && typeof townToolPage === "function") return townToolPage(e);
  // 1on1のお誘いツール（メンバー用。合言葉は探究者DBと同じ。確認は oneOnOnePage が行う）
  if (page === "oneonone" && typeof oneOnOnePage === "function") return oneOnOnePage(e);
  // 統計サイト（運営用。別の合言葉 STATS_PASSPHRASE。確認は tankyutown/Tankyutown の gas/stats.gs の statsPage が行う）
  if (page === "stats" && typeof statsPage === "function") return statsPage(e);
  return jsonOutput({ error: "unknown_page" });
}

// 合言葉を確かめる。合っていれば null、違うときはページに返すエラーを返す
function rejectWithoutPassphrase(e) {
  if (!e || !e.parameter) {
    // 呼び出し側が e を渡していない（doGet の修正漏れ）。データは返さない
    return jsonOutput({ error: "no_request" });
  }
  const expected = PropertiesService.getScriptProperties().getProperty(PASSPHRASE_PROPERTY);
  const result = checkPassphrase(e.parameter.pass, expected);
  if (result !== "ok") {
    if (result === "wrong") Utilities.sleep(1500); // 総当たりで試されにくくする
    return jsonOutput({ error: result === "wrong" ? "wrong_passphrase" : "not_configured" });
  }
  return null;
}

// 探究者DBのデータを返す（合言葉が合うときだけ）
function getMemberDirectoryJson(e) {
  const rejected = rejectWithoutPassphrase(e);
  if (rejected) return rejected;

  const cache = CacheService.getScriptCache();

  // キャッシュがあれば、Spreadsheetを読まずに即返す
  const cachedJson = readFromCache(cache, MEMBER_CACHE_KEY);
  if (cachedJson) return jsonOutput(cachedJson);

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MEMBER_SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  const json = JSON.stringify(buildMemberList(data, Session.getScriptTimeZone()));

  // 分割してキャッシュに保存（失敗してもエラーにはしない）
  writeToCache(cache, MEMBER_CACHE_KEY, json);

  return jsonOutput(json);
}

// イベント一覧を返す（合言葉が合うときだけ）。シートは tankyutown/Tankyutown の events/event_archive.py が毎朝書く
function getEventListJson(e) {
  const rejected = rejectWithoutPassphrase(e);
  if (rejected) return rejected;

  const cache = CacheService.getScriptCache();
  const cachedJson = readFromCache(cache, EVENT_CACHE_KEY);
  if (cachedJson) return jsonOutput(cachedJson);

  const book = SpreadsheetApp.getActiveSpreadsheet();
  const list = book.getSheetByName(EVENT_LIST_SHEET), kinds = book.getSheetByName(EVENT_KIND_SHEET);
  if (!list || !kinds) return jsonOutput({ error: "not_ready" }); // まだ一度も作られていない
  const json = JSON.stringify(buildEventList(list.getDataRange().getValues(), kinds.getDataRange().getValues()));
  writeToCache(cache, EVENT_CACHE_KEY, json);
  return jsonOutput(json);
}

// カレンダーを返す（合言葉が合うときだけ）。シートは tankyutown/Tankyutown の events/event_calendar.py が書く
function getCalendarJson(e) {
  const rejected = rejectWithoutPassphrase(e);
  if (rejected) return rejected;

  const cache = CacheService.getScriptCache();
  const cachedJson = readFromCache(cache, CALENDAR_CACHE_KEY);
  if (cachedJson) return jsonOutput(cachedJson);

  const book = SpreadsheetApp.getActiveSpreadsheet();
  const cal = book.getSheetByName(CALENDAR_SHEET);
  if (!cal) return jsonOutput({ error: "not_ready" }); // まだ一度も作られていない
  const values = sheet => (sheet ? sheet.getDataRange().getValues() : [[]]);
  const json = JSON.stringify(buildCalendar(
    cal.getDataRange().getValues(), values(book.getSheetByName(CALENDAR_STYLE_SHEET)), values(book.getSheetByName(EVENT_LIST_SHEET))));
  writeToCache(cache, CALENDAR_CACHE_KEY, json);
  return jsonOutput(json);
}

// 3枚のシートの値 → { events: [{ when, end, title, category, kind, place, style, text, flyer }] }
// style は「カレンダーの色分け」の表示（空欄・知らない言葉はコミュニティ限定）。「表示しない」のカテゴリは渡さない
// 告知済の回は、「イベント一覧」の同じIDの行から説明とフライヤーを足す（説明はリンクを取り除いたもの）
function buildCalendar(calValues, styleValues, listValues) {
  const table = values => {
    const head = (values[0] || []).map(h => String(h).trim());
    return values.slice(1).map(row => name => {
      const i = head.indexOf(name);
      return i < 0 ? "" : String(row[i]).trim();
    });
  };
  const styles = {};
  table(styleValues).forEach(get => {
    if (get("カテゴリ")) styles[get("カテゴリ")] = CALENDAR_STYLES.indexOf(get("表示")) >= 0 ? get("表示") : "コミュニティ限定";
  });
  const posted = {};
  table(listValues).forEach(get => { if (get("ID")) posted[get("ID")] = { text: get("説明"), flyer: get("フライヤー") }; });
  const events = [];
  table(calValues).forEach(get => {
    const style = styles[get("カテゴリ")] || "コミュニティ限定";
    if (!get("ID") || !get("日時") || style === "表示しない") return;
    const more = (get("告知済") && posted[get("ID")]) || { text: "", flyer: "" };
    events.push({
      when: get("日時"), end: get("終わり"), title: get("タイトル"), category: get("カテゴリ"), kind: get("種類"),
      place: get("場所"), style: style, text: more.text, flyer: more.flyer,
    });
  });
  return { events: events.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0)) };
}

// 2枚のシートの値 → { kinds: [{ name, about, events: [{ when, title, place, text, flyer }] }] }
// 「表示しない」に何か書いてある種類は渡さない。並びは「並び順」の小さい順、空欄は回数の多い順（「その他」は最後）
function buildEventList(listValues, kindValues) {
  const table = values => {
    const head = values[0].map(h => String(h).trim());
    return values.slice(1).map(row => name => {
      const i = head.indexOf(name);
      return i < 0 ? "" : String(row[i]).trim();
    });
  };
  const kinds = {};
  table(kindValues).forEach(get => {
    const order = parseFloat(get("並び順"));
    if (get("種類")) kinds[get("種類")] = { about: get("説明"), order: isNaN(order) ? Infinity : order, hidden: get("表示しない") !== "" };
  });
  const byKind = {};
  table(listValues).forEach(get => {
    const name = get("種類");
    if (!name || !get("日時") || (kinds[name] && kinds[name].hidden)) return;
    (byKind[name] = byKind[name] || []).push({
      when: get("日時"), title: get("タイトル"), place: get("場所"), text: get("説明"), flyer: get("フライヤー"),
    });
  });
  const last = name => /その他$/.test(name) ? 1 : 0;
  const order = name => kinds[name] ? kinds[name].order : Infinity;
  return {
    kinds: Object.keys(byKind)
      .sort((a, b) => (order(a) === order(b) ? last(a) - last(b) || byKind[b].length - byKind[a].length : order(a) - order(b)))
      .map(name => ({
        name: name,
        about: kinds[name] ? kinds[name].about : "",
        events: byKind[name].sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0)), // 新しい順
      })),
  };
}

// シートの値（1行目が見出し）→ Webページに渡すメンバーの配列
function buildMemberList(data, timeZone) {
  const headers = data[0].map(h => String(h).trim());   // 1行目をヘッダーとして使用
  const rows = data.slice(1);                           // 2行目以降がデータ

  let statusCol = -1;
  for (const h of STATUS_HEADERS) {
    statusCol = headers.indexOf(h);
    if (statusCol >= 0) break;
  }
  if (statusCol < 0) {
    // 休会・退会の人を見分けられないまま全員を渡してしまわないよう、止める（ページには「読み込みに失敗」と出る）
    throw new Error(`「${MEMBER_SHEET_NAME}」の1行目に「${STATUS_HEADERS[0]}」の列がありません`);
  }

  const columns = PUBLIC_COLUMNS
    .map(name => ({ name: name, index: headers.indexOf(name) }))
    .filter(c => c.index >= 0);

  return rows
    .filter(row => !isInactive(row[statusCol]))   // 休会・退会の人は渡さない
    .map(row => {
      const obj = {};
      columns.forEach(c => {
        let val = row[c.index];
        // 日付型は YYYY-MM-DD の文字列に変換して返す
        if (val instanceof Date) {
          val = Utilities.formatDate(val, timeZone, "yyyy-MM-dd");
        }
        // 誕生日は月日だけを渡す（生まれた年・年齢が分からないように。decisions #54）
        obj[c.name] = c.name === BIRTHDAY_COLUMN ? birthdayMonthDay(val) : val;
      });
      return obj;
    })
    .filter(m => m["名前"]); // 名前が空の行は除外
}

// 誕生日 → 「M月D日」。年は落とす。空欄・非公開・読めない書き方は ""（ページには「非公開」と出る）
// 読めないものをそのまま渡さないのは、中に年が入っているかもしれないため。
// 読める書き方は index.html の parseBirthdayMD と同じ（そろっているかはテストで確かめる）
function birthdayMonthDay(value) {
  let text = String(value == null ? "" : value);
  if (text.indexOf("非公開") >= 0) return "";
  text = text.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[／.．]/g, "/").replace(/[－ー−]/g, "-").replace(/\s+/g, "");
  const md = text.match(/^\d{4}[\/\-年](\d{1,2})[\/\-月](\d{1,2})/)   // 2010/1/2・2010-01-02・2010年1月2日
    || text.match(/^(\d{1,2})[\/\-](\d{1,2})$/)                       // 1/2・01-02
    || text.match(/(\d{1,2})月(\d{1,2})(?:日|$)/);                     // 1月2日
  if (!md) return "";
  const m = Number(md[1]), d = Number(md[2]);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? m + "月" + d + "日" : "";
}

function isInactive(value) {
  const c = String(value == null ? "" : value).trim().charAt(0);
  return c !== "" && INACTIVE_MARKS.indexOf(c) >= 0;
}

// ---- キャッシュ書き込み（チャンク分割） ----
function writeToCache(cache, key, value) {
  try {
    const chunkCount = Math.ceil(value.length / CACHE_CHUNK_SIZE);
    cache.put(key + "_count", String(chunkCount), CACHE_TTL_SECONDS);
    for (let i = 0; i < chunkCount; i++) {
      const chunk = value.substring(i * CACHE_CHUNK_SIZE, (i + 1) * CACHE_CHUNK_SIZE);
      cache.put(key + "_" + i, chunk, CACHE_TTL_SECONDS);
    }
  } catch (err) {
    // キャッシュ保存に失敗しても処理は継続する（次回また保存を試みる）
  }
}

// ---- キャッシュ読み込み（チャンク結合） ----
function readFromCache(cache, key) {
  const countStr = cache.get(key + "_count");
  if (!countStr) return null;

  const chunkCount = Number(countStr);
  let result = "";
  for (let i = 0; i < chunkCount; i++) {
    const chunk = cache.get(key + "_" + i);
    if (chunk == null) return null; // 一部でも欠けていればキャッシュ無効
    result += chunk;
  }
  return result;
}
