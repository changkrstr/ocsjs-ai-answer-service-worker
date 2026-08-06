# EduBrain AI - 智能题库系统 (OCS 兼容 AI 答题服务)

基于 OpenAI 兼容 API 的智能题库服务，专为 [OCS (Online Course Script)](https://github.com/ocsjs/ocsjs) 设计，实现与 OCS AnswererWrapper 兼容的题库接口，自动回答单选、多选、判断、填空等题型。

提供 **两种部署形态**，API 完全兼容：

| 形态 | 技术栈 | 适用场景 |
|---|---|---|
| **Cloudflare Worker**（推荐） | JavaScript + Workers KV | 免费额度 10 万请求/天，免服务器，全球加速，可从 Git 一键部署 |
| **自托管服务** | Python + Flask + uv | 已有服务器 / 需要进程内统计与自定义部署 |

## ⚠️ 重要提示

> [!IMPORTANT]
> - 本项目仅供个人学习使用，不保证稳定性，且不提供任何技术支持。
> - 使用者必须在遵循 AI 服务商的使用条款以及**法律法规**的情况下使用，不得用于非法用途。
> - 根据[《生成式人工智能服务管理暂行办法》](http://www.cac.gov.cn/2023-07/13/c_1690898327029107.htm)的要求，请勿对中国地区公众提供一切未经备案的生成式人工智能服务。
> - 服务不对 AI 生成内容的准确性做出保证。

## 功能特点

- 💡 **AI 驱动**：支持任意 OpenAI 兼容接口（OpenAI / DeepSeek / 中转代理等，通过 `OPENAI_API_BASE` 配置）
- 🔄 **OCS 兼容**：完全兼容 OCS AnswererWrapper 题库接口（`/api/search`）
- 🚀 **高性能**：Worker 版使用 Cloudflare KV 持久缓存；Flask 版使用内存缓存
- 🔒 **安全可靠**：可选访问令牌验证（`ACCESS_TOKEN`）
- 🔕 **仅 API 模式**：设置 `ENABLE_WEB=false` 可禁用前端页面，只保留接口（Worker 版在 `wrangler.toml` 的 `[vars]` 或 Dashboard 设置，自托管版在 `.env` 设置）
- 💬 **多种题型**：单选、多选（`#` 分隔）、判断、填空
- 📊 **统计面板**：实时监控服务状态与问答记录（`/dashboard`）

## 快速开始

### 方式一：Cloudflare Worker 部署（推荐）

#### 从 Git 直接部署（Cloudflare Dashboard 网页操作）

1. Fork / Clone 本仓库到你的 GitHub
2. 打开 [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Deploy from Git** → 连接本仓库
3. 构建配置：
   - **Root directory（根目录）**: `worker`
   - **Build command**: 留空（纯 JS 无构建步骤）
4. 创建 KV 命名空间（缓存用）：
   - Dashboard → **Workers & Pages** → **KV** → **Create namespace**，命名如 `CACHE_KV`
   - 复制 namespace ID
   - 编辑 `worker/wrangler.toml`，把 `[[kv_namespaces]]` 下的 `id` 和 `preview_id` 替换为你的 namespace ID，提交推送
5. 设置密钥：Worker 页面 → **Settings** → **Variables and Secrets** → 添加：
   - `OPENAI_API_KEY`（必填，你的 AI 服务商密钥）
   - `ACCESS_TOKEN`（可选，设置后所有请求需携带令牌）
6. 重新部署，访问 `https://<your-worker>.<your-subdomain>.workers.dev/api/health` 验证

#### 使用 Wrangler CLI 部署

```bash
cd worker
npm install
npx wrangler login

# 创建 KV 命名空间并填入 wrangler.toml
npx wrangler kv namespace create CACHE_KV

# 设置机密（不写入代码库）
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put ACCESS_TOKEN   # 可选

# 部署
npm run deploy
```

### 方式二：本地自托管（uv + Flask）

要求：Python 3.9+、[uv](https://docs.astral.sh/uv/)

```bash
# 1. 安装依赖（uv 创建虚拟环境）
uv venv .venv --python 3.12
uv pip install -r requirements-dev.txt

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env，至少填写:
#   OPENAI_API_KEY=your_api_key_here
#   OPENAI_API_BASE=https://api.deepseek.com   # 可选，默认 OpenAI 官方
#   OPENAI_MODEL=deepseek-v4-flash             # 可选

# 3. 启动服务
uv run python app.py
# 服务运行在 http://localhost:5000
```

Docker 部署见 `Dockerfile` / `docker-compose.yml`（`docker compose up -d`）。

## OCS 配置

使用全域名版本ocs脚本：[下载地址](https://github.com/ocsjs/ocsjs/releases/latest)

在 OCS 自定义题库中添加（把 url 替换为你的部署地址）：

```json
[
  {
    "name": "AI智能题库",
    "url": "https://<your-worker>.workers.dev/api/search",
    "method": "get",
    "contentType": "json",
    "data": {
      "title": "${title}",
      "type": "${type}",
      "options": "${options}"
    },
    "handler": "return (res)=> res.code === 1 ? [res.question, res.answer] : [res.msg, undefined]"
  }
]
```

> 长题目建议改用 POST（JSON 或表单），避免 URL 长度限制。OCS 的 `@connect` 需添加题库域名。

## API 文档

### 搜索接口 `/api/search`（GET / POST）

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| title | string | 是 | 题目内容 |
| type | string | 否 | `single`-单选 `multiple`-多选 `judgement`-判断 `completion`-填空 |
| options | string | 否 | 选项内容（每行一个，如 `A. 北京\nB. 上海`） |

**成功响应**：`{"code": 1, "question": "问题内容", "answer": "AI生成的答案"}`
**失败响应**：`{"code": 0, "msg": "错误信息"}`

### 其他接口

| 接口 | 方法 | 说明 |
|---|---|---|
| `/api/health` | GET | 健康检查 |
| `/api/stats` | GET | 统计信息（需令牌） |
| `/api/records` | GET | 最近问答记录（Worker 版） |
| `/api/cache/clear` | POST | 清空缓存（需令牌） |
| `/` `/dashboard` `/docs` | GET | 首页 / 统计面板 / 接口文档（`ENABLE_WEB=false` 时返回 404，仅保留 API） |

完整文档见 [api_docs.md](api_docs.md)。

## 测试

无需真实 API 密钥即可运行（自动 Mock OpenAI）：

```bash
# Python 版：单元 + 功能测试（31 项）
uv run python tests/run_all.py

# Python 版：真实服务端到端冒烟（6 项，走 Mock OpenAI）
uv run python scripts/smoke_test.py

# Worker 版：功能测试（20 项，stub fetch）
cd worker && npm test
```

测试设计：`tests/mock_openai.py` 提供本地 Mock OpenAI 服务器，`tests/test_api.py` 覆盖各题型、缓存命中、鉴权、错误路径。

## 目录结构

```
├── app.py / config.py / utils.py / logger.py   # Flask 版实现
├── templates/ static/                           # Flask 版页面
├── tests/                                       # Python 测试（Mock OpenAI）
├── scripts/smoke_test.py                        # 端到端冒烟测试
└── worker/                                      # Cloudflare Worker 版
    ├── src/index.js                             # Worker 入口（路由 + 接口）
    ├── src/lib.js                               # 业务逻辑（自 utils.py 移植）
    ├── src/pages.js                             # 静态页面（自动生成）
    ├── public/                                  # 页面源文件
    ├── scripts/build_pages.mjs                  # 页面打包脚本
    ├── test/worker.test.js                      # Worker 功能测试
    ├── wrangler.toml                            # 生产配置
    └── wrangler.dev.toml                        # 本地开发配置（Mock OpenAI）
```

## 安全说明

- `.env`、`OPENAI_API_KEY` 等机密**永不入库**；Worker 密钥通过 `wrangler secret put` 或 Dashboard 设置
- Worker 版 KV namespace 属于各部署者账号，需自行创建（`wrangler.toml` 中的 `id` 为占位符）
- 建议设置 `ACCESS_TOKEN` 保护 `/api/search` 与统计接口

## 常见问题

1. **AI 答案准确性**：AI 生成答案可能存在偏差，建议人工核对，仅作参考。
2. **多选格式**：自动将 AI 响应的选项字母转换为 `#` 分隔（如 `A#B#C`）。
3. **费用**：Worker 免费档 10 万请求/天；AI API 按服务商计费。
4. **国内访问 workers.dev**：部分网络环境可能无法直连，可搭配自定义域名（Worker 页面 → Triggers → Custom Domains）。

## 致谢

原作者：[LynnGuo666](https://github.com/LynnGuo666) ｜ Cloudflare Worker 重构：本仓库
