# 徹子 デフォルメ粗モデル

- `tetsuko_deformed.blend` — Blender 4.2で作成。部品ごとにオブジェクトが分かれていて、そのまま編集できる
- `tetsuko_deformed.glb` — Unity / Godot等へ持ち込む用（徹子＋椅子、床・カメラ・ライトは除く）
- `build_tetsuko.py` — 生成スクリプト。数値を変えて `blender -b --python build_tetsuko.py` で作り直せる
- `preview_front.png` / `preview_three_quarter.png` / `preview_side.png` — 確認用レンダリング

## 構成

- コレクション `Tetsuko` — 本体。髪（hair_main / bangs / hair_side / topknot）、顔、囲み目（eyeliner / eyelid_line）、赤い唇、青ジャケット、ロングスカート、腕・手、ネックレス・イヤリング・指輪
- コレクション `Chair_ref` — 座りポーズ確認用のアームチェア。要らなければ非表示・削除
- コレクション `Stage` — 床・ライト・カメラ

正面は -Y 方向。座った状態で頭頂まで約1.9m（デフォルメで頭を大きくしている）。
サブディビジョンサーフェスはモディファイアのまま未適用なので、形を直しやすい。

## 既知の粗さ

- プリミティブの組み立てなので、髪と顔の境目、布のしわ、手の指は作っていない
- 目と口は貼り付けパーツ。表情を変えるなら eyeliner / lips / teeth を動かす
- 衣装は青ジャケット型（参考写真01）。ピンク花柄ドレス型への差し替えは未着手
