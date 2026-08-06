/**
 * lib.js - 业务逻辑移植 (自 utils.py)
 * 纯函数, 无 Worker 运行时依赖, 便于单元测试
 */

/** 根据题目构建 OpenAI 提示词 (移植自 parse_question_and_options) */
export function buildPrompt(question, options, questionType) {
  let prompt = `问题: ${question}\n`;

  const typePrompts = {
    single: "这是一道单选题。",
    multiple: "这是一道多选题，答案请用#符号分隔。",
    judgement: "这是一道判断题，需要回答：正确/对/true/√ 或者 错误/错/false/×。",
    completion: "这是一道填空题。",
  };

  if (typePrompts[questionType]) {
    prompt += `${typePrompts[questionType]}\n`;
  }

  if (options) {
    prompt += `选项:\n${options}\n`;
  }

  prompt += "请直接给出答案，不要解释。";
  return prompt;
}

/** 系统提示词 (与原服务一致) */
export const SYSTEM_PROMPT =
  "你是一个专业的考试答题助手。请直接回答答案，不要解释。选择题只回答选项的内容(如：地球)；多选题用#号分隔答案,只回答选项的内容(如中国#世界#地球)；判断题只回答: 正确/对/true/√ 或 错误/错/false/×；填空题直接给出答案。";

/**
 * 从 AI 响应中提取答案 (移植自 extract_answer)
 * 多选题: 若响应行包含 A/B/C/D 且不含 #, 提取字母并用 # 连接
 */
export function extractAnswer(aiResponse, questionType) {
  if (questionType === "multiple") {
    const lines = String(aiResponse).split("\n");
    for (const line of lines) {
      const upper = line.toUpperCase();
      const hasLetter = ["A", "B", "C", "D"].some((opt) => upper.includes(opt));
      if (hasLetter && !line.includes("#")) {
        const options = ["A", "B", "C", "D", "E", "F"].filter((opt) =>
          upper.includes(opt)
        );
        return options.join("#");
      }
    }
  }
  return String(aiResponse);
}

/** 格式化 OCS 响应 (移植自 format_answer_for_ocs) */
export function formatAnswerForOcs(question, answer) {
  return { code: 1, question, answer };
}

/**
 * 生成缓存键 (原服务用 md5, Worker 无 MD5 算法, 改用 SHA-256)
 * 键内容保持一致: question|type|options
 */
export async function cacheKey(question, questionType, options) {
  const content = `${question}|${questionType}|${options}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(content)
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** 校验访问令牌 (与原服务一致: 头或 URL 参数) */
export function verifyAccessToken(env, request, url) {
  if (!env.ACCESS_TOKEN) return true;
  const header = request.headers.get("X-Access-Token");
  const param = url.searchParams.get("token");
  return (header ?? param) === env.ACCESS_TOKEN;
}

/** 读取配置 (兼容 Python Config 的默认值) */
export function configOf(env) {
  return {
    openaiApiBase: (env.OPENAI_API_BASE || "https://api.openai.com/v1").replace(/\/+$/, ""),
    openaiModel: env.OPENAI_MODEL || "gpt-3.5-turbo",
    maxTokens: parseInt(env.MAX_TOKENS || "500", 10),
    temperature: parseFloat(env.TEMPERATURE || "0.7"),
    enableCache: (env.ENABLE_CACHE ?? "true").toString().toLowerCase() !== "false",
    // 前端页面开关: false 时仅保留 API (/, /dashboard, /docs, /static 返回 404)
    enableWeb: (env.ENABLE_WEB ?? "true").toString().toLowerCase() !== "false",
    // KV expirationTtl 最小值为 60 秒
    cacheExpiration: Math.max(parseInt(env.CACHE_EXPIRATION || "86400", 10), 60),
  };
}

/** 统一 JSON 响应 + CORS 头 */
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Access-Token",
    },
  });
}

/** 处理 CORS 预检请求 */
export function handlePreflight(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-Access-Token",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  return null;
}
