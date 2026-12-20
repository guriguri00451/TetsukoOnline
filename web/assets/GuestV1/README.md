# ゲスト着せ替えパーツ V1

徹子 V3 と同じ作風（bmesh のローポリ・フラットシェーディング）で、ゲストの素体と全パーツを 1 つの `guest-parts.glb` にまとめたもの。ノード名・マテリアル名の約束は `PLAN.md`「設計の要点」、ID は `shared/src/guestLook.ts` と一致。

- `build_guest_parts.py` — 生成スクリプト。実行するとコレクション `GuestV1` だけ作り直す。座標は V3 と同じ（正面 -Y・単位 m・座面の上面 Z=0.44）。`FaceAcc_*` だけ FaceAnchor のローカル座標（canonical face の cm）。`HandAcc_*` は膝の上で組んだ手の位置（約 (0, -0.43, 0.60)）に作り、1.3 倍に拡大して焼き込んである
- `guest_parts.blend` — `GuestV1` コレクションだけを入れた .blend
- `export_guest_parts.py` — 階層（`Guest > Torso/Neck > Head > FaceAnchor`。`HandAcc_*` は `Torso` の子）を組んで `web/public/models/guest-parts.glb` へ書き出す。縮尺 0.55・原点＝座面・FaceAnchor の位置は徹子と同じ
- `rig_guest_parts.py` — Armature（14 ボーン）を足し、`Body`・`Bottom`・`Top_*` にウェイトを塗る（方針は契約文書「ウェイトの方針」）。実行後に .blend を保存する（コマンドはファイル先頭）。座り姿勢がレストポーズ
- `animate_guest_parts.py` — `Walk`・`SitDown`・`Seated` の Action を .blend に作る（コマンドはファイル先頭。`rig_guest_parts.py` の後に実行して保存）。立ち姿勢は回転と Hips の位置で作り、座る動きは足を固定する IK を焼く
- `verify_rig.mjs` — 一時出力した glb を three.js で読み、ボーン・クリップ・既存ノード・親子関係・足の接地を確かめる（`cd web && node assets/GuestV1/verify_rig.mjs /tmp/guest-rig.glb`。出力先は `GUEST_GLB_OUT=/tmp/guest-rig.glb` で指定）
- `render_preview.py` — `preview_all.jpg`（全パーツ。服は衣装ごとに「らしい色」を TopMain に当てて見せる）・`preview_front.jpg`・`preview_three_quarter.jpg`（徹子と並べた比較）を書き出す。顔は映像が入るので、目と鼻だけの仮の顔をプレビュー専用に置いている

- ノード一覧（ID は `shared/src/guestLook.ts` と一致）
  - `Hair_<short|afro|regent|chonmage|mohawk|moriage|bald>`・`HeadAcc_<silkhat|crown|hardhat|catears|partyhat>`
  - `FaceAcc_<round_glasses|hana_megane|star_sunglasses>`（鼻メガネの鼻・ひげは顔の映像より手前）・`EarAcc_<hoop|stud>`
  - `HandAcc_<bouquet|sensu|mic|temiyage|bear>`（`Torso` の子）
  - `Top_<tshirt|labcoat|happi|montsuki|jersey|tuxedo|spacesuit>`（本体が `TopMain`、襟の帯・紋・ライン・蝶ネクタイ・金具などは固定色）・`Body`・`Bottom`

```sh
# .blend を作り直す
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python web/assets/GuestV1/build_guest_parts.py \
  --python-expr "import bpy; c=bpy.data.collections['GuestV1']; [bpy.data.objects.remove(o, do_unlink=True) for o in list(bpy.data.objects) if o.name not in c.objects]; bpy.ops.wm.save_as_mainfile(filepath='web/assets/GuestV1/guest_parts.blend')"
# glb を書き出す（リポジトリのルートで）
/Applications/Blender.app/Contents/MacOS/Blender -b web/assets/GuestV1/guest_parts.blend --python web/assets/GuestV1/export_guest_parts.py
```

- 髪は全て「顔の窓」（徹子と同じ寸法）を開けてある。帽子類は `short` の頂上に合わせた 1 種類で、各 `Hair_<id>` のカスタムプロパティ `hatLift`（m・Head ローカルで上方向）だけ上げて髪に乗せる。書き出しで glTF の extras（three.js では `userData.hatLift`）になる。`render_preview.py` も同じ規則で帽子を乗せる
- `Bottom`（ズボン・靴）は約束の外の追加ノード（固定色、`Torso` の子）。三角形は glb 全体で約 2.0 万（19,898）、`guest-parts.glb` は約 0.53MB（法線を出さないので頂点が共有され、リグ・クリップ込みでも小さい）
