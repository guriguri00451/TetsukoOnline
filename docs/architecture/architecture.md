# 技術構成図

設計の中身は [TECH.md](../TECH.md)。ここは図だけ置く。

## 1. システム全体

```mermaid
graph LR
    subgraph ClientA["🖥️ ブラウザ A（司会）"]
        A_APP["Vite + TypeScript<br/>Three.js / MediaPipe"]
    end

    subgraph ClientB["🖥️ ブラウザ B（ゲスト）"]
        B_APP["Vite + TypeScript<br/>Three.js / MediaPipe"]
    end

    subgraph CF["☁️ Cloudflare"]
        WORKER["Worker<br/>tetsuko-online"]
        ASSETS["Static Assets<br/>web/dist"]
        LOBBY["Durable Object<br/>Lobby（待機キュー・中継）"]
        TURNAPI["TURN<br/>認証情報 API"]
        TURN["TURN サーバ"]
    end

    subgraph Ext["🌐 外部"]
        YT["YouTube<br/>（ユーザーが手動で上げる）"]
        GHA["GitHub Actions"]
    end

    A_APP -->|"HTTPS"| ASSETS
    A_APP <-->|"WebSocket<br/>マッチング・SDP/ICE"| WORKER
    B_APP <-->|"WebSocket"| WORKER
    WORKER --> ASSETS
    WORKER <--> LOBBY
    LOBBY -->|"マッチ時に発行"| TURNAPI

    A_APP <==>|"WebRTC P2P<br/>顔テクスチャ映像 + 音声 + DataChannel"| B_APP
    A_APP -.->|"直接つながらない時だけ"| TURN
    TURN -.-> B_APP

    A_APP -.->|"WebM をダウンロード"| YT
    GHA -->|"wrangler deploy"| WORKER

    classDef frontend fill:#3178c6,stroke:#1e5a9e,color:#fff
    classDef backend fill:#f38020,stroke:#c4661a,color:#fff
    classDef external fill:#6b7280,stroke:#4b5563,color:#fff

    class A_APP,B_APP frontend
    class WORKER,ASSETS,LOBBY,TURNAPI,TURN backend
    class YT,GHA external
```

## 2. クライアント内部のデータの流れ

送信（自分の顔）と受信（相手の顔）、録画の 3 本。

```mermaid
graph TD
    subgraph Send["📤 送信"]
        CAM(("カメラ"))
        FL["FaceLandmarker<br/>478 点 + 変換行列"]
        UV["UV 展開 canvas<br/>512×512 WebGL"]
        POSE["姿勢<br/>クォータニオン"]
        CAM --> FL
        CAM --> UV
        FL -->|"ランドマーク"| UV
        FL -->|"変換行列"| POSE
    end

    subgraph Net["🔌 RTCPeerConnection"]
        VTRACK["映像トラック"]
        ATRACK["音声トラック"]
        DC["DataChannel<br/>pose / show / camera / profile"]
    end

    subgraph Studio["🎬 3D スタジオ（Three.js）"]
        MYFACE["自分の顔メッシュ<br/>CanvasTexture"]
        PEERFACE["相手の顔メッシュ<br/>VideoTexture"]
        HEAD["頭ボーン<br/>slerp 補間"]
        SCENE["スタジオ canvas"]
        MYFACE --> SCENE
        PEERFACE --> SCENE
        HEAD --> SCENE
    end

    subgraph Rec["⏺️ 録画"]
        BUS["BGM バス<br/>Gain"]
        MIX["録画用ミックス<br/>マイク + 相手 + BGM"]
        COMP["合成 canvas<br/>1280×720 + テロップ"]
        MR["MediaRecorder<br/>WebM"]
        BUS --> MIX
        MIX --> MR
        COMP --> MR
    end

    MIC(("マイク"))
    BGM["BGM / ジングル<br/>ローカル再生"]

    UV -->|"captureStream(30)"| VTRACK
    UV --> MYFACE
    POSE --> DC
    MIC --> ATRACK
    DC -->|"相手の姿勢"| HEAD
    VTRACK -->|"相手の映像"| PEERFACE
    SCENE -->|"毎フレーム"| COMP
    MIC --> MIX
    ATRACK -->|"相手の音声"| MIX
    BGM --> BUS

    classDef io fill:#6b7280,stroke:#4b5563,color:#fff
    classDef face fill:#3178c6,stroke:#1e5a9e,color:#fff
    classDef net fill:#0d9488,stroke:#0f766e,color:#fff
    classDef rec fill:#dc2626,stroke:#991b1b,color:#fff

    class CAM,MIC,BGM io
    class FL,UV,POSE,MYFACE,PEERFACE,HEAD,SCENE face
    class VTRACK,ATRACK,DC net
    class BUS,MIX,COMP,MR rec
```

## 3. マッチングから番組開始まで

```mermaid
sequenceDiagram
    participant H as 司会ブラウザ
    participant L as Lobby DO
    participant T as TURN API
    participant G as ゲストブラウザ

    H->>L: join（役割希望・収録可否）
    G->>L: join（役割希望・収録可否）
    L->>L: matchPairs()
    L->>T: 短命の認証情報を発行
    T-->>L: iceServers
    L-->>H: matched（司会・offer 担当・iceServers・双方の収録可否）
    L-->>G: matched（ゲスト・iceServers・双方の収録可否）
    H->>L: offer
    L->>G: offer
    G->>L: answer
    L->>H: answer
    H->>L: ICE 候補
    L->>G: ICE 候補
    G->>L: ICE 候補
    L->>H: ICE 候補
    Note over H,G: P2P 接続確立（以降サーバは通らない）
    G->>H: DataChannel: profile
    H->>G: DataChannel: show:segment（オープニング）
```
