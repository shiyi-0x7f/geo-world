# 🌍 Geo World（几何世界）

> 让 AI 帮你「看见」几何与物理难题 —— 上传题目图片，AI 自动生成可交互的 GeoGebra 动态图形。

[English](#english) | [中文](#中文)

---

## English

### What is Geo World?

**Geo World** is an AI-powered geometry & physics drawing assistant. Upload an image of a math or physics problem, and the AI will analyze it and generate an interactive [GeoGebra](https://www.geogebra.org/) construction — no coding or drawing skills required.

### Features

- 📸 **Image-to-Construction** — Paste or drag-and-drop a problem screenshot; the AI interprets it automatically.
- 🖱️ **Interactive Diagrams** — Drag points, explore transformations, and observe how the figure changes in real time.
- 📐 **Multi-Subject Support** — Geometry (平面几何), Solid Geometry (立体几何), and Physics (物理).
- 💾 **Problem History** — All analyzed problems are saved in a sidebar for quick review.
- 📤 **Export** — Download `.ggb` files for further editing in GeoGebra.
- 🌐 **i18n** — Supports English and Chinese interfaces.

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js, TypeScript, CSS |
| Backend | Python, FastAPI |
| AI | Google Gemini API (direct or via Cloudflare AI Gateway) |
| Task Queue | Redis |
| Math Engine | GeoGebra Classic (embedded) |

### Quick Start

#### Prerequisites

- Node.js ≥ 18
- Python ≥ 3.9
- Redis
- A Google AI API Key ([get one here](https://aistudio.google.com/apikey))

#### Backend

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
# Edit .env and fill in your API keys
python run.py
```

#### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

#### Docker (Backend + Redis)

```bash
cd backend
cp .env.example .env
# Edit .env and fill in your API keys
docker compose up -d
```

### Configuration

All configuration is done via environment variables. See [`backend/.env.example`](backend/.env.example) for available options:

| Variable | Description | Default |
|----------|-------------|---------|
| `API_MODE` | `direct` (Google AI) or `cloudflare` (via CF Gateway) | `direct` |
| `GOOGLE_AI_API_KEY` | Your Google AI Studio API key | — |
| `GOOGLE_AI_MODEL` | Gemini model name | `gemini-2.0-flash` |
| `CF_ACCOUNT_ID` | Cloudflare Account ID (cloudflare mode) | — |
| `CF_GATEWAY_ID` | Cloudflare AI Gateway ID | — |
| `CF_API_KEY` | Cloudflare API key | — |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379/0` |

### License

This project is dual-licensed:

- **Open Source**: [AGPL-3.0](LICENSE) — Free for non-commercial use. Any modifications must also be open-sourced under AGPL-3.0.
- **Commercial License**: For commercial use without AGPL obligations, please contact the author for a paid commercial license.

📧 Commercial inquiries: please open an [Issue](https://github.com/shiyi-0x7f/geo-world/issues) or contact via QQ Group **686750489**.

---

## 中文

### 这是什么？

**几何世界** 是你的 AI 几何画板助手。你只需要把几何题或物理题的图片上传给它，它就能看懂题目，并自动画出一个**可交互、可拖拽**的精确 GeoGebra 图形。

### 核心亮点

- 📸 **拍照出题** — 截图粘贴（Ctrl+V）或拖拽上传，AI 自动分析。
- 🖱️ **交互探索** — 拖动图上的点，观察图形在不同条件下的变化。
- 📐 **多学科** — 支持平面几何、立体几何、物理力学/光学等。
- 💾 **历史记录** — 做过的题目自动保存，随时回顾。
- 📤 **一键导出** — 导出 `.ggb` 文件，在 GeoGebra 中深入编辑。
- 🌐 **中英双语** — 界面支持中英文切换。

### 快速开始

#### 环境要求

- Node.js ≥ 18
- Python ≥ 3.9
- Redis
- Google AI API Key（[在这里获取](https://aistudio.google.com/apikey)）

#### 启动后端

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
# 编辑 .env 文件，填入你的 API Key
python run.py
```

#### 启动前端

```bash
cd frontend
npm install
npm run dev
```

浏览器打开 [http://localhost:3000](http://localhost:3000) 即可使用。

### 开源协议

本项目采用 **双重许可** 模式：

- **开源协议**: [AGPL-3.0](LICENSE) — 非商业用途免费使用。任何修改必须同样以 AGPL-3.0 开源。
- **商业许可**: 如需商业用途且不希望受 AGPL 条款约束，请联系作者获取付费商业授权。

📧 商业合作咨询：请提 [Issue](https://github.com/shiyi-0x7f/geo-world/issues) 或加入 QQ 交流群 **686750489**。

### 交流与反馈

如果你在使用中遇到问题，或者有好的建议，欢迎提 Issue 或加入 QQ 交流群：**686750489**。

---

*让几何不再抽象，让数学触手可及。*
