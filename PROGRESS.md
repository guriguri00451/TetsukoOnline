# PROGRESS

| 日時 | タスク | 担当 | 段階 | 結果 | メモ |
|---|---|---|---|---|---|
| 2026-12-12 | T-001 | Sonnet | 1 | completed | ci/lint/typecheck/test/build を指示役が再実行して成功。orch/m0 にマージ済み |
| 2026-12-12 | T-003 | Sonnet | 1 | completed | pose.ts を読んで確認。全条件を再実行して成功。MediaPipe 行列は軸反転せず cm→m のみ（OpenGL 流で Three.js と同じ向き）。ミラーは表示側の責務 |
| 2026-12-12 | T-002 | Sonnet | 1 | completed | v/vt は別系列（2694 コーナーで相違）だが、同一頂点への別 UV 割当は 0 件で頂点単位に変換可能と独立検証。全条件を再実行して成功 |
| 2026-12-12 | (指示役) | - | - | - | PROGRESS.md が Prettier に引っかかり lint が落ちた → .prettierignore に追加（指示役の起票ミス） |
| 2026-12-12 | T-005 | Sonnet | 1 | completed | studio/** のみ変更。lint/typecheck/test(36)/build を再実行して成功。見た目（チェッカーの上下・FaceAnchor 位置/スケール）は T-006 で人間確認 |
| 2026-12-12 | T-004 | Sonnet | 1 | 差し戻し(1回目) | 全条件は通ったが、landmarks.ts が y を 1-y に反転するのに unwrap.ts が UNPACK_FLIP_Y_WEBGL 未設定で、顔が上下逆にサンプルされる論理バグ。テストでは検出できない。UNPACK_FLIP_Y_WEBGL=true を足す方針で差し戻し |
| 2026-12-12 | T-004 | Sonnet | 1(2回目) | needs-human-review | 差し戻し修正を確認。lint/typecheck/test(44)/build 成功、CDN の wasm・モデルは 200。orch/m0 にマージ済み。カメラでの見た目（/debug-unwrap.html で顔の上下・向き）は人間確認待ち |
| 2026-12-12 | T-006 | Sonnet | 1 | 差し戻し(1回目) | 全条件は通ったが、translation（カメラ座標の絶対位置・z≈-0.5m）をそのまま 3cm にクランプしており、顔が常に頭の奥へ押し込まれる。基準位置からの相対移動にクランプする方針で差し戻し |
| 2026-12-12 | T-006 | Sonnet | 1(2回目) | needs-human-review | 差し戻し修正を確認。lint/typecheck/test(59)/build 成功、dev で / が 200。orch/m0 にマージ済み。カメラでの見た目は人間確認待ち |
| 2026-12-13 | T-005 | 人間 | 3 | NG | / で顔メッシュが頭の球に埋まり、あごだけ見える。T-005-fix1 を起票（avatar.ts の Skull を顔の後ろへ） |
| 2026-12-13 | T-005-fix1 | Sonnet | 1 | needs-human-review | 境界ボックス(cm) x±7.743 y-9.403〜8.262 z-2.436〜7.587 を根拠に Skull を後ろへ(z -0.045→-0.08)、FaceAnchor.y を顔の縦中心に合わせた。球内頂点は独立計算で 6/468(1.3%・最大6mm・耳側の縁)。lint/typecheck/test(61)/build 成功。見た目は再確認待ち |
| 2026-12-13 | T-007 | Sonnet | 1 | needs-human-review | lint/typecheck/test(80)/build 成功。重み: 縦=頂点13(内唇上)y→0, 頂点14(内唇下)y→1 の smoothstep、横=口角|x|+0.5cmまで1,|x|=7.0cmで0。下降量デフォルト3cm(?jawDrop=)、補間alpha0.5。SPEC/TECH 更新済み。残課題: jawOpen が取れない場合 tracker の rVFC 内で例外→トラッキングが止まり、エラーはコンソールのみ(画面表示なし)。通常のモデルでは起きない |
| 2026-12-13 | T-008 | Sonnet | 1 | 差し戻し(1回目) | 全条件は通ったが、口の中の18枚をテクスチャ側から外したため、黒が半透明の間(jawOpen 0.05〜0.35=会話中)は後ろの頭の球が透けて青灰色にちらつく設計。テクスチャは全三角形に残し、黒を重ねる方針で差し戻し |
| 2026-12-13 | T-008 | Sonnet | 1(2回目) | needs-human-review | 差し戻し修正を確認。テクスチャは全三角形、黒は口の中18枚(54 index)を別グループで重ね、polygonOffset(-1)。lint/typecheck/test(94)/build 成功。不透明度 smoothstep(jawOpen 0.05〜0.35)。見た目は人間確認待ち |
| 2026-12-13 | T-009 | Sonnet | 1 | needs-human-review | 口の中の色を 0x2b0d10・最大の濃さ 0.85 に(仮)。?mouthColor=RRGGBB / ?mouthOpacity=0〜1 で調整可。lint/typecheck/test(107)/build 成功。見た目は人間確認待ち |
| 2026-12-13 | T-010 | Sonnet | 1 | needs-human-review | mouthPucker/mouthSmile を jawOpen と同じ方式でメッシュ変形。影響半径 すぼめ3.5cm・笑顔2.5cm、デフォルト puckerX0.4/puckerZ1.0/smileUp0.8/smileX0.5、補間alpha0.5。SPEC/TECH 更新済み。lint/typecheck/test(125)/build 成功。見た目は人間確認待ち |
| 2026-12-13 | T-004〜T-010 | 人間 | 3 | completed | 人間が実機で確認し「今のでOK」。顔の貼り付け・口の開閉・口の中の色・すぼめ・笑顔まで含めて承認。M0 完了 |
| 2026-12-14 | T-105 | Sonnet | 1 | completed | studio/** のみ変更。lint/typecheck/test(135)/build を再実行して成功、orch/m1 にマージ済み。seated オプション省略時は従来動作。見た目は T-106 で人間確認 |
| 2026-12-14 | T-101 | Sonnet | 1 | 差し戻し(1回目) | typecheck/test(62)は通ったが lint が protocol.test.ts:186 の未使用変数 _jawOpen で失敗。ルールをゆるめず直す方針で差し戻し |
| 2026-12-14 | T-101 | Sonnet | 1(2回目) | completed | lint 修正を確認。lint/typecheck/test(統合後197)/build 成功、orch/m1 にマージ済み |
| 2026-12-14 | (指示役) | - | - | - | new-child の土台が初期コミットだった（既知）。指示文冒頭の git merge orch/m1 で取り込ませ、報告時に再確認する |
| 2026-12-14 | T-104 | Sonnet | 1 | completed | remotePose.ts を読んで確認（take は返した姿勢より古いものを捨てる・delay 0 は最新）。lint/typecheck/test(220)/build を統合後に再実行して成功、orch/m1 にマージ済み |
| 2026-12-14 | T-103 | Sonnet | 1 | 差し戻し(1回目) | 全条件は通ったが peer-left で role を保持しており、host 退出後に guest が host に昇格する PLAN/rooms.ts の規則と食い違う（次の相手が来ると双方が offer 待ちで接続不能）。peer-left で guest→host に更新する方針で差し戻し |
| 2026-12-14 | T-103 | Sonnet | 1(2回目) | completed | peer-left で guest→host に更新（テスト3件追加）。ただしサーバ(T-102 lobby.ts)が peer-left 後に joined{host} を再送するので、差し戻しは結果的に冗長（害なし・同じ結果）。lint/typecheck/test/build 成功、orch/m1 にマージ済み |
| 2026-12-14 | T-102 | Sonnet | 1 | completed | rooms.ts/lobby.ts/wrangler.jsonc/vite proxy を読んで確認。deploy は未実行。統合後 lint/typecheck/test(251)/build 成功、orch/m1 にマージ済み。wrangler dev の実起動は T-106 で確認 |
| 2026-12-14 | T-106 | - | - | 範囲拡張 | ワーカーの質問に回答：peer.ts に getStats() と onConnectionStateChange を後方互換で追加してよい（PLAN の接続状態・getStats 表示に必須のため）。他の net/** は不可 |
| 2026-12-14 | T-106 | Sonnet | 1 | 差し戻し(1回目) | lint/typecheck/test(275)/build は通り /ws は 101 だったが、call.ts が joined のたびに onNotice(null) を呼ぶため、host 退出時に peer-left の直後の joined{host} で「相手が退出しました」が即消える。通知を消すのは peer-joined のときだけにする方針で差し戻し |
| 2026-12-14 | T-106 | Sonnet | 1(2回目) | needs-human-review | 修正を確認（shouldClearNotice を callLogic.ts に切り出し、peer-left 後の joined では退出通知を消さない）。統合後 lint/typecheck/test(279)/build 成功。指示役が wrangler dev(8787) と vite(5176) を起動し /ws が両方 101、/ が 200 を確認、プロセスは停止。2 タブでの顔・口・声・退出表示・満室は人間確認待ち |
| 2026-12-14 | T-105, T-106 | 人間 | 3 | completed | 人間が 2 タブで確認し「いけた」。M1 完了 |
| 2026-12-14 | T-201 | Sonnet | 1 | completed | 範囲外の signalingState.ts / lobby.ts に「未対応は無視/invalid-message」だけの最小修正を許可（各タスクで typecheck を通す PLAN 方針のため）。統合後 lint/typecheck/test(319)/build 成功、orch/m2 にマージ済み。protocol の preference は `any`、T-202 の matching は `either` で名前が違う → T-203 で変換させる |
| 2026-12-14 | T-202 | Sonnet | 1 | completed | matching.ts を読んで確認（assignRoles の全組み合わせ・10 秒は「超えたら」・直前の相手除外）。orch/m2 にマージ済み |
| 2026-12-14 | T-206 | Sonnet | 1 | completed | lobbyForm/lobbyScreen/index.html のみ。main.ts には未結線なので見た目は T-207 でまとめて人間確認 |
| 2026-12-14 | T-203 | Sonnet | 1 | completed | lobbyState.ts / lobby.ts を読んで確認（skip で両者 idle・lastPeerId 記録・待機者がいる間 1 秒タイマー）。any→either 変換あり。統合後 lint/typecheck/test(315)/build 成功、orch/m2 にマージ済み。getIceServers() は worker/src/iceServers.ts（T-204 で差し替え） |
| 2026-12-14 | T-205 | Sonnet | 1 | completed | callQueue.ts（skip/stop/自動 requeue）・signalingState の matched/peer-left を読んで確認。call.ts は typecheck 維持のため残し、T-207 で置換。ワーカーが `npx prettier` を実行し一度キャッシュへ取得したが、リポジトリの package.json/lockfile に差分なし。統合後 lint/typecheck/test(331)/build 成功、orch/m2 にマージ済み |
| 2026-12-14 | T-204 | Opus | 9(最終レビュー) | マージ可（MUST なし） | SHOULD1: await 中の leave→別 preference で再 queue すると古い組が適用され希望と違う役割になる。SHOULD2: queue/leave のレート制限なし（ハッカソン規模は許容、TURN 発行は通信量課金のみ）。SHOULD3: 発行が直列で遅い API だと他の組が止まる。NIT: :53 の URL 除外、iceServers.ts 削除。1・3・NIT を Sonnet に修正依頼（同タスクの追加ラウンド）、2 は許容 |
| 2026-12-14 | T-204 | Sonnet | 1(+レビュー修正) | completed | 修正差分（enqueuedAtMs 照合・発行の使い回し・:53 除外・iceServers.ts 削除）を読んで確認。統合後 lint/typecheck/test(353)/build 成功、orch/m2 にマージ済み。`.dev.vars` は .gitignore 済み。TURN の実疎通は未確認（キー設定後に人間が回線を分けて確認） |
| 2026-12-14 | T-207 | Sonnet | 1 | needs-human-review | main.ts のセッション管理・call.ts 一本化・旧 join/?room= 削除・SPEC/TECH 更新を読んで確認。統合後 lint/typecheck/test(321)/build 成功、ワーカーが dev:worker と dev の /ws=101 を確認しプロセス停止済み。旧メッセージの残りを grep して TECH の説明以外に無いことを確認。指示役は内蔵ブラウザのスクショは未実施（カメラ・マイクが要るため）。見た目と 5 項目の動作は人間確認待ち。TURN の実疎通は人間がキー設定後に確認 |
| 2026-12-14 | M3 開始 | 指示役(Sonnet) | - | - | PLAN.md は人間の回答（決まったこと 1〜5）込みで確定済みと解釈して実行ループへ。Run=run_2b3fdaabb84d。T-301・T-302・T-307 を Sonnet ワーカーで同時起動（new-child、指示文冒頭で orch/m3 をマージさせる） |
| 2026-12-14 | T-301 | Sonnet | 1 | completed | protocol.ts の diff を読んで確認（strictObject・codePoint 数え・定数 export。TOPIC_ID_MAX_LENGTH も追加）。shared/src/index.ts は無く package main が protocol.ts のため import 可。orch/m3 にマージ済み。統合後 lint/test(350) 成功 |
| 2026-12-14 | T-302 | Sonnet | 1 | 差し戻し(1回目) | 報告は『typecheck 通る』だったが noUncheckedIndexedAccess で showClock.ts:14 が TS2532（ワーカー側でも再現）。orch/m3 にはマージ済みで typecheck が一時的に赤。修正が入るまで新規ワーカーは起動しない |
| 2026-12-14 | T-302 | Sonnet | 1(2回目) | completed | entries() に変更して typecheck 解消。統合後 lint/typecheck/test/build 成功 |
| 2026-12-14 | T-307 | Sonnet | 1(+追加ラウンド) | needs-human-review | ローカル定数を shared の GUEST_*_MAX_LENGTH に差し替え済み。統合後 lint/typecheck/test(362)/build 成功。1280px でスクショ：入力欄 3 つ・2 ボタン・見出しは重ならず収まる。この環境にカメラが無く「起動に失敗しました」の赤いエラー表示が出るため、プレビューとの重なりは未確認 → 人間が確認 |
| 2026-12-14 | T-303 | Sonnet | 1 | completed | topics.ts を読んで確認（zod 検証・重複 id 拒否・引き直し）。統合後 lint/typecheck/test(388)/build 成功。**web/package.json に zod が未宣言**（shared 経由で hoist されて動く）→ 後で宣言を足す小タスクが必要 |
| 2026-12-14 | T-305 | Sonnet | 1 | completed | studio/** のみ。WIDE_SHOT は循環 import 回避で wide.ts に移動し scene.ts から再エクスポート。統合後 lint/typecheck/test(388)/build 成功 |
| 2026-12-14 | (指示役) | - | - | - | ネットワーク断で T-304・T-306・T-308 が ENOTFOUND で停止（T-304 は API リトライ 1 時間超）。接続復旧後、3 体に再開を send。T-306・T-308 は起動直後で土台が 7ef3557 のまま（指示文冒頭の git merge orch/m3 で取り込ませる）。報告時に土台を確認する |
| 2026-12-14 | T-304 | Sonnet | 1 | completed | cameraDirector.ts を読んで確認（0.8 秒持続・3 秒保持・初期 wide、しきい値は仮の名前付き定数）。統合後 lint/typecheck/test(402)/build 成功 |
| 2026-12-14 | T-309 | Sonnet | - | dispatched | 依存 T-301〜T-304 統合済みの orch/m3 から起動 |
| 2026-12-15 | T-306 | Sonnet | 1 | completed | media.ts を読んで確認（同一オリジンの絶対パスだけ許可・失敗は warn して無音続行）。generate:audio を再実行して WAV の差分なし（再現性 OK）、長さ 25/5/10 秒。統合後 lint/typecheck/test(413)/build 成功。MediaPlayer の実機再生は T-310 で確認 |
| 2026-12-15 | T-308 | Sonnet | 1 | needs-human-review | showOverlay.ts を読んで確認（textContent のみ・カンペは司会だけ・m:ss は切り上げ）。統合後 lint/typecheck/test(424)/build 成功。見た目は T-310 でまとめて人間確認 |
| 2026-12-15 | T-303-zod | Sonnet | - | dispatched | web/package.json に zod 宣言を追加する小タスク（T-303 のワーカーへ追加依頼、ctx 新規）。T-310 より前に統合する |
| 2026-12-15 | T-309 | Sonnet | 1 | completed | showController.ts を読んで確認（向き違い無視・reset 後 idle・司会 finished 1 回）。気づき：司会のカメラは OP/アイキャッチ/ED でも levels で切り替わる（SPEC 上の制約が無ければ許容、人間確認で判断）。統合後 lint/typecheck/test(443)/build 成功 |
| 2026-12-15 | T-303-zod | Sonnet | 1 | completed | web/package.json と lockfile の差分は zod の宣言 1 行ずつだけ。npm ci 含む全検証成功、orch/m3 にマージ済み |
| 2026-12-15 | T-310 | Sonnet | - | dispatched | 依存 T-305/306/308/309 統合済みの orch/m3 から起動。結線の副作用は showRunner に切り出してテストさせる |
| 2026-12-15 | T-310 | Sonnet | 1 | needs-human-review | showRunner.ts・main.ts・call.ts・peer.ts の差分を読んで確認（AudioContext はクリック同期区間で作成・reset 後は次の start まで古いメッセージ無視・司会が ED 中に先に leave したらゲストは番組の終わり扱い・?showSpeed は DEV のみ 1〜60）。統合後 lint/typecheck/test(475)/build 成功。指示役が dev:worker と dev を起動し /ws=101・/media.json・/topics.json・/audio/op.wav=200 を確認、プロセスは停止。**注意**：ワーカーが後片付け中に Orca Helper(PID 61250) を誤って kill したと報告（Orca は応答しており実害は確認できず）。?showSpeed 時はゲストの『番組全体の残り』表示だけ司会とずれる（docs に記載） |
| 2026-12-17 | T-351 | Sonnet | - | dispatched | Run run_7495e4abf733。ctx_1c6f93af7760。指示文冒頭で git merge orch/m3.5 を指示。報告時に土台を確認する |
| 2026-12-17 | T-353 | Sonnet | - | dispatched | ctx_cbb8a3f8cbd4 |
| 2026-12-17 | T-354 | Sonnet | - | dispatched | ctx_08639f698a42 |
| 2026-12-17 | T-351 | Sonnet | 1 | completed | protocol.ts の差分を読んで確認。統合後 lint/typecheck/test(497) 成功 |
| 2026-12-17 | T-353 | Sonnet | 1 | 差し戻し(1回目) | 報告は typecheck 通過だったが、統合後 web の typecheck が audioMix.test.ts:48,65 で TS2532。orch/m3.5 に一時的に赤。T-354 も統合済み(test 525 通過)。修正が入るまで新規ワーカーは起動しない |
| 2026-12-17 | T-354 | Sonnet | 1 | completed | compositor.ts を読んで確認（描かないものを描かない・coverRect/wrapText は純粋関数）。統合後 lint/test(525) 成功 |
| 2026-12-17 | T-353 | Sonnet | 1(2回目) | completed | firstSource ヘルパで解消。統合後 lint/typecheck/test(525)/build 成功 |
| 2026-12-17 | T-355 | Sonnet | - | dispatched | 見た目は T-356 で人間確認 |
| 2026-12-17 | T-352 | Sonnet | 1 | completed | consent.ts を読んで確認。気づき：司会は自分が NG でもゲスト回答か 12 秒まで待ってから決める（仕様どおり。即 false にする短縮は可能）。統合後 lint/typecheck/test/build 成功 |
| 2026-12-17 | T-355 | Sonnet | - | 質問 | jsdom 未導入。人間が devDependency 追加を承認（web/package.json + lockfile のみ）。判定時に差分がそれだけか確認する |
| 2026-12-17 | T-355 | Sonnet | 1 | needs-human-review | recordScreens.ts を読んで確認（textContent のみ・二重クリック防止・revoke は閉じるとき）。差分は jsdom 宣言＋lockfile 追加のみ。統合後 npm ci/lint/typecheck/test(560)/build 成功。見た目は T-356 で人間確認 |
| 2026-12-17 | T-356 | Sonnet | - | dispatched | ctx_6887d6ac155d。docs は T-356-docs（ctx_07dbf2234ec8）に分離（触るファイルが重ならない）。docs 側の worktree は 7ef3557 から作られたので、報告時に merge-base で土台を確認 |
| 2026-12-17 | T-356-docs | Sonnet | 1 | completed | docs 8 ファイルのみ。lint 成功。未対応：wiki/spec/matching.md に古い「収録 OK/NG で点数」の記述が残る（範囲外） → 人間に報告 |
| 2026-12-17 | T-356 | Sonnet | 1 | needs-human-review | main.ts/call.ts/showEnd.ts の差分を読んで確認（開始順は司会=decision 送信直後・ゲスト=受信後、途切れ時は shouldRequeue で待機に並ばない、leave→stop→teardown の順）。統合後 lint/typecheck/test(580)/build 成功。指示役が dev:worker と dev を起動し / =200・/ws=101 を確認後、自分で起動した PID だけ停止。2 ウィンドウでの録画確認は人間 |
| 2026-12-17 | M3.5 | 人間の指示 | - | main へ反映 | ローカル main を orch/m3.5 へ fast-forward（d1cab9e まで）。push はしていない |
| 2026-12-19 | M4 計画 | 指示役(Opus) | - | 承認 | 人間の回答：名称は変えない／OP BGM・セットは M4 から外す／glb はローダーだけ先に／非対応判定は UA で Chrome を見ず機能と iOS で判定。orch/m4 を orch/m3.5(7be619e) から作成し、docs 下書きと PLAN を ce893a2 でコミット |
| 2026-12-19 | T-403 | Sonnet | 1 | completed | callLogic に notify-peer-left effect を追加（in-call の peer-left のみ）。signalingState は変更なし。統合後 lint/typecheck/test/build 成功。orch/m4 にマージ済み |
| 2026-12-19 | T-402 | Sonnet | 1 | completed | avatarModel.ts を読んで確認。404 以外の非 OK（500 等）は例外にする挙動を採用（黙って仮モデルにしない）。統合後 lint/typecheck/test/build 成功 |
| 2026-12-19 | T-401 | Sonnet | 1 | needs-human-review | browserSupport/cameraError/entryScreens を読んで確認（textContent のみ）。統合後 lint/typecheck/test(620)/build 成功。見た目は T-404 で確認 |
| 2026-12-19 | T-404 | Sonnet | 1,2 | needs-human-review | main.ts の差分を読んで確認（トラッカー失敗は致命的エラーのまま、通知は effect→onStateChange の順で消えない）。統合後 lint/typecheck/test(620)/build 成功。/ =200・avatar.glb 無しで仮モデル。1280px でタイトル画面を撮って崩れなし。カメラが使えない画面はヘッドレスで撮れず人間確認。dev は別プロセス(PID 79328, main/web)が既に 5173 で動いていたので触っていない |
| 2026-12-19 | T-405 | Sonnet | 1 | completed | docs 9 ファイルのみ。TECH 8.1 の glb 記述を確認。lint 成功、grep 残り 0 件。TECH 9.1 の独自ドメイン記述も「公開時に決める」に変更（範囲内の整合） |
| 2026-12-19 | T-501 | Sonnet | 1 | completed | shared/guestLook.ts と guest:look。統合後 lint/typecheck/test(643) 成功。README (1).md の prettier 警告は M4 未コミット分のコミット由来なので整形して解消 |
| 2026-12-19 | T-504 | Sonnet | 1 | needs-human-review | lookStorage/lookEditor を確認（innerHTML 無し）。統合後 lint/typecheck/test(656)/build 成功。見た目は T-506 で確認 |
| 2026-12-19 | T-503 | Sonnet | 1 | completed | guestAvatar.ts（複製時にマテリアルも複製）・seats/scene の factory 分離を確認。統合後 lint/typecheck/test(671)/build 成功。scene.ts の旧 createAvatar オプションは互換で残存→T-506 で main.ts を移したら削除 |
| 2026-12-19 | T-505 | Sonnet | 1 | completed | callLogic/call.ts の guest:look を確認（ゲストのみ送信・司会のみ受理）。統合後 lint/typecheck/test(676)/build 成功。main.ts への結線は T-506 |
| 2026-12-19 | T-502 | Sonnet | 1 | needs-human-review | guest-parts.glb（685KB・約1.2万三角）を実 glb で loadGuestPartsTemplate＋createGuestAvatarFactory＋applyGuestLook に通して検証OK（一時テストは削除）。preview_all.jpg で作風は徹子と揃い、髪は顔の窓を塞がない。懸念：short/bob/ponytail は正面だと似ている。追加ノード Bottom（ズボン・靴）は Torso の子。統合後 lint/test/build 成功 |
| 2026-12-19 | T-506 | Sonnet | 1,2 | needs-human-review | main.ts 結線を確認（旧 createAvatar 削除済み）。範囲外の追加2点を許容：index.html に徹子/ゲストのプレビュー切替ボタン（トップに役割選択が無かったため）、guestAvatar.ts の空配列 add() ガード。統合後 lint/typecheck/test(676)/build 成功。1280px のゲスト画面（仮パーツ時）でパネル崩れ無し。実 glb での見た目・リロード保持・2ウィンドウ・メガネ位置・寄りカメラは人間確認。徹子プレビューが近すぎる件は既存挙動 |
| 2026-12-19 | T-507 | Sonnet | 1 | completed | docs 10 ファイルのみ。guest-parts-contract.md の内容を確認。統合後 lint/typecheck/test/build 成功 |
| 2026-12-19 | M5.5 計画 | 指示役(Opus) | - | 承認 | 人間の回答：ネタ髪型・肩書き系の衣装・手の小物と帽子のネタ化／ネタ全振り／既存 ID は消してよい。orch/m5-neta を orch/m5(1096c0c) から作成。帽子の高さは髪ごとの hatLift（glb extras）で合わせる |
| 2026-12-19 | T-551 | Sonnet | 1 | completed | lint/typecheck/test(684)/build 成功を自分で確認。必要なテスト（古い形の拒否・HandAcc不足・Torsoの子・hatLift非加算・none・エディタ）あり。orch/m5-neta にマージ（統合用 worktree: ../m55-integration）。実 glb は T-554 待ち |
| 2026-12-19 | T-552 | Sonnet | 1 | completed | preview_all.jpg を確認。regent を 1 回差し戻し→平たいキャップ状に変わり、リーゼントらしさは弱いが他の髪と区別できるので通過。人間確認項目に「regent の見え方」。hatLift: afro 0.5/regent 0.4/chonmage 0.4/mohawk 0.55/moriage 1.05。render_preview.py の HERE を __file__ 基準に修正（許容） |
| 2026-12-19 | T-553 | Sonnet | 1 | completed | preview_all.jpg でメガネ3種・手の小物5種が見分けられ、手からのはみ出し無しと判断（マイクは細め・星サングラスは小さめ）。orch/m5-neta にマージ |
| 2026-12-19 | T-554 | Sonnet | 1,2,3 | completed(人間確認済み) | preview_all.jpg で服7種を見分けられると判断。glb 1.13MB・19,898 三角形。ワーカーの一時テスト（全ID・hatLift・294組）成功・削除済み。統合後 lint/typecheck/test(684)/build 成功。人間確認：パーツ切替・寄りカメラ・鼻メガネと顔映像・regentの見え方。Blender はコマンドライン実行（MCP 不使用） |
| 2026-12-19 | T-555 | Sonnet | 1 | completed | docs 7 ファイル。古い ID の grep 0 件、lint 成功。orch/m5-neta にマージ。M5.5 全タスク完了（T-554 は人間確認待ち） |
| 2026-12-19 | M5.5 | 人間 | 3 | OK | 人間が `/` のゲストプレビューで目視確認。M5.5 完了。統合用ブランチ orch/m5-neta（main へのマージは人間） |
| 2026-12-19 | T-602 | Sonnet | 1 | completed | flowerColors.ts を読んで確認（直前の色を除いて選ぶので乱数消費が一定）。統合後 lint/typecheck/test 成功 |
| 2026-12-19 | T-602 | Sonnet | 1 | 差し戻し(1回目) | 統合後に web の typecheck が flowerColors で TS2345（noUncheckedIndexedAccess）。指示役が typecheck の出力を worker 分しか見ずに completed と記録したのは誤り（上の行は取り消し）。修正が入るまで新規ワーカーは起動しない |
| 2026-12-19 | T-601 | Sonnet | 1 | completed | 土台 d6a3562 を確認。CSS 64 ルール同一、#error と [hidden] だけ順序が前へ（[hidden] は !important なので影響なし）。統合後 lint/test(689) 成功。typecheck/build は T-602 の赤のため未確定→T-602 修正後に再確認。1280px/375px の並置比較は未実施（headless は WebGL 非対応で entry-unsupported のみ）→T-603 以降の画面確認で見る |
| 2026-12-19 | T-602 | Sonnet | 1(2回目) | completed | undefined を明示分岐で処理。統合後 lint/typecheck/test(689)/build 終了コード 0 を自分で確認。T-601 の typecheck/build もこれで確定 |
| 2026-12-19 | T-603 | Sonnet | - | dispatched | 土台は orch/m6-2（T-601・T-602 統合済み） |
| 2026-12-19 | T-603 | Sonnet | 1,2 | needs-human-review | tokens.css/base.css/index.html/main.ts の差分を確認（新しい生の色コード無し、Google Fonts は link で読む）。統合後 lint/typecheck/test(689)/build 終了コード 0。見た目はワーカーが / で壁の背景と #stage 非遮蔽を確認、.tk-* は一時ページで確認済み。人間確認は T-604 以降の画面と合わせて |
| 2026-12-19 | T-604/T-605/T-606 | Sonnet | - | dispatched | 土台は orch/m6-2（T-603 統合済み）。T-607 は 3 体上限のため後から |
| 2026-12-19 | T-604 | Sonnet | 1,2 | needs-human-review | 差分は entry.css/base.css(#error)/index.html(#entry-*,#error)のみ・新しい生の色コード無し。統合後 lint/typecheck/test(689)/build 終了コード 0。ワーカーが 1280px/375px で 5 画面を確認（静的ページにビルド済み CSS を当てた確認で、実機 dev での通しは人間）。375px のはみ出しは解消。「入室」の文言はテストが「はじめる」前提のため変更なし（PLAN の記述は「はじめる」が正） |
| 2026-12-19 | T-607 | Sonnet | - | dispatched | T-604 の統合で枠が空いたので起動 |
| 2026-12-19 | T-606 | Sonnet | 1,2 | needs-human-review | showOverlay.ts を読んで確認（textContent のみ・名前テロップは OP 中だけ・花は出すたび pickFlowerColors）。統合後 lint/typecheck/test(691)/build 終了コード 0。ワーカーが本物の index.html の show ブロックを静的化して OP・4択・お題・ED を 1280px/375px で確認（375px は Chrome の最小幅で右が切れる）。実機は ?showSpeed=20 で通しを人間が確認 |
| 2026-12-19 | T-605 | Sonnet | 1,2 | needs-human-review | lobbyScreen.ts の差分を確認（pickFlowerColors の呼び出しは waiting 分岐の 1 か所）。innerHTML はテストの DOM 組み立てのみ。統合後 lint/typecheck/test(693)/build 終了コード 0。index.html は T-604/606 と衝突なく自動マージ。気になる点：375px で着せ替えパネルがフォーム下部に重なる（元の配置のまま max-height 45% で緩和）→人間確認で重なりを見て、直すなら修正タスク。実機の待機画面は未確認 |
| 2026-12-19 | T-607 | Sonnet | 1,2 | needs-human-review | 差分は record.css と index.html の自ブロックのみ・新しい生の色コード無し。統合後 lint/typecheck/test(693)/build 終了コード 0。ワーカーが hidden を解除した静的ページで 1280px/375px を確認。実機の収録フロー通しは人間 |
| 2026-12-19 | T-608 | Sonnet | - | dispatched | T-604〜607 統合済みの orch/m6-2 から |
| 2026-12-19 | T-608 | Sonnet | 1 | completed | SPEC 8・9 章/TECH 1 章/wiki 2 ファイルのみ。styles のファイル名が ls と一致、記述は実装どおり。統合後 lint/typecheck/test(693)/build 終了コード 0。M6 全タスク統合済み（T-603〜T-607 は人間の見た目確認待ち） |
| 2026-12-19 | I5-01 | Sonnet | 1 | completed | recorder.ts の差分を確認（finish で 1 回だけ resolve、タイマーとハンドラを解除）。統合後 lint/typecheck/test(692)/build 終了コード 0 |
| 2026-12-19 | I2-01 | Sonnet | 1 | completed | onError は省略可（debugUnwrap.ts が 2 引数で生成しているため。省略時 console.error）。統合後 test(694)/build 0 |
| 2026-12-19 | I4-01 | Sonnet | 1 | completed | Torso に Y スケール、Neck/Head は baseY×身長。HandAcc_* に逆スケール（指示外だが Torso 子で回転なしのため許容）。統合後 test(702)/build 0 |
| 2026-12-19 | I5-02 | Sonnet | - | dispatched | |
| 2026-12-19 | I5-03 | Sonnet | - | dispatched | main.ts が I4-02 と重なるため I4-02 は I5-03 の統合後に起動 |
| 2026-12-19 | I5-02 | Sonnet | 1 | 差し戻し(1回目) | close() で永久に isClosed を立てると、call.ts が同じ peer で次のマッチをする（release-peer→requeue）際に接続が作れなくなる。世代カウンタ方式へ変更を指示 |
| 2026-12-19 | I5-02 | Sonnet | 1(2回目) | completed | close 前に積まれたタスクだけ捨てる世代方式を確認。統合後 lint/typecheck/test(709)/build 0 |
| 2026-12-19 | I5-03 | Sonnet | 1 | completed | catch で releaseCameraStream し cameraStream=null。統合後 test(704)/build 0 |
| 2026-12-19 | I4-02 | Sonnet | - | dispatched | I5-03 統合後の orch/issues-1219 から |
| 2026-12-19 | I4-02 | Sonnet | 1 | completed | retargetGuestCamera/refreshGuestCamera を追加し、ゲスト席の applyGuestLook 2 箇所から呼ぶ。previewGuest は別アバターで CamGuest と無関係のため呼ばない。統合後 lint/typecheck/test(711)/build 0。#2/#4/#5 の全タスク完了。完了した 6 つの worker worktree は片付け済み（ブランチは残す） |

## Issue コメント案（人間が投稿・クローズ。統合用ブランチ `orch/issues-1219`）

**#2**：FaceTracker の `processFrame` 例外を try/catch し、`stop()` ＋ `onError` 通知に変更（`main.ts` で致命的エラー表示に接続）。onError は省略可（debugUnwrap.ts 互換、省略時 console.error）。`tracker.test.ts` 追加。lint/typecheck/test/build 通過。

**#4**：身長は Torso の Y スケール＋ Neck/Head の位置（baseY×身長）で表現し、ルート・Neck は scale(1,1,1)。HandAcc_* は逆スケール。ゲスト見た目適用後に CamGuest を顔位置へ置き直す処理を追加。シアー無し・非累積のテスト追加。

**#5**：(1) ShowRecorder.stop は onerror・stop() の throw・5 秒タイムアウトでも 1 回だけ resolve。(2) peer.ts は close() 前に積まれたタスクだけ捨てる世代方式（同じ peer で次のマッチをするため永久フラグにしない）、bitrate 失敗は warn で続行、send 例外は warn で false を返す。(3) 初期化失敗時に releaseCameraStream でカメラトラックを停止。各テスト追加。
残った懸念：peer の close() 時点で実行中のタスクは、その後 SDP を送る可能性がある（実害は小さいので未対応）。
| 2026-12-19 | I6-02 | Sonnet | 1 | needs-human-review | shouldShowDebug を追加。DEV か ?debug=1 以外は #debug を hidden にし毎フレーム更新も止める。統合後 test(717)/build 0。実機確認：dev では表示、ビルド成果物では ?debug=1 のときだけ表示 |
| 2026-12-19 | I6-01 | Sonnet | 1 | needs-human-review | compositor を clamp でなく tokens から読んだクリーム地(glass)＋金枠＋ink＋明朝に変更、ENDING_TEXT は showOverlay.ts に共有（index.html の #show-ending-text は直書きのまま同一文言）。canvas のフォールバック色は compositor.ts にのみ。実機の録画で見た目確認が必要 |
| 2026-12-19 | I6-03 | Sonnet | 1 | needs-human-review | 色グループをスウォッチ（aria-pressed）に。select 前提の既存テスト 1 件をスウォッチのクリック版に置換（理由：仕様変更）。統合後 lint/typecheck/test(722)/build 0。375px/1280px の見た目は未確認（人間） |
| 2026-12-19 | I6-04 | Sonnet | - | dispatched | I6-03 統合後から。#3 は Q1（Vercel の意味）待ち、#7 は I6 完了後にタスク化 |
| 2026-12-19 | I6-04 | Sonnet | 1,2 | needs-human-review | lobby.css/look-editor.css に @media(max-width:960px) を追加。ワーカーの 375/768/1280px 静的ページのスクショを指示役が 375・768 で確認：3 パネルの重なり無し（375px はフォームが狭く内部スクロール）。統合後 test(722)/build 0。実機（WebGL・タッチ）は人間 |
| 2026-12-19 | I7-03 | Sonnet | 1 | completed | unwrap.ts: uv/index バッファを保持して dispose で解放、link 後に deleteShader（失敗時 deleteProgram）。版数一致テストは ?raw で package.json を読む。統合後 test(726)/build 0 |
| 2026-12-19 | I7-04 | Sonnet | - | 質問→回答 | #preview-role の矢印キー対応には main.ts createPreview と lobbyScreen.ts の変更が要る。Issue m-6 の対象（index.html:26-47）に含まれるため許可（根拠：Issue 本文）。main.ts の鏡反転箇所（I7-01 が触る）は触らせない |
| 2026-12-19 | I7-06 | Sonnet | - | dispatched | |
| 2026-12-19 | I7-04 | Sonnet | 1 | needs-human-review | 着せ替えタブと役割タブに矢印/Home/End・roving tabindex・aria 連携。host 時は #lobby-panel ごと hidden（開始ボタンはパネル外なので影響なし）。触ったファイル：lookEditor.ts(+test)、index.html、main.ts(createPreview のみ)、lobbyScreen.ts(+test)。CSS は未変更で focus-visible の見た目は未確認（人間）。統合後 test(739)/build 0 |
| 2026-12-19 | I7-06 | Sonnet | 1 | completed | 取得→404/glb 判定→parse→エラー整形を glbLoader.ts の loadOptionalGlb/validateLoadedGlb に集約。公開 API（isGlb 等）と文言は維持、既存テスト無変更。GLTFLoader の生成は main.ts にあるため対象外（Issue の「3 箇所のローダー」は取得・検証の重複と解釈）。統合後 test(複数)/build 0 |
| 2026-12-19 | I7-01 | Sonnet | 1,2 | needs-human-review | M キーの鏡反転を body クラス（is-flipped、純関数 toggleMirrorFlip）に統一、生の色コードを tokens.css へ、record.css の 56px をトークン計算に、狭幅(720px 以下)で OP タイトルを状態表示の下へ。指示役が本編 375px のスクショを確認：OP タイトルと収録表示は重ならない（開発専用ボタン「次のパートへ」が重なるのは範囲外）。is-mirror は鏡枠の表示も兼ねるため別クラス is-flipped を採用。統合後 test(748)/build 0 |
| 2026-12-19 | I7-02 | Sonnet | - | dispatched | I7-01 統合後から |
| 2026-12-19 | I7-02 | Sonnet | 1 | 差し戻し(1回目) | frameAlpha/smoothstep の共通化は合格。ただし相手側アバター（callStage.stepRemote）の補間が dt 未対応のままで、m-4 の「30/60/120Hz で一定」を満たさない。dt を渡すよう指示 |
| 2026-12-19 | I7-02 | Sonnet | 1(2回目) | completed | 自分側・相手側(callStage.stepRemote)の両方に dt 補正（frameAlpha、100ms クランプ、60Hz 一致）。smoothstep は face/math.ts の 1 か所。callStage のテストは three.js 構築が要るため無し（dt 伝播は型で保証）。統合後 lint/typecheck/test(760)/build 0 |
| 2026-12-19 | I7-05 | Sonnet | - | dispatched | I7-02 統合後から。translation の上限は shared 側に 1m（送信側クランプ 0.03m の余裕）で置く指示 |
| 2026-12-19 | I7-05 | Sonnet | 1 | completed | 5 項目を 5 コミットで実装（callLogic 型移動、ConsentFlow の now 注入、getLookStorage、host 時 validate スキップ、translation 上限 1m=POSE_TRANSLATION_LIMIT_METERS）。統合後 lint/typecheck/test(767)/build 0 |
| 2026-12-19 | (片付け) | 指示役 | - | 注意 | I7-01 は needs-human-review だったのに、完了済みとまとめて worktree を削除してしまった（ルール違反）。ブランチ guriguri00451/I7-01 とコミットは残り、成果は orch/issues-1219 にマージ済みなので内容は失われていない。スクショは /tmp/i701 に残っている |

## Issue コメント案（続き）

**#6**：(1) 録画テロップを tokens.css のトークン（クリーム地＋金枠＋ink＋明朝）に合わせた（`readTelopStyle`、フォールバック付き、ENDING_TEXT は showOverlay.ts に共有）。(2) `#debug` は DEV か `?debug=1` のときだけ表示（`shouldShowDebug`）。(3) 着せ替えの色選択をスウォッチ（aria-pressed）に戻した。(4) `@media (max-width: 960px)` で鏡・フォーム・着せ替えを縦に積み、重ならないようにした（375/768/1280px を静的ページで確認）。実機確認が必要：録画のテロップ、?debug=1、375px のフォームの内部スクロール、タッチ操作。

**#7**（対応分：m-1〜m-8、S-2、S-3。S-1・S-4・S-5 は別 Issue）：m-1 鏡反転を body クラス（is-flipped）に統一／m-2 生の色コードをトークン化／m-4 補間を dt 補正（自分・相手の両方、100ms クランプ）／m-5 unwrap の GL リソース完全解放／m-6 タブの矢印キー・roving tabindex・aria 連携、司会時の空 tabpanel 解消／m-7 record.css の 56px をトークン計算に、狭幅で OP タイトルが収録表示と重ならないよう調整／m-8 5 項目（型移動、時刻注入、localStorage 保護、host 時の検証省略、pose.translation 上限 1m）／S-2 GLB 取得・検証の共通化と smoothstep の 1 か所化／S-3 MediaPipe 版数一致テスト。
残った懸念：開発専用ボタン「次のパートへ」が 375px で状態表示と重なる（開発専用・範囲外）。
| 2026-12-19 | I6-01, I6-02, I6-03, I6-04, I7-01, I7-04 | 人間 | 3 | OK → completed | 人間が実機で確認（録画テロップ、?debug=1、色スウォッチ、狭幅配置、鏡反転、タブ操作）。指示役は人間の「確認済みました」を受けて completed に更新 |
| 2026-12-19 | I3-01 | Sonnet | 1 | 実装済み・マージ保留 | Origin 検証（isAllowedOrigin、完全一致のみ・ワイルドカード不可、null/無しは拒否）。ログに Origin/IP を出さない。Opus 最終レビューの結果を待ってからマージ |
| 2026-12-19 | I3-02 | Sonnet | 1 | 実装済み・マージ保留 | 接続数 200 で 503、不正メッセージ 5 回・1 秒 30 件超で close(1008)。limits は handleClose で必ず削除。Opus 最終レビューの結果を待ってからマージ |
| 2026-12-19 | I3-review | Opus | - | dispatched | #3 は認証・権限に近い変更のため、マージ前に Opus ワーカーが読み取り専用でレビュー（実装はさせない）。本番は Cloudflare 1 か所、*.workers.dev（人間の決定：Vercel は使わない） |
| 2026-12-19 | I3-review | Opus | - | 修正が必要(中1) | レート上限 30/秒だと ICE 候補（bundlePolicy 既定で 3 トランスポート分、18〜30 件超がマッチ直後に集中）で正規ユーザーが切断されうる→100/秒へ。他は問題なし（Origin の各種バイパス・状態のリーク・32KB 上限・ログ方針・既存挙動との相互作用）。低(推奨)：(a) localhost:5173 が本番 vars にも載る（実害ほぼ無し）、(b) 偽装した非ブラウザが 1IP から 200 枠を埋められる（アイドルタイムアウト・IP 単位制限なし）、(c) 切断後すぐ再接続できる（バックオフなし）。(a)〜(c) は受け入れる既知の制限として記録（TECH.md には人間の未コミット変更があるため触らない） |
| 2026-12-19 | I3-02 | Sonnet | 1 | 差し戻し(1回目) | 上記の中指摘。RATE_LIMIT_MESSAGES を 100 に |
| 2026-12-19 | I3-02 | Sonnet | 1(2回目) | completed | RATE_LIMIT_MESSAGES=100、コメントとテストを定数参照に。lobby.ts は未変更。 |
| 2026-12-19 | I3-01, I3-02 | 指示役 | 1 + Opus レビュー | completed | Opus の指摘（中）を反映後、統合ブランチへマージ。統合後 lint/typecheck/test(788)/build 0（人間の未コミット変更 5 ファイルが作業ツリーにある状態での実行）。注意：本番反映には、wrangler.jsonc の ALLOWED_ORIGINS（localhost:5173）が本番にも載る点と、独自ドメインを使うなら ALLOWED_ORIGINS に追加が必要な点を人間が把握しておくこと。実機確認が必要：本番/preview の workers.dev で WebSocket が繋がること（同一オリジンなので許可されるはず）、dev（Vite 5173 → wrangler 8787）で繋がること |

## Issue コメント案（続き）

**#3**：(1) `/ws` の Origin を検証（自分のオリジンか `ALLOWED_ORIGINS` の完全一致のみ。ヘッダー無し・"null"・ワイルドカードは拒否、403）。(2) 同時接続 200 を超えたら 503。(3) 不正メッセージ 5 回、または 1 秒 100 件超で close(1008)。判定は純関数（`origin.ts`・`limits.ts`）で境界値テスト済み。マージ前に Opus がレビューし、指摘（レート上限 30/秒だと ICE 候補で正規ユーザーを切断しうる）は 100/秒に直した。
受け入れた制限：(a) ローカル用の `ALLOWED_ORIGINS=http://localhost:5173` が本番 vars にも載る（実害ほぼ無し）、(b) 偽装した非ブラウザが 1 IP から 200 枠を埋められる（アイドルタイムアウト・IP 単位制限なし）、(c) 切断後すぐ再接続できる（バックオフなし）。
| 2026-12-19 | (公開) | 指示役（人間の指示） | - | 完了 | 人間の明示的な依頼で `orch/issues-1219` を origin に push し、PR #9（→main、Closes #2〜#7）を作成、#2〜#7 に結果コメントを投稿。main へのマージ・Issue のクローズは人間が PR 画面で行う（PR の Closes で自動）。リモート main とローカル main（live-caption 未 push 18 コミット入り）は触っていない |

## Issue #14 ゲスト入場演出（統合ブランチ orch/guest-entrance）

| 日時 | タスク | 担当 | 段階 | 結果 | メモ |
|---|---|---|---|---|---|
| 2026-12-20 | I14-00 | 指示役 | - | 完了 | 契約文書に追記。テーブル実測値（中心 x=-1.25）で訂正 |
| 2026-12-20 | I14-B1 | Sonnet | 1 | 完了 | lint・typecheck・test（842）・build 通過。統合ブランチにマージ済み |
| 2026-12-20 | I14-C | Sonnet | 1 | 差し戻し 1 回目 | worker は typecheck 通過と報告したが、ルートでは guestEntrance.ts が noUncheckedIndexedAccess で落ちた。マージ済みだが型エラーが残る（修正待ち） |
| 2026-12-20 | I14-A1 | Sonnet | - | 承認待ち | Blender MCP の権限確認で停止。人間が worker のチャットで承認する必要あり |
| 2026-12-20 | I14-D1 | Sonnet | - | 実行中 | 型エラーのない 4e9310e から起動 |
| 2026-12-20 | I14-C（修正） | Sonnet | 1 | 完了 | 原因は typecheck の出力を tail で切って終了コードを見落としたこと。統合ブランチで lint・typecheck・test（855）・build すべて 0 |
| 2026-12-20 | I14-D1 | Sonnet | 1 | 完了 | 統合ブランチで lint・typecheck・test（871）・build すべて 0。マージ済み |
| 2026-12-20 | I14-D2 | Sonnet | 1 | 完了 | 統合ブランチで lint・typecheck・test・build すべて 0。guest カット座標は cameras.ts が非公開のため定数に写しテストで照合（E1 以降で export 化を検討） |
| 2026-12-20 | I14-A1 | Sonnet | 1 | 完了 | 手ボーン無し・レストは座り姿勢・HandAcc は Forearm_R の子・体型は Armature スケール。ボーン名は Thigh_L 形式。統合ブランチで全チェック 0。guest-parts.glb 本体は未更新（A2）。B1 とずれた点を B2 で直す |
| 2026-12-20 | I14-B2 | Sonnet | 1 | 完了 | ボーン名を _L/_R に修正、Armature スケール＋Neck 逆スケールを実装。統合ブランチで全チェック 0 |
| 2026-12-20 | I14-A2 | Sonnet | 1 | 完了 | glb 再生成（Walk 2.0s・SitDown 3.0s・Seated 4.0s、0.54MB）。法線なしだが元もフラットシェーディングで見た目は同じ想定（E2 で確認）。verify_rig.mjs・全チェック 0 |
| 2026-12-20 | I14-E1 | Sonnet | 1 | 完了（needs-human-review） | 統合ブランチで lint・typecheck・test（927）・build すべて 0。録画は studio.render() 直後に同じ canvas を drawRecording する経路で、入場・カメラワークがそのまま映る（コード確認）。CameraDirector 停止は ShowRunner.levels() で OP 中の dispatch を止める形（ShowEvent に isSuspended を通す口が無いため）。軽微なずれ：OP 後は内部 cut が wide のまま画面は guest（18s で setCameraCut('guest') してからパス解除）。両者無音のままだと guest の寄りが続く |
| 2026-12-20 | I14-E2 | 人間 | 3 | 確認待ち | 下記の手順で確認 |

### I14-E2 人間の確認手順（見た目・録画・両端末）
1. `npm ci && npm run dev`（Worker は別ターミナルで `npm run dev:worker`）。司会とゲストの 2 タブ（または 2 端末）で番組を開始する
2. OP の 0s（ゲストが画面外、wide でセットとタイトル）→ 3s 以降（画面左から歩いて入場しカメラがパン）→ 15s（ソファの前で向きを変えて座る）→ 18s 以降（ゲスト寄りに着いて、その後は音量による自動切り替え）を見る
3. 歩く足が滑らない・テーブルにめり込まない・座る位置がソファの座面と合っているか。体型・身長・服を変えても崩れないか（`Armature` スケール）
4. 司会側とゲスト側で、同じ瞬間に同じ見た目か（両方の画面を並べて確認）
5. 録画（番組終了後の保存）に入場とカメラの動きが入っているか
6. glb なし（`guest-parts.glb` を一時的にリネーム）でも入場が破綻しない（上下に揺れながら移動）か
7. 法線なしの glb（A2）で、ゲストの見た目が従来と変わっていないか（フラットシェーディングのはず）
8. （対応済み）OP 後に両者が無音でも guest 寄りのままになる件は、着席完了（18s）で director の内部カットも guest にそろえて直した（以降は保持時間 3 秒のあと、無音なら wide に戻る）
| 2026-12-20 | I14-A3 | Sonnet | 1 | 完了（needs-human-review） | 人間の実機所見「全員ポケットに手を入れて歩いて見える」を受けて Walk の腕を修正。上腕は体側で前後 ±26°・外へ 6°、肘 18°（前に振るとき +4°）。腿の骨に手と袖がウェイトを取られて膝に残る問題も rig_guest_parts.py で修正。SitDown 始端=Walk 位相 0、Seated は不変。統合ブランチで全チェック 0、glb 0.54MB。Blender で Walk 4 位相と SitDown 序盤・中盤を目視してめり込みなし。残り：①手メッシュが前腕の先から少し浮いて見える（元モデルの形）②HandAcc_* は膝の上が基準のため、歩行中は 5 種とも右腿付近に重なる（sensu・bouquet・bear が大きい）。方針は人間が決める |
| 2026-12-20 | I14-A4 | Sonnet | 1 | 完了（needs-human-review） | 人間の所見「ウェイトがきもい」を受けて rig_guest_parts.py のウェイトを「主骨＋関節の面をまたぐ幅の勾配」に作り直し。影響骨は最大 3 本・左右混在 0・体と服は同位置なら同ウェイト。直った：立つとズボンの腰が塊になる／手先が腿に引かれて尖る／labcoat・tuxedo のラペルとポケットが腕に引かれて裂ける／肩〜袖の隙間。服 7 種を Walk 0・0.5、SitDown 45%・70%、Seated で前・側・背・斜めから目視（ヘッドレス描画）。直さなかった（軽微）：happi の帯の端が歩行中に腿の前で細い棒のように揺れる／coat・tuxedo の背中側の裾が立つと水平に張り出す／歩行中に腰の中央線で腿の左右が分かれて三角のしわ。統合ブランチで全チェック 0 |
| 2026-12-20 | I14-M | Sonnet | 1 | 完了 | origin/main（PR #18〜#22）を取り込み、入場演出を新仕組みに統合。録画カメラにも OP パスを適用、縦画面は縦用パス＋PiP(ゲスト)抑止、Walk 再生速度 WALK_CLIP_RATE≈1/1.3（アバター 1.3 倍で足が滑らない。時刻は不変）、カウントダウン中はゲスト非表示。TRACK_TARGET_Y 0.95→0.8。残り：台本が上限（名前 20・肩書 20・紹介 60 字）だと約 34s で OP 33s を超える（main 側の仕様）／3s の入場で袖が画面内左寄りに見え、出現が見える（D1 以来の仕様） |
| 2026-12-20 | main 再取り込み | 指示役 | 1 | 完了 | PR #24・#25 の分を取り込み。衝突は main.ts の 1 箇所（createSeatGuestAvatar と allowPortrait の両方を残した）。統合ブランチで lint・typecheck・test（1021）・build すべて 0。origin/main は祖先で、main へはファストフォワード可能 |
