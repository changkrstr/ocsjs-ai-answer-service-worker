# Cloudflare Worker 版部署指南

将 Flask 版 [EduBrain AI 智能题库服务](../README.md) 重构为 Cloudflare Worker。
API 接口与 Flask 版完全兼容（OCS 可直接使用）。

## 目录结构

```
worker/
├── src/
│   ├── index.js        # Worker 入口: 路由 + 各接口处理
│   ├── lib.js          # 业务逻辑 (自 utils.py 移植)
│   └── pages.js        # 静态页面 (自动生成, 勿手改)
├── public/             # 静态页面源文件 (index/dashboard/style)
├── scripts/
│   └── build_pages.mjs # 打包 public/ + api_docs.md -> src/pages.js
├── test/
│   └── worker.test.js  # 功能测试 (node:test, stub fetch, 不产生费用)
├── wrangler.toml       # 生产配置
├── wrangler.dev.toml   # 本地开发配置 (指向 Mock OpenAI)
└── package.json
```

## 本地开发

```bash
cd worker
npm install

# 1. 启动 Mock OpenAI 服务器 (仓库根目录):
uv run python -c "import sys; sys.path.insert(0,'.'); from tests.mock_openai import MockOpenAIServer; s=MockOpenAIServer(port=18099, answer='北京'); s.start(); import time; time.sleep(3600)"

# 2. 启动 Worker (另一个终端):
npx wrangler dev --config wrangler.dev.toml --port 8787
# 访问 http://127.0.0.1:8787

# 3. 运行测试 (无需任何服务, 自动 stub fetch):
npm test
```

## 线上部署

两种方式（详见仓库根 [README](../README.md)）：

**A. 从 Cloudflare Dashboard 直接部署（网页操作）**
1. 连接本仓库到 Cloudflare Workers → Deploy from Git
2. Root directory 填 `worker`，构建命令留空
3. 创建 KV namespace（Dashboard → KV），把 ID 填入 `wrangler.toml` 的 `[[kv_namespaces]]`
4. Settings → Variables and Secrets 添加 `OPENAI_API_KEY`（及可选 `ACCESS_TOKEN`）
5. 重新部署

**B. Wrangler CLI**

```bash
cd worker
npx wrangler login   # 或 export CLOUDFLARE_API_TOKEN=<token>

# 1. 创建 KV 命名空间并填入 wrangler.toml
npx wrangler kv namespace create CACHE_KV
# 把输出中的 id 填入 wrangler.toml 的 [[kv_namespaces]]

# 2. 设置机密 (API 密钥走 secret, 不写入代码库)
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put ACCESS_TOKEN        # 可选, 设置后所有请求需带令牌

# 3. 部署
npm run deploy    # 即 npx wrangler deploy

# 4. 验证
curl https://<your-worker>.workers.dev/api/health
```

## OCS 配置

部署后, 在 OCS 自定义题库中把 url 替换为 Worker 地址:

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

> 长题目建议改用 POST (JSON 或表单), 避免 URL 长度限制。

## 与原版差异

| 项目 | Flask 版 | Worker 版 |
|---|---|---|
| 缓存 | 进程内存 | Cloudflare KV (跨区域持久) |
| 问答记录 | 内存 100 条 | 内存 100 条 (每 isolate, 重启清空) |
| uptime | 进程启动起 | 每 isolate 启动起 |
| 页面 | Jinja2 服务端渲染 | 静态 HTML + JS 调 /api/stats、/api/records |
| 部署 | 服务器 + Docker | Workers 免费额度 10 万请求/天 |
| 缓存键 | MD5 | SHA-256 (KV 键加 "q:" 前缀) |
