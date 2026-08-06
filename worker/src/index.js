/**
 * index.js - Cloudflare Worker 入口
 * EduBrain AI 智能题库服务 (自 Flask 版重构)
 *
 * 路由:
 *   GET/POST /api/search        - OCS 搜索接口 (核心)
 *   GET       /api/health       - 健康检查
 *   POST      /api/cache/clear  - 清空缓存 (KV)
 *   GET       /api/stats        - 统计信息
 *   GET       /api/records      - 最近问答记录 (每 isolate 内存)
 *   GET       /                 - 首页
 *   GET       /dashboard        - 统计面板
 *   GET       /docs             - API 文档
 *   GET       /static/style.css - 样式
 */
import {
  buildPrompt,
  SYSTEM_PROMPT,
  extractAnswer,
  formatAnswerForOcs,
  cacheKey,
  verifyAccessToken,
  configOf,
  json,
  handlePreflight,
} from "./lib.js";
import { PAGES } from "./pages.js";

// 进程启动时间 (每 isolate 近似 uptime)
const START_TIME = Date.now();

// 问答记录 (内存, 每 isolate 最多 100 条; 与原服务语义一致, 重启即失)
const qaRecords = [];
const MAX_RECORDS = 100;

/** 调用 OpenAI 兼容接口 */
async function callOpenAI(env, prompt, log) {
  const cfg = configOf(env);
  const url = `${cfg.openaiApiBase}/chat/completions`;
  const body = {
    model: cfg.openaiModel,
    temperature: cfg.temperature,
    max_tokens: cfg.maxTokens,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
  };

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`OpenAI API 返回 ${resp.status}: ${detail.slice(0, 200)}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("OpenAI API 响应格式异常: 缺少 choices[0].message.content");
  }
  return content.trim();
}

/** 从请求中提取参数 (GET / POST JSON / POST 表单, 与原服务一致) */
async function parseSearchParams(request, url) {
  if (request.method === "GET") {
    return {
      title: url.searchParams.get("title") ?? "",
      type: url.searchParams.get("type") ?? "",
      options: url.searchParams.get("options") ?? "",
    };
  }

  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    const data = await request.json().catch(() => ({}));
    return {
      title: data.title ?? "",
      type: data.type ?? "",
      options: data.options ?? "",
    };
  }

  // 表单数据
  const form = await request.formData().catch(() => new FormData());
  return {
    title: form.get("title") ?? "",
    type: form.get("type") ?? "",
    options: form.get("options") ?? "",
  };
}

/** 处理 /api/search */
async function handleSearch(request, env, url) {
  if (!verifyAccessToken(env, request, url)) {
    return json({ code: 0, msg: "无效的访问令牌" }, 403);
  }

  try {
    const { title: question, type: questionType, options } = await parseSearchParams(request, url);

    if (!question) {
      return json({ code: 0, msg: "未提供问题内容" });
    }

    const cfg = configOf(env);
    // KV 键统一加 "q:" 前缀, 与 /api/cache/clear、/api/stats 的枚举逻辑保持一致
    const key = "q:" + (await cacheKey(question, questionType, options));

    // 缓存命中
    if (cfg.enableCache && env.CACHE_KV) {
      const cached = await env.CACHE_KV.get(key);
      if (cached !== null) {
        return json(formatAnswerForOcs(question, cached));
      }
    }

    // 调用 AI
    const prompt = buildPrompt(question, options, questionType);
    const aiAnswer = await callOpenAI(env, prompt, url);

    // 处理答案格式
    const answer = extractAnswer(aiAnswer, questionType);

    // 写入缓存
    if (cfg.enableCache && env.CACHE_KV) {
      await env.CACHE_KV.put(key, answer, { expirationTtl: cfg.cacheExpiration });
    }

    // 记录问答
    const now = new Date();
    qaRecords.push({
      time: now.toLocaleString("zh-CN", { hour12: false }),
      timestamp: now.toISOString(),
      question,
      type: questionType,
      options,
      answer,
    });
    if (qaRecords.length > MAX_RECORDS) qaRecords.shift();

    return json(formatAnswerForOcs(question, answer));
  } catch (e) {
    return json({ code: 0, msg: `发生错误: ${e.message}` });
  }
}

/** 处理 /api/health */
function handleHealth(env) {
  const cfg = configOf(env);
  return json({
    status: "ok",
    message: "AI题库服务运行正常",
    version: "1.1.0",
    cache_enabled: cfg.enableCache,
    model: cfg.openaiModel,
  });
}

/** 处理 /api/cache/clear */
async function handleClearCache(env) {
  const cfg = configOf(env);
  if (!cfg.enableCache) {
    return json({ success: false, message: "缓存未启用" });
  }
  // KV 不支持批量删除, 枚举后逐个删除 (限前 1000 个键, 循环游标)
  let cursor;
  do {
    const list = await env.CACHE_KV.list({ prefix: "q:", cursor });
    for (const item of list.keys) {
      await env.CACHE_KV.delete(item.name);
    }
    cursor = list.cursor;
  } while (cursor);
  return json({ success: true, message: "缓存已清除" });
}

/** 处理 /api/stats */
async function handleStats(env) {
  const cfg = configOf(env);
  let cacheSize = 0;
  if (cfg.enableCache && env.CACHE_KV) {
    try {
      let cursor;
      do {
        const list = await env.CACHE_KV.list({ prefix: "q:", cursor, limit: 1000 });
        cacheSize += list.keys.length;
        cursor = list.cursor;
      } while (cursor);
    } catch {
      cacheSize = -1; // 统计失败不影响主流程
    }
  }
  return json({
    version: "1.1.0",
    uptime: (Date.now() - START_TIME) / 1000,
    model: cfg.openaiModel,
    cache_enabled: cfg.enableCache,
    cache_size: cacheSize,
    qa_records_count: qaRecords.length,
  });
}

/** 处理 /api/records */
function handleRecords() {
  return json({ records: [...qaRecords].reverse() });
}

/** 静态页面 */
function handlePage(name) {
  const page = PAGES[name];
  if (!page) return json({ code: 0, msg: "页面不存在" }, 404);
  return new Response(page, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

/** Worker 主入口 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS 预检
    const preflight = handlePreflight(request);
    if (preflight) return preflight;

    const path = url.pathname;

    // API 路由
    if (path === "/api/search" && (request.method === "GET" || request.method === "POST")) {
      return handleSearch(request, env, url);
    }
    if (path === "/api/health" && request.method === "GET") {
      return handleHealth(env);
    }
    if (path === "/api/cache/clear" && request.method === "POST") {
      if (!verifyAccessToken(env, request, url)) {
        return json({ success: false, message: "无效的访问令牌" }, 403);
      }
      return handleClearCache(env);
    }
    if (path === "/api/stats" && request.method === "GET") {
      if (!verifyAccessToken(env, request, url)) {
        return json({ success: false, message: "无效的访问令牌" }, 403);
      }
      return handleStats(env);
    }
    if (path === "/api/records" && request.method === "GET") {
      return handleRecords();
    }

    // 静态页面 (ENABLE_WEB=false 时禁用, 仅保留 API)
    const cfg = configOf(env);
    if (cfg.enableWeb) {
      if (path === "/" || path === "/index.html") return handlePage("index");
      if (path === "/dashboard") return handlePage("dashboard");
      if (path === "/docs") return handlePage("docs");
      if (path === "/static/style.css") {
        return new Response(PAGES.css, {
          headers: { "Content-Type": "text/css; charset=utf-8" },
        });
      }
    } else if (path === "/" || path === "/dashboard" || path === "/docs" || path === "/static/style.css") {
      return json({ code: 0, msg: "页面未启用" }, 404);
    }

    return json({ code: 0, msg: "接口不存在" }, 404);
  },
};
