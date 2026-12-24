# 素材ライセンス台帳

公開前に、使っている素材の出典とライセンスを 1 か所で確認するための台帳。素材を足す・差し替えたら、同じ PR でここを更新する（ルールは `CLAUDE.md`）。

最終確認：2026-12-22（#57 初版）

## 凡例

- **状態**：✅ 問題なし ／ ⚠️ 要確認（ライセンスや利用条件が未確認）／ ❌ 差し替え対象（出典不明・権利的に使えない）
- **動画投稿**：録画を YouTube 等に投稿できるか。このアプリは録画の書き出しが主機能なので、素材が録画に入る場合はここが重要
- 「不明」は、リポジトリ内に出典の記録がないという意味。作者本人に聞くか、差し替える

## 音声

| 名前 | 出典・作者 | ライセンス | 商用／動画投稿 | クレジット | 使っている場所 | 状態 |
| --- | --- | --- | --- | --- | --- | --- |
| `audio/theme.wav`（OP BGM 本番） | ACE Music V1 Flash（ローカル生成）で作ったインスト。元ファイル `tetikonoheya.wav`（32.16 秒・48kHz）に末尾 1.5 秒のフェードアウトを足し、16bit に変換。生成時のプロンプト・シードの記録なし | ACE Music の利用条件に従う。**生成物の商用利用・動画投稿の条件は未確認** | 要確認 | 要確認 | `media.json` の `opening`。OP・締めのフェードイン | ⚠️ 規約を確認し、結果をここに書く |
| `audio/op.wav` | `scripts/generate-placeholder-audio.mjs` が生成した音階（自作） | 自作（権利問題なし） | 可 | 不要 | 現在 `media.json` からは参照されない（`theme.wav` が優先） | ✅ 不要なら削除 |
| `audio/ending.wav`（ED ジングル） | 同上。自作の仮音源 | 自作 | 可 | 不要 | `media.json` の `ending` | ✅（本番曲にする場合は再確認） |
| `audio/countdown.wav`（カウントダウンの声） | Google Gemini TTS で生成（#29）。声のモデル名・プロンプトの記録なし | Gemini API の利用規約に従う。**生成物の商用利用・再配布の条件は未確認** | 要確認 | 要確認 | `media.json` の `countdown` | ⚠️ 規約を確認し、結果をここに書く |

## 3D モデル・テクスチャ・画像

| 名前 | 出典・作者 | ライセンス | 商用／動画投稿 | クレジット | 使っている場所 | 状態 |
| --- | --- | --- | --- | --- | --- | --- |
| `models/avatar.glb`（司会＝徹子） | 自作（Blender）。元は `assets/TetsukoV1/tetsuko_deformed.glb` を `scripts/build-avatar-glb.mjs` で変換。V2 は設計図、V3 は `reference_3view.jpg` の三面図から作成 | 自作。ただし**実在の人物（黒柳徹子さん）をモチーフにしている**ため、肖像・パブリシティ面は別途判断が必要 | 要判断 | 不要（自作分） | 司会アバター | ⚠️ #46 の名称変更とあわせて見直す |
| `assets/TetsukoV3/reference_3view.jpg` | 三面図。出典不明 | 不明 | 不明 | 不明 | モデリングの参考（アプリには入らない） | ⚠️ 出典を確認。配布しないなら公開リポジトリから外す |
| `assets/TetsukoV2/Preview.jpeg` ほか `assets/*/preview_*` | 自作モデルのレンダリング | 自作 | 可 | 不要 | ドキュメント用 | ✅ |
| `models/guest-parts.glb`（ゲスト素体・着せ替え） | 自作（`assets/GuestV1/build_guest_parts.py`） | 自作 | 可 | 不要 | ゲストのアバター | ✅（#45 で差し替え予定。差し替え後は新素材の行に置き換える） |
| `models/room.glb` の骨組み（壁・窓・家具） | 自作（`assets/RoomV1/build_set.py`）。実在のスタジオを写真から推定した形 | 自作。ただし**実在番組のセットに似せている** | 要判断 | 不要（自作分） | スタジオ | ⚠️ #46 とあわせて「似せ方」を判断 |
| `room.glb` のテクスチャ 5 種（`herringbone_parquet`・`polar_fleece`・`beige_wall_001`・`floral_jacquard`・`dark_wood`） | [Poly Haven](https://polyhaven.com/) | CC0（パブリックドメイン） | 可 | 不要（出しても良い） | 床・カーペット・壁・布・木部（元画像 `RoomV1/textures/*_diff.jpg`・`*_nor.jpg`、染色後 `floor/carpet/wall/upholstery/wood_*`） | ✅ |
| `room.glb` の飾り（`RoomV1/decor/*.fbx`、`Texture.png`）：花 5・植木鉢 4・フロアランプ 1 | 「Office_2」という名のパック。入手元・作者は記録なし | **未確認**（`RoomV1/README.md` に「公開前に確認する」とある） | 不明 | 不明 | 花の台座・テーブル上の飾り | ❌ 出典を特定できなければ差し替え（新規 Issue を推奨） |
| `images/logo.png`（番組ロゴ） | 不明（M6 の UI 仕上げのコミットに混ざっていて、作者の記録なし） | 不明 | 不明 | 不明 | 番組オーバーレイ・録画 | ⚠️ 作者を確認。名称は #46 で変わる |
| 手のスプライトシート | **リポジトリ内に見当たらない**。#29 に「手をスプライトシート」とあるが、`web/` 配下に画像がない（手は `guest-parts.glb` の `HandAcc_*` で表現） | — | — | — | — | ⚠️ 使っていないなら #29 側の記述を直す。別ブランチにあるなら追記 |
| `assets/face/canonical_face_model.obj` | Google LLC（MediaPipe）。<https://github.com/google-ai-edge/mediapipe> | Apache-2.0 | 可 | LICENSE 表記が必要（NOTICE の同梱） | 顔メッシュの UV 変換元（`src/face/canonical-face.json` は生成物） | ✅ |

## フォント

| 名前 | 出典 | ライセンス | 商用／動画投稿 | クレジット | 使っている場所 | 状態 |
| --- | --- | --- | --- | --- | --- | --- |
| M PLUS Rounded 1c（`@fontsource/m-plus-rounded-1c` 5.3.1） | Fontsource / M+ FONTS PROJECT | OFL-1.1 | 可 | 不要（ライセンス文の同梱は必要） | 字幕（`captionStyle.ts`）・本文。バンドルされる | ✅ |
| Shippori Mincho B1 | Google Fonts（`index.html` から実行時に読み込み） | OFL-1.1 | 可 | 不要 | 見出し・録画のタイトル（`compositor.ts`） | ✅ |

## 外部から実行時に読むもの

| 名前 | 出典 | ライセンス・条件 | 使っている場所 | 状態 |
| --- | --- | --- | --- | --- |
| MediaPipe Face Landmarker モデル（`face_landmarker.task`） | Google（`storage.googleapis.com/mediapipe-models/...`） | Apache-2.0（モデルカードの条件に従う） | 顔トラッキング（`mediapipeConfig.ts`） | ✅ モデルカードの記載を一度確認する |
| MediaPipe の wasm（`@mediapipe/tasks-vision@1.2.3`） | jsDelivr 経由の npm | Apache-2.0 | 同上 | ✅ |
| Cloudflare Realtime TURN | Cloudflare（`worker/src/turn.ts`） | Cloudflare の利用規約・料金に従う | 通話の中継 | ✅ |

## npm の依存

`package-lock.json` のライセンス集計（開発用を含む）：MIT が大半で、Apache-2.0・ISC・BSD・OFL・CC0 のほか、MPL-2.0（約 12 件）と LGPL-3.0 系（約 13 件）が含まれる。実行時に配布物へ入る直接の依存は次のとおり。

| パッケージ | バージョン | ライセンス |
| --- | --- | --- |
| three | 0.187.0 | MIT |
| zod | 4.6.7 | MIT |
| qrcode | 1.5.4 | MIT |
| @mediapipe/tasks-vision | 1.2.3 | Apache-2.0 |
| @fontsource/m-plus-rounded-1c | 5.3.1 | OFL-1.1 |

- MPL-2.0・LGPL-3.0 系がどの依存から来ているかは未調査（開発用ツール由来と推測）。**ビルド成果物に入っていないか**を公開前に一度確認する（`npm ls --omit=dev --all` と `dist/` の確認）
- 公開時は、MIT・Apache-2.0 のライセンス文をまとめた「ライセンス表記」ページを出すのが無難（クレジットの出し方は下記）

## 差し替えが必要な素材

| 素材 | Issue |
| --- | --- |
| ゲストの 3D モデル | #45 |
| 番組名「徹子の部屋」（ロゴ・モデルの似せ方を含む） | #46 |
| 飾りの FBX（Office_2）・ロゴの作者確認・カウントダウンの声の規約確認・三面図の出典 | **未起票**（下の「未起票の項目」） |

### 未起票の項目

- 飾りの FBX（Office_2）：出典を特定してライセンスを確認する。特定できなければ CC0 の素材（Poly Haven・Poly Pizza など）か自作に差し替える
- ロゴ：作者と権利を確認する。#46 の名称変更でどのみち作り直しになる可能性が高い
- カウントダウンの声：Gemini API の利用規約で生成物を商用利用・動画投稿できるか確認する
- `reference_3view.jpg`：出典が不明なら、公開リポジトリから外す

## クレジット表記

- 法的に表記が必須なのは、Apache-2.0（MediaPipe）のライセンス文・NOTICE と、OFL のフォントのライセンス文の同梱。CC0 のテクスチャは不要だが、出典として載せておく
- 出し方の案：情報ページ（#58 の利用規約・プライバシー表記と同じ場所）に「ライセンス表記」の節を置き、この台帳の「クレジット」列が「要」のものを並べる。エンディングには出さない（録画の尺を使いたくない）
- 差し替え後の BGM が「クレジット表記が条件」の素材なら、エンディングにも 1 行入れる（録画にも残るため）。BGM を決めた時点で再検討する
- 方針は #58 とあわせて決める。実装はこの台帳の範囲外

## 更新ルール

素材を追加・差し替えたら、同じ PR でこの台帳の該当行を更新する（#44・#45・#46 を含む）。行には「出典 URL・作者・ライセンス・商用／動画投稿・クレジット・使っている場所」を必ず埋め、確認できなかった項目は「不明」と書いて状態を ⚠️ か ❌ にする。
