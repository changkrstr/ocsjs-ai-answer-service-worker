/**
 * worker.test.js - Cloudflare Worker 版功能测试
 * 使用 node:test + stub fetch (不产生真实 API 费用)
 *
 * 运行: cd worker && npm test  (或 node --test test/)
 */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";
import {
  buildPrompt,
  extractAnswer,
  formatAnswerForOcs,
  verifyAccessToken,
  cacheKey,
} from "../src/lib.js";

/* ---------- 测试基础设施 ---------- */

/** 内存版 KV (模拟 Cloudflare KV 接口) */
function makeKV() {
  const store = new Map();
  return {
    async get(key) {
      const item = store.get(key);
      if (!item) return null;
      if (item.expires && Date.now() > item.expires) {
        store.delete(key);
        return null;
      }
      return item.value;
    },
    async put(key, value, opts = {}) {
      store.set(key, {
        value,
        expires: opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : null,
      });
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = "", cursor } = {}) {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix));
      return { keys: keys.map((k) => ({ name: k })), cursor: null };
    },
    _store: store,
  };
}

/** 默认测试环境 */
function makeEnv(overrides = {}) {
  return {
    OPENAI_API_KEY: "test-key",
    OPENAI_API_BASE: "https://mock.openai.test/v1",
    OPENAI_MODEL: "mock-model",
    ENABLE_CACHE: "true",
    CACHE_EXPIRATION: "86400",
    MAX_TOKENS: "500",
    TEMPERATURE: "0.7",
    ACCESS_TOKEN: "",
    CACHE_KV: makeKV(),
    ...overrides,
  };
}

/** 记录 fetch 调用并返回 OpenAI 风格响应 */
function stubOpenAI({ answer = "北京", fail = false } = {}) {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (fail) {
      return new Response(JSON.stringify({ error: "mock down" }), { status: 500 });
    }
    const body = JSON.parse(init.body);
    return new Response(
      JSON.stringify({
        choices: [{ message: { role: "assistant", content: answer } }],
        model: body.model,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };
  return { calls, restore: () => (globalThis.fetch = originalFetch) };
}

/** 调用 worker fetch */
async function callWorker(env, url, init = {}) {
  const request = new Request(url, init);
  return worker.fetch(request, env);
}

/* ---------- lib.js 单元测试 ---------- */

test("buildPrompt 包含题型提示与选项", () => {
  const p = buildPrompt("中国的首都是？", "A. 上海\nB. 北京", "single");
  assert.ok(p.includes("问题: 中国的首都是？"));
  assert.ok(p.includes("这是一道单选题。"));
  assert.ok(p.includes("选项:"));
  assert.ok(p.includes("A. 上海\nB. 北京"));
});

test("buildPrompt 多选/判断/填空提示", () => {
  assert.ok(buildPrompt("q", "", "multiple").includes("多选题"));
  assert.ok(buildPrompt("q", "", "judgement").includes("判断题"));
  assert.ok(buildPrompt("q", "", "completion").includes("填空题"));
  assert.ok(buildPrompt("q", "", "unknown").includes("问题: q"));
});

test("extractAnswer 多选题字母转 # 分隔", () => {
  assert.equal(extractAnswer("答案是 A、B 和 C", "multiple"), "A#B#C");
  assert.equal(extractAnswer("中国#世界#地球", "multiple"), "中国#世界#地球");
  assert.equal(extractAnswer("北京", "single"), "北京");
  assert.equal(extractAnswer("正确", "judgement"), "正确");
});

test("formatAnswerForOcs 输出 OCS 兼容格式", () => {
  assert.deepEqual(formatAnswerForOcs("q", "a"), { code: 1, question: "q", answer: "a" });
});

test("verifyAccessToken 头部与参数均支持", () => {
  const env = { ACCESS_TOKEN: "s3cret" };
  assert.equal(
    verifyAccessToken(
      env,
      new Request("http://x", { headers: { "X-Access-Token": "s3cret" } }),
      new URL("http://x/api/search")
    ),
    true
  );
  assert.equal(
    verifyAccessToken(env, new Request("http://x?token=s3cret"), new URL("http://x?token=s3cret")),
    true
  );
  assert.equal(verifyAccessToken(env, new Request("http://x"), new URL("http://x")), false);
  assert.equal(verifyAccessToken({ ACCESS_TOKEN: "" }, new Request("http://x"), new URL("http://x")), true);
});

test("cacheKey 确定性且区分参数", async () => {
  const k1 = await cacheKey("问题", "single", "opt");
  const k2 = await cacheKey("问题", "single", "opt");
  const k3 = await cacheKey("问题", "multiple", "opt");
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.match(k1, /^[0-9a-f]{64}$/);
});

/* ---------- Worker API 功能测试 ---------- */

let env;
let mockOpenAI;

before(() => {
  env = makeEnv();
});

after(() => {
  if (mockOpenAI) mockOpenAI.restore();
});

beforeEach(() => {
  if (mockOpenAI) mockOpenAI.restore();
  mockOpenAI = stubOpenAI();
});

test("GET /api/health 返回状态", async () => {
  const resp = await callWorker(env, "http://test.local/api/health");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.status, "ok");
  assert.equal(data.model, "mock-model");
  assert.equal(data.cache_enabled, true);
});

test("GET /api/search 单选返回 OCS 格式", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ answer: "北京" });
  const url = "http://test.local/api/search?title=" + encodeURIComponent("中国的首都是哪个城市？") +
    "&type=single&options=" + encodeURIComponent("A. 上海\nB. 北京");
  const resp = await callWorker(env, url);
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.code, 1);
  assert.equal(data.question, "中国的首都是哪个城市？");
  assert.equal(data.answer, "北京");
  // OpenAI 请求体校验
  const call = mockOpenAI.calls[0];
  const body = JSON.parse(call.init.body);
  assert.equal(body.model, "mock-model");
  assert.ok(body.messages[1].content.includes("中国的首都是哪个城市？"));
});

test("POST /api/search JSON 请求", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ answer: "B" });
  const resp = await callWorker(env, "http://test.local/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "测试题", type: "single", options: "A. 甲\nB. 乙" }),
  });
  const data = await resp.json();
  assert.equal(data.code, 1);
  assert.equal(data.answer, "B");
});

test("POST /api/search 表单请求", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ answer: "表单答案" });
  const form = new FormData();
  form.set("title", "表单题");
  form.set("type", "single");
  const resp = await callWorker(env, "http://test.local/api/search", {
    method: "POST",
    body: form,
  });
  const data = await resp.json();
  assert.equal(data.code, 1);
  assert.equal(data.answer, "表单答案");
});

test("多选题答案转换为 # 分隔", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ answer: "答案是 A、B 和 C" });
  const resp = await callWorker(
    env,
    "http://test.local/api/search?title=" + encodeURIComponent("多选") +
      "&type=multiple&options=" + encodeURIComponent("A. x\nB. y\nC. z")
  );
  const data = await resp.json();
  assert.equal(data.answer, "A#B#C");
});

test("缓存: 重复提问只调用一次 OpenAI", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ answer: "北京" });
  const url = "http://test.local/api/search?title=" + encodeURIComponent("缓存题") + "&type=single";
  await callWorker(env, url);
  await callWorker(env, url);
  assert.equal(mockOpenAI.calls.length, 1);

  // 清除缓存后可再次调用
  const clearResp = await callWorker(env, "http://test.local/api/cache/clear", { method: "POST" });
  assert.equal((await clearResp.json()).success, true);
  await callWorker(env, url);
  assert.equal(mockOpenAI.calls.length, 2);
});

test("缓存禁用时每次都调用 OpenAI", async () => {
  const envNoCache = makeEnv({ ENABLE_CACHE: "false" });
  const url = "http://test.local/api/search?title=" + encodeURIComponent("不缓存") ;
  await callWorker(envNoCache, url);
  await callWorker(envNoCache, url);
  assert.equal(mockOpenAI.calls.length, 2);
});

test("访问令牌: 无令牌 403, 带令牌通过", async () => {
  const envToken = makeEnv({ ACCESS_TOKEN: "s3cret" });
  const noToken = await callWorker(envToken, "http://test.local/api/search?title=x");
  assert.equal(noToken.status, 403);
  assert.equal((await noToken.json()).code, 0);

  const withHeader = await callWorker(
    envToken,
    "http://test.local/api/search?title=x",
    { headers: { "X-Access-Token": "s3cret" } }
  );
  assert.equal((await withHeader.json()).code, 1);

  const withParam = await callWorker(envToken, "http://test.local/api/search?title=x&token=s3cret");
  assert.equal((await withParam.json()).code, 1);
});

test("无题目返回 code 0", async () => {
  const resp = await callWorker(env, "http://test.local/api/search?title=");
  const data = await resp.json();
  assert.equal(data.code, 0);
  assert.ok(data.msg.includes("未提供问题"));
});

test("OpenAI 异常返回 code 0 且不崩溃", async () => {
  mockOpenAI.restore();
  mockOpenAI = stubOpenAI({ fail: true });
  const resp = await callWorker(env, "http://test.local/api/search?title=" + encodeURIComponent("出错题"));
  const data = await resp.json();
  assert.equal(data.code, 0);
  assert.ok(data.msg.includes("发生错误"));
});

test("CORS: 预检与响应头", async () => {
  const preflight = await callWorker(env, "http://test.local/api/search", { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");

  const resp = await callWorker(env, "http://test.local/api/health");
  assert.equal(resp.headers.get("Access-Control-Allow-Origin"), "*");
});

test("/api/stats 与 /api/records", async () => {
  await callWorker(env, "http://test.local/api/search?title=" + encodeURIComponent("统计题"));
  const stats = await (await callWorker(env, "http://test.local/api/stats")).json();
  // 记录跨测试累积 (模块级内存), 断言最后一条是本测试的问题
  assert.equal(typeof stats.uptime, "number");
  assert.equal(stats.cache_enabled, true);
  assert.ok(stats.qa_records_count >= 1);

  const records = await (await callWorker(env, "http://test.local/api/records")).json();
  assert.ok(records.records.length >= 1);
  assert.equal(records.records[0].question, "统计题");
});

test("静态页面: / /dashboard /docs /static/style.css", async () => {
  const index = await callWorker(env, "http://test.local/");
  assert.equal(index.status, 200);
  assert.match(await index.text(), /EduBrain AI/);

  const dashboard = await callWorker(env, "http://test.local/dashboard");
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /最近问答记录/);

  const docs = await callWorker(env, "http://test.local/docs");
  assert.equal(docs.status, 200);
  assert.match(await docs.text(), /API文档/);

  const css = await callWorker(env, "http://test.local/static/style.css");
  assert.equal(css.status, 200);
  assert.match(css.headers.get("Content-Type"), /text\/css/);
});

test("ENABLE_WEB=false: 页面禁用但 API 正常", async () => {
  const envNoWeb = makeEnv({ ENABLE_WEB: "false" });
  for (const path of ["/", "/dashboard", "/docs", "/static/style.css"]) {
    const resp = await callWorker(envNoWeb, "http://test.local" + path);
    assert.equal(resp.status, 404, path + " 应返回 404");
    assert.equal((await resp.json()).code, 0);
  }
  // API 不受影响
  const health = await callWorker(envNoWeb, "http://test.local/api/health");
  assert.equal(health.status, 200);
  const search = await callWorker(envNoWeb, "http://test.local/api/search?title=" + encodeURIComponent("禁用页面时仍可答题"));
  assert.equal((await search.json()).code, 1);
});

test("未知路由返回 404", async () => {
  const resp = await callWorker(env, "http://test.local/nope");
  assert.equal(resp.status, 404);
});
