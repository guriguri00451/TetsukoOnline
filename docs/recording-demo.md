# 動作確認の動画（`npm run record:demo`）

Issue を実装したあと、人が PR を出す前に見る動画を録る（流れは CLAUDE.md の「Issue を実装するときの流れ」）。

## 使い方

```bash
npx playwright install chromium   # 初回だけ
npm run record:demo -- --face ~/Movies/顔の動画.mp4 --seconds 20
```

| オプション     | 既定   | 内容                                                                                                  |
| -------------- | ------ | ----------------------------------------------------------------------------------------------------- |
| `--face`       | なし   | カメラの代わりに流す、顔が映った動画。初回は必須。`~/.cache/tetsuko-online/` に変換して保存し、次回からはどの worktree でも省略できる（置き場所は `TETSUKO_RECORD_CACHE` で変えられる） |
| `--seconds`    | `20`   | 番組が始まってから録る秒数。番組の最後まで録るなら `200`                                              |
| `--name`       | `demo` | 出力ファイル名の頭。内容が分かる名前にする（例: `issue-42-topic-card`）                               |
| `--show-speed` | `1`    | 司会の番組の時計の倍速（`?showSpeed=`）。最後まで早く流したいとき                                     |
| `--headed`     | なし   | ブラウザの窓を出して動かす（動きを目で追いたいとき）                                                  |

出力は `videos/`（Git の管理外）に出る。

- `<name>_<時刻>.mp4`：観戦画面の録画
- `<name>_<時刻>_sheet.png`：動画を 16 等分した静止画の一覧。録画できただけで終わりにせず、これで中身を確かめる。特定の時刻を見たいときは `ffmpeg -ss <秒> -i <動画> -frames:v 1 frame.png`
- `<name>_<時刻>_host.png` / `_guest.png`：最後の時点の司会・ゲストの画面（デバッグ表示つき）

ターミナルには、各出来事の録画開始からの秒数、描画 fps、ページで出たエラーが出る。

## しくみ

- 空いているポートで、このチェックアウト専用の Worker（wrangler dev）と Vite を立てる。他の worktree の dev サーバ（5173 / 8787）が動いていても、そっちのコードを撮ってしまわない。Vite の `/ws` の中継先は `TETSUKO_WORKER_ORIGIN` で差し替えている（`web/vite.config.ts`）
- Playwright で、観戦者 → 司会（`?role=host`）→ ゲスト（`?role=guest`、プロフィールは固定の文言）の順に同じ `?session=` で入り、2 人とも収録に OK して、番組を流す
- 録るのは観戦画面（`?session=<id>&watch`）だけ。司会の合成画面がそのまま映るので、1 本で 2 人が見える
- カメラ・マイクは Chromium の偽デバイス（`--use-file-for-fake-video-capture` の y4m、`--use-file-for-fake-audio-capture` の wav）。動画を最後まで流したら頭に戻って繰り返す
- ブラウザは新しい headless（`channel: 'chromium'`）。既定の headless shell は GPU を使えず、3 ページ分の描画が 2fps 程度まで落ちる

## 制約

- 動画に音は入らない（Playwright の録画は映像だけ）。BGM・声を確かめたいときは実機で
- 司会とゲストに同じ顔の動画が映る（偽カメラはブラウザに 1 つ）
- 字幕（Chrome の音声認識）が偽マイクの音で動くかは未確認
- 観戦画面は司会からの中継なので、中継の遅れや画質の低下も映る。番組の不具合か中継のせいかで迷ったら、`_host.png` と見比べる
- 台本どおりの自動操作であって、実機のスマホ 2 台での確認の代わりにはならない
