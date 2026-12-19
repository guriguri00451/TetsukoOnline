# 徹子の部屋 セット 粗配置モデル（Blender）

現在の通常回・4代目セットのブロックアウト。寸法は写真からの推定で、公式寸法ではない。

## ファイル

- `tetsuko_no_heya_set_blockout.blend` — Blender 4.2で作成。そのまま編集できる
- `tetsuko_no_heya_set_blockout.glb` — Unity / Godot等へ持ち込む用（カメラ・ライト除く）
- `build_set.py` — 生成スクリプト。数値を変えて `blender -b --python build_set.py` で作り直せる（Blender 5.1 で動作確認）
  - 席の間隔は `GUEST_SIDE_SHIFT_X` / `HOST_SIDE_SHIFT_X`（約 2.6m）。変えたら `web/src/studio/seats.ts` も合わせる
  - 大きな花の飾りは既定で出さない。`DECOR_FLOWERS=1` で元の球の花を戻せる
  - 壁・床・カーペット・ソファ/アームチェアの布は Poly Haven（CC0）のテクスチャ＋法線マップ。元画像は `textures/<id>_diff.jpg` / `_nor.jpg`（1k）、`prep_textures.py`（Blender で実行）でセットの色に染めて縮小した `floor/carpet/wall/upholstery_*.jpg` を作る。`TEXTURES=0` で単色に戻せる
  - 使った素材: `herringbone_parquet`（床）、`polar_fleece`（カーペット）、`beige_wall_001`（壁）、`floral_jacquard`（布）、`dark_wood`（木部。濃い色と明るい色の2色に染めて法線を共有。木目は各パーツの一番長い軸に沿わせる）
  - 飾りは `decor/` の Office_2 製 FBX（`Texture.png` のパレット1枚を共有）に置き換えた暫定案。`DECOR_MODELS=0` で外せる。素材の元は `~/Documents/3dmodels/Office_2`（ライセンスは未確認。公開前に確認する）
  - プレビューを絞る場合: `PREVIEW_ONLY=front,broadcast blender -b --python build_set.py`
- `preview_front.png` / `preview_broadcast.png` / `preview_three_quarter.png` / `preview_top.png`
- `preview_all.jpg` — 4方向の比較表

## 座標

- 単位はメートル。カメラ側が -Y、背面の壁が +Y
- ゲスト用ソファが左（-X）、徹子用アームチェアが右（+X）
- 徹子モデル（`../tetsuko/model/`）は正面 -Y・座りポーズ。アームチェア位置（x=2.05, y=0.55）に置いて
  Y軸まわりに回すと合わせられる。ただし徹子モデルはデフォルメで頭頂約1.9mあるため、セット実寸とは比率が違う

## コレクション

- `Architecture` — 壁、緑枠の大きな窓×3、アーチ窓×2、階段と手すり、窓外の書き割り（空・丘・木）、床とカーペット
- `Furniture` — ゲスト用ソファ（ハートのパッチワーク付き）、徹子用アームチェア、ガラス＋アクリル脚テーブル、丸サイドテーブル、花の台座、コンソール、レースのスツール
- `Flowers` — 中央の大花、テーブル上の花、窓柱のガーランド、窓下の花壇。全部球の集まりなので、色と配置だけの仮置き
- `Props` — 青い服の絵画、階段下の棚（本・皿・認定証・パンダ）、メモ用紙
- `Stage_cameras_lights` — カメラとライト。GLBには含まれない

## 既知の粗さ

- 花は球の集まり。花びらや葉の形は作っていない
- 階段下の棚まわりは階段と干渉して黒い線が出る箇所がある
- 窓外は書き割り風の平面構成。実景の奥行きは付けていない
- SP版（赤い絨毯・夜景・手すりの花輪）は未対応。通常回・昼の形
