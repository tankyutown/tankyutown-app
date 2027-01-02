# CLAUDE.md — このリポジトリで作業する Claude Code への指示

「探究タウンアプリ」（スプレッドシート「探究者DB」をメンバー向けに表示するWebページ）です。
「探究者DB」はシートの名前で、GAS やツールが名前で探しているので変えない。Webページの名前は「探究タウンアプリ」と書く。
まず `README.md` を読んでください。
作業の決まり（日本語で会話する・作業ブランチ・「mainにマージしてください」でだけマージ・秘密と個人情報の扱い）は、
Discordのツールのリポジトリ（tankyutown/tankyutown）の `CLAUDE.md` と同じです。

- **メンバーには未成年もいる。** GAS からページに渡す列（`PUBLIC_COLUMNS`）を増やすときは、メンバーに見せてよい情報か確かめる。
- **ページは一般公開。データは合言葉（`MEMBER_DIRECTORY_PASSPHRASE`）が合ったときだけ返す。** この確認を外したり、合言葉の前にデータやキャッシュを返したりしない。
- データを渡す GAS は tankyutown/tankyutown の `gas/member_directory.gs`（このリポジトリには置かない）。
- **ログインの証明・`code` を、URL・ログ・画面に出さない。** Discord ログイン（試し中）の窓口は tankyutown/tankyutown の `supabase/functions/app-login`。メンバー用のデータは `askMember` で聞く。
- アカウント画面（`page=me`）に出すのは、ログインした本人の分だけ。だれの分かは GAS が証明から決める（ページから会員番号を送らない）。端末に新しく何かを覚えるときは、`forgetMember` で消すものにも足す。
- **合言葉を URL に付けない。** GAS へは POST（本文）で送る。合言葉のまちがいの制限（GAS の `answerWithGuard`）を通らない入り口を作らない。
- この Apps Script のプロジェクトの `doGet`・`doPost` は GAS の `member_directory.gs` だけ。
- `index.html` の「🤝 1on1に誘う」は、GAS（tankyutown/tankyutown の `gas/one_on_one.gs`）と `page=oneonone` でやり取りする。返ってきた文は `textContent` で出す。
- `group.html` はメンバーも使うグループ分けツール。前と同じ組み合わせを避けるため、名前を GAS（`page=group`、tankyutown/tankyutown の `gas/town_tools.gs`）に送る。送り先は `connect-src` に書いた所だけ。**前の記録（だれとだれが組んだか）を画面に返さない・リセットの窓口を作らない**。使えないときは、くじ引きだけで動くようにしておく。名前は `textContent` で出す。
- `host.html`（進行ツール）・`question.html`（問いづくり）・`common.html`（共通点さがし）は、入れた名前や文をどこにも送らない。`common.html` に出すのは探究ネームと探究タグだけ。
- `quiz.html`（メンバークイズ）は、探究者DB の `クイズ` 列が `しない`（`×`）の人を出さない。**列が無いときに「準備中」にする確認を外さない**。ヒントは探究タグと趣味だけ。
- `links.html`（リンク集）の中身は、シート「リンク集」から GAS（`page=links`）で受け取る。このリポジトリは公開なので、リンクを直接書かない。http/https 以外のリンクは出さない。
- `schedule.html`（日程合わせ）は、文をつくるだけなら何も送らない。答えを集めるときだけ GAS（`page=datepoll`、`gas/date_poll.gs`）に送る。
- **合言葉が変わった・ログインが切れたときの案内は、どのツールでも同じにする。** GAS に聞いて断られたところでは、必ず `tools.js` の `tellFailure`（`showError` なら3つ目の引数）を使う（「少し待って」とだけ書かない）。
- ツールのページの共通の部品は `tools.js`・`tools.css`。変えたら、全部のツールのページを確かめ、`?v=` の番号を全ページそろえて増やす。
- いちばん上の帯と右上のメニューは、どのページにも出す（`index.html` は直接、ほかは `header.js`・`header.css`）。メニューを変えるときは両方を直す。**ツールを足すときは、メニューではなく `tools.html`（タウンツール）に並べる。** 新しいページにも `header.js` を読み込む。
- `staff.html` は運営用の統計サイト。GAS とは `page=stats` でやり取りする（GAS 側は tankyutown/tankyutown の `gas/stats.gs`）。このリポジトリは公開なので、本物の数字を書かない。発信用の「5名未満はまとめる」を外さない。「運営」ロールがあるかの判断は GAS がする（ページの側だけで隠して済ませない）。
- 変えたら `node tests/page.test.js` を流す。GitHub に送ると Actions「テスト」も流れるので、結果を確かめる。ページはブラウザで開いて、偽のデータで表示を確かめる。
- メンバーが書いた文字（名前・タグ・リンクなど）を `innerHTML` に入れるときは、必ず `escapeHtml()` を通す。リンクは http/https のものだけにする。
