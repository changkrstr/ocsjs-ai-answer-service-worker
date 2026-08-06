/**
 * build_pages.mjs - 将 public/ 下的静态页面与 api_docs.md 打包进 src/pages.js
 * 使 Worker 单文件自包含, 无需 Static Assets 配置。
 *
 * 用法: node scripts/build_pages.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))); // worker/
const PUBLIC = join(ROOT, "public");
const SRC = join(ROOT, "src");
const REPO = dirname(ROOT); // 仓库根

function escapeForTemplateLiteral(s) {
  // 反引号与 ${ 需转义, 否则会破坏模板字符串
  return s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}

/** 生成 docs 页面: 复用 Flask 版无 markdown 库时的 <pre> 纯文本方案 */
function buildDocsHtml() {
  const md = readFileSync(join(REPO, "api_docs.md"), "utf-8");
  const esc = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AI题库服务 - API文档</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 40px; line-height: 1.6; }
        h1 { color: #333; }
        .container { max-width: 800px; margin: 0 auto; }
        pre { background: #f4f4f4; padding: 10px; border-radius: 4px; overflow-x: auto; white-space: pre-wrap; }
    </style>
</head>
<body>
    <div class="container">
        <h1>AI题库服务 - API文档</h1>
        <pre>${esc}</pre>
    </div>
</body>
</html>
`;
}

const files = {
  index: join(PUBLIC, "index.html"),
  dashboard: join(PUBLIC, "dashboard.html"),
  css: join(PUBLIC, "style.css"),
};

const parts = ["/** 自动生成, 勿手改. 运行 node scripts/build_pages.mjs 重新生成 */"];
parts.push("export const PAGES = {");
for (const [name, file] of Object.entries(files)) {
  const content = readFileSync(file, "utf-8");
  parts.push(`  ${name}: \`${escapeForTemplateLiteral(content)}\`,`);
}
parts.push(`  docs: \`${escapeForTemplateLiteral(buildDocsHtml())}\`,`);
parts.push("};");

mkdirSync(SRC, { recursive: true });
writeFileSync(join(SRC, "pages.js"), parts.join("\n") + "\n");
console.log("[build_pages] 已生成 src/pages.js");
