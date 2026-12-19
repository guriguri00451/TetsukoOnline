# ローポリ・デフォルメ徹子 V3

`reference_3view.jpg`（三面図）を Blender MCP で組み立てたもの。ピンクジャケット＋黒ボウタイ＋臙脂のプリーツスカート、赤い肘掛け椅子。

- `build_tetsuko_v3.py` — 生成スクリプト。寸法は冒頭の定数と各 `build_*` 関数に直書き。Blender 上で exec すると V3 のコレクションだけ作り直す
- `tetsuko_v3.blend` — コレクション `Tetsuko_v3`（本体）/ `Chair_v3`（椅子）/ `Stage_v3`（ライト）
- `tetsuko_v3.glb` — 本体＋椅子。ボーン（`Neck`/`Head`）と `FaceAnchor` はまだ無いので、`web/public/models/avatar.glb` にはそのまま使えない（[ノード名の約束](../../../docs/wiki/tech/avatar-node-contract.md)）

正面 -Y、単位 m、床 Z=0、頭頂（お団子）約 1.96m。ローポリ感は分割数を抑えたフラットシェーディングで出していて、三面図の布の柄テクスチャは未対応。
