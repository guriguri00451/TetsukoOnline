---
type: Guide
title: このWikiの運用
description: OKF バンドルとしての書き方と、一次資料との役割分担。
tags: [meta, okf]
generated: { by: claude-code/claude-sonnet-5-5, at: 2026-12-14T00:00:00Z }
---

# 役割分担

- **一次資料**：`docs/SPEC.md`（何を作るか）、`docs/TECH.md`（どう作るか）、`PLAN.md`（タスク）。判断が食い違ったら一次資料が正。
- **この Wiki**：一次資料を概念単位に分けた入口。要点と、一次資料の該当章へのリンクだけを持つ。本文の複製は避ける。
- **仕様寄り**：主役は `spec/`（ユーザーが何を体験するか・ルール）。`tech/` は実装の参照用。仕様ページには API 名やファイル名を書かず、実装の話は tech ページへのリンク 1 行で済ませる。

# 書き方

- 1 ファイル 1 概念。`type` は必須で、英語 Title Case（`Design`、`Decision`、`Task` など）。
- 推奨フィールド：`title`、`description`（1 文）、`tags`。出典は `sources`、生成者は `generated`。
- ファイル間リンクはバンドルルートからの絶対パス（例：`[WebRTC](/tech/webrtc.md)`）。
- 人間が確認した内容には `verified: [{ by: human:<名前>, at: <日時> }]` を足す。足すまでは機械生成のままとして扱う。
- 一次資料を更新したら、対応するページと [変更履歴](/log.md) を更新する。

# フォルダ

`spec/`（`Spec` / `Risk`）・`tech/`（`Design` / `Protocol` / `Infrastructure` / `Diagram`）・`decisions/`（`Decision`）・`milestones/`（`Roadmap` / `Task`）。

# 使っている type

`Project` / `Spec` / `Decision` / `Design` / `Protocol` / `Infrastructure` / `Roadmap` / `Task` / `Risk` / `Question` / `Diagram` / `Guide`
