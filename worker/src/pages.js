/** 自动生成, 勿手改. 运行 node scripts/build_pages.mjs 重新生成 */
export const PAGES = {
  index: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>EduBrain AI - 智能题库系统</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="/static/style.css">
</head>
<body>
    <nav class="navbar navbar-expand-lg navbar-dark bg-primary">
        <div class="container">
            <a class="navbar-brand" href="/">EduBrain AI</a>
            <div class="collapse navbar-collapse">
                <ul class="navbar-nav me-auto">
                    <li class="nav-item">
                        <a class="nav-link" href="/dashboard">统计面板</a>
                    </li>
                    <li class="nav-item">
                        <a class="nav-link" href="/docs">API文档</a>
                    </li>
                </ul>
            </div>
        </div>
    </nav>

    <div class="container mt-4">
        <div class="row">
            <div class="col-lg-8 col-md-10 mx-auto">
                <div class="text-center mb-5">
                    <h1 class="display-4 mb-3">EduBrain AI</h1>
                    <p class="lead text-muted">新一代智能题库服务，兼容 OCS 题库接口</p>
                </div>

                <div class="card shadow-sm">
                    <div class="card-body">
                        <div class="form-group mb-4">
                            <label class="form-label" for="question">问题内容</label>
                            <textarea class="form-control" id="question" rows="3" placeholder="请输入问题内容"></textarea>
                        </div>

                        <div class="form-group mb-4">
                            <label class="form-label" for="question-type">问题类型</label>
                            <select class="form-select" id="question-type">
                                <option value="">未指定</option>
                                <option value="single">单选题</option>
                                <option value="multiple">多选题</option>
                                <option value="judgement">判断题</option>
                                <option value="completion">填空题</option>
                            </select>
                        </div>

                        <div class="form-group mb-4">
                            <label class="form-label" for="options">选项内容</label>
                            <textarea class="form-control" id="options" rows="4"
                                placeholder="请输入选项内容，每行一个选项。例如：&#10;A. 选项1&#10;B. 选项2&#10;C. 选项3&#10;D. 选项4"></textarea>
                        </div>

                        <div class="text-center">
                            <button id="search-btn" class="btn btn-primary btn-lg px-4">获取答案</button>
                        </div>
                    </div>
                </div>

                <div id="loading" class="text-center mt-4" style="display: none;">
                    <div class="spinner-border text-primary" role="status">
                        <span class="visually-hidden">加载中...</span>
                    </div>
                    <p class="mt-2 text-muted">AI正在思考，请稍候...</p>
                </div>

                <div id="result" class="card shadow-sm mt-4" style="display: none;">
                    <div class="card-body">
                        <h5 class="card-title mb-3">AI回答结果</h5>
                        <div id="answer-content" class="p-3 bg-light rounded"></div>
                    </div>
                </div>

                <div class="card shadow-sm mt-5">
                    <div class="card-header bg-light">
                        <h5 class="mb-0">OCS配置示例</h5>
                    </div>
                    <div class="card-body">
                        <pre class="mb-0 bg-light p-3 rounded"><code id="ocs-config">[
  {
    "name": "AI智能题库",
    "homepage": "自定义主页地址",
    "url": "http://localhost:5000/api/search",
    "method": "get",
    "contentType": "json",
    "data": {
      "title": "\${title}",
      "type": "\${type}",
      "options": "\${options}"
    },
    "handler": "return (res)=> res.code === 1 ? [res.question, res.answer] : [res.msg, undefined]"
  }
]</code></pre>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <script>
        document.getElementById('search-btn').addEventListener('click', async function() {
            const question = document.getElementById('question').value.trim();
            const questionType = document.getElementById('question-type').value;
            const options = document.getElementById('options').value.trim();

            if (!question) {
                alert('请输入问题内容');
                return;
            }

            document.getElementById('loading').style.display = 'block';
            document.getElementById('result').style.display = 'none';

            try {
                const params = new URLSearchParams({ title: question, type: questionType, options });
                const response = await fetch('/api/search?' + params.toString());
                const result = await response.json();

                document.getElementById('loading').style.display = 'none';
                document.getElementById('result').style.display = 'block';

                if (result.code === 1) {
                    document.getElementById('result').classList.remove('error');
                    document.getElementById('answer-content').innerHTML =
                        '<p><strong>问题：</strong>' + result.question + '</p>' +
                        '<p><strong>答案：</strong>' + result.answer + '</p>';
                } else {
                    document.getElementById('result').classList.add('error');
                    document.getElementById('answer-content').innerHTML =
                        '<p>' + (result.msg || '获取答案失败') + '</p>';
                }
            } catch (error) {
                document.getElementById('loading').style.display = 'none';
                document.getElementById('result').style.display = 'block';
                document.getElementById('result').classList.add('error');
                document.getElementById('answer-content').innerHTML = '<p>请求失败: ' + error.message + '</p>';
            }
        });

        // 更新OCS配置中的URL
        function updateOcsConfig() {
            const baseUrl = window.location.protocol + '//' + window.location.host;
            const configEl = document.getElementById('ocs-config');
            configEl.textContent = configEl.textContent.replace(/http:\\/\\/localhost:5000/g, baseUrl);
        }
        window.addEventListener('load', updateOcsConfig);
    </script>

    <footer class="footer mt-5 py-3 bg-light">
        <div class="container text-center">
            <p>EduBrain AI - 智能题库系统 v1.1.0</p>
            <p>Powered by LynnGuo666 | Cloudflare Workers</p>
            <p><small>© 2024-2025 All Rights Reserved</small></p>
        </div>
    </footer>
</body>
</html>
`,
  dashboard: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>EduBrain AI - 智能题库统计面板</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://cdn.jsdelivr.net/npm/datatables.net-bs5@1.13.8/css/dataTables.bootstrap5.min.css" rel="stylesheet">
    <link href="https://cdn.jsdelivr.net/npm/datatables.net-responsive-bs5@2.5.0/css/responsive.bootstrap5.min.css" rel="stylesheet">
    <link rel="stylesheet" href="/static/style.css">
</head>
<body>
    <nav class="navbar navbar-expand-lg navbar-dark bg-primary">
        <div class="container">
            <a class="navbar-brand" href="/">EduBrain AI</a>
            <div class="collapse navbar-collapse">
                <ul class="navbar-nav me-auto">
                    <li class="nav-item">
                        <a class="nav-link" href="/dashboard">统计面板</a>
                    </li>
                    <li class="nav-item">
                        <a class="nav-link" href="/docs">API文档</a>
                    </li>
                </ul>
            </div>
        </div>
    </nav>

    <div class="container mt-4">
        <div class="row">
            <div class="col-md-12">
                <div class="card">
                    <div class="card-header bg-primary text-white">
                        <h5 class="card-title mb-0">系统信息</h5>
                    </div>
                    <div class="card-body">
                        <p><strong>版本：</strong><span id="stat-version">-</span></p>
                        <p><strong>缓存状态：</strong><span id="stat-cache-enabled">-</span></p>
                        <p><strong>缓存数量：</strong><span id="stat-cache-size">-</span>条</p>
                        <p><strong>使用模型：</strong><span id="stat-model">-</span></p>
                        <p><strong>运行时长：</strong><span id="stat-uptime">-</span></p>
                    </div>
                </div>
            </div>
        </div>

        <div class="row mt-4">
            <div class="col-md-12">
                <div class="card">
                    <div class="card-header bg-primary text-white d-flex justify-content-between align-items-center">
                        <h5 class="card-title mb-0">最近问答记录</h5>
                        <button class="btn btn-light btn-sm" onclick="clearCache()">清除缓存</button>
                    </div>
                    <div class="card-body">
                        <div class="table-responsive">
                            <table id="qa-records" class="table table-striped table-hover dt-responsive nowrap" style="width:100%">
                                <thead>
                                    <tr>
                                        <th>时间</th>
                                        <th>问题类型</th>
                                        <th>问题内容</th>
                                        <th>选项</th>
                                        <th>AI答案</th>
                                        <th>操作</th>
                                    </tr>
                                </thead>
                                <tbody id="qa-records-body">
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <footer class="footer mt-5 py-3 bg-light">
        <div class="container text-center">
            <p>EduBrain AI - 智能题库系统 v1.1.0</p>
            <p>Powered by OpenAI API | Cloudflare Workers</p>
            <p><small>© 2024-2025 All Rights Reserved</small></p>
        </div>
    </footer>

    <!-- Modal -->
    <div class="modal fade" id="detailModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg">
            <div class="modal-content">
                <div class="modal-header">
                    <h5 class="modal-title">问答详情</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <div class="mb-3">
                        <h6>问题：</h6>
                        <pre class="border rounded p-3 bg-light" id="modal-question"></pre>
                    </div>
                    <div class="mb-3">
                        <h6>选项：</h6>
                        <pre class="border rounded p-3 bg-light" id="modal-options"></pre>
                    </div>
                    <div class="mb-3">
                        <h6>答案：</h6>
                        <pre class="border rounded p-3 bg-light" id="modal-answer"></pre>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/datatables.net@1.13.8/js/jquery.dataTables.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/datatables.net-bs5@1.13.8/js/dataTables.bootstrap5.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/datatables.net-responsive@2.5.0/js/dataTables.responsive.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/datatables.net-responsive-bs5@2.5.0/js/responsive.bootstrap5.min.js"></script>

    <script>
    // 加载系统信息
    async function loadStats() {
        try {
            const resp = await fetch('/api/stats');
            const data = await resp.json();
            document.getElementById('stat-version').textContent = data.version || '-';
            document.getElementById('stat-cache-enabled').textContent = data.cache_enabled ? '已启用' : '未启用';
            document.getElementById('stat-cache-size').textContent = data.cache_size ?? '-';
            document.getElementById('stat-model').textContent = data.model || '-';
            if (typeof data.uptime === 'number') {
                const sec = Math.floor(data.uptime);
                const days = Math.floor(sec / 86400);
                const hours = Math.floor((sec % 86400) / 3600);
                const minutes = Math.floor((sec % 3600) / 60);
                document.getElementById('stat-uptime').textContent =
                    days + '天' + hours + '小时' + minutes + '分钟';
            }
        } catch (e) {
            console.error('加载统计信息失败', e);
        }
    }

    // 加载问答记录
    async function loadRecords() {
        try {
            const resp = await fetch('/api/records');
            const data = await resp.json();
            const tbody = document.getElementById('qa-records-body');
            tbody.innerHTML = '';
            (data.records || []).forEach(function(record) {
                const tr = document.createElement('tr');
                tr.innerHTML =
                    '<td>' + record.time + '</td>' +
                    '<td>' + (record.type || '-') + '</td>' +
                    '<td><div class="text-truncate" style="max-width: 300px;" title="' + esc(record.question) + '">' + esc(record.question) + '</div></td>' +
                    '<td><div class="text-truncate" style="max-width: 200px;" title="' + esc(record.options || '') + '">' + esc(record.options || '') + '</div></td>' +
                    '<td><div class="text-truncate" style="max-width: 200px;" title="' + esc(record.answer) + '">' + esc(record.answer) + '</div></td>' +
                    '<td><button class="btn btn-sm btn-info" onclick="showDetail(\\'' +
                    esc(record.question).replace(/'/g, "\\\\'") + '\\', \\'' +
                    esc(record.options || '').replace(/'/g, "\\\\'") + '\\', \\'' +
                    esc(record.answer).replace(/'/g, "\\\\'") + '\\')">详情</button></td>';
                tbody.appendChild(tr);
            });
            // 重新初始化 DataTable (简单销毁重建)
            if ($.fn.DataTable.isDataTable('#qa-records')) {
                $('#qa-records').DataTable().destroy();
            }
            $('#qa-records').DataTable({
                responsive: true,
                order: [[0, 'desc']],
                language: { url: 'https://cdn.datatables.net/plug-ins/1.13.8/i18n/zh.json' },
                pageLength: 10,
                lengthMenu: [[10, 25, 50, 100], [10, 25, 50, 100]]
            });
        } catch (e) {
            console.error('加载问答记录失败', e);
        }
    }

    function esc(s) {
        const div = document.createElement('div');
        div.textContent = s == null ? '' : String(s);
        return div.innerHTML;
    }

    function clearCache() {
        if (confirm('确定要清除所有缓存吗？')) {
            fetch('/api/cache/clear', { method: 'POST' })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                    alert('缓存已清除');
                    location.reload();
                } else {
                    alert('清除缓存失败: ' + data.message);
                }
            })
            .catch(error => {
                alert('操作失败: ' + error);
            });
        }
    }

    function showDetail(question, options, answer) {
        document.getElementById('modal-question').textContent = question;
        document.getElementById('modal-options').textContent = options || '无';
        document.getElementById('modal-answer').textContent = answer;
        new bootstrap.Modal(document.getElementById('detailModal')).show();
    }

    window.addEventListener('load', function() {
        loadStats();
        loadRecords();
    });
    </script>
</body>
</html>
`,
  css: `/* Basic styles */
body {
    font-family: "Arial", sans-serif;
    line-height: 1.6;
    color: #333;
    background-color: #f8f9fa;
}

/* Navigation */
.navbar {
    box-shadow: 0 2px 4px rgba(0,0,0,.1);
}

.navbar-brand {
    font-weight: bold;
}

/* Cards */
.card {
    box-shadow: 0 1px 3px rgba(0,0,0,.1);
    border: none;
    margin-bottom: 1rem;
}

.card-header {
    border-bottom: none;
}

/* Tables */
.table th {
    font-weight: 600;
    background-color: #f8f9fa;
}

.table td, .table th {
    vertical-align: middle;
    padding: 0.75rem;
}

.table-hover tbody tr:hover {
    background-color: rgba(0,123,255,.05);
}

/* Forms */
.form-group {
    margin-bottom: 1rem;
}

textarea {
    min-height: 100px;
}

/* Buttons */
.btn {
    border-radius: 4px;
}

/* Text utilities */
.text-truncate {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 300px;
}

/* Modal styles */
.modal-content {
    border: none;
    box-shadow: 0 0.5rem 1rem rgba(0,0,0,.15);
}

.modal pre {
    margin: 0;
    white-space: pre-wrap;
    background-color: #f8f9fa;
    padding: 1rem;
    border-radius: 4px;
}

/* Footer */
.footer {
    background-color: #f8f9fa;
    border-top: 1px solid #dee2e6;
    padding: 1.5rem 0;
    margin-top: 3rem;
}

/* Loading spinner */
.spinner {
    border: 4px solid rgba(0, 0, 0, 0.1);
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border-left-color: #0d6efd;
    animation: spin 1s linear infinite;
}

@keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
}

/* DataTables customization */
.dataTables_wrapper .dataTables_filter {
    margin-bottom: 1rem;
}

.dataTables_wrapper .dataTables_length select {
    min-width: 4rem;
}

.dataTables_wrapper .dataTables_info {
    padding-top: 0.5rem;
}

/* Responsive design */
@media (max-width: 768px) {
    .container {
        padding: 0.75rem;
    }
    
    .card-body {
        padding: 0.75rem;
    }
    
    .table {
        font-size: 14px;
    }

    .btn-sm {
        padding: 0.2rem 0.4rem;
        font-size: 12px;
    }
    
    .text-truncate {
        max-width: 150px;
    }
}

/* Scrollbar customization */
::-webkit-scrollbar {
    width: 8px;
    height: 8px;
}

::-webkit-scrollbar-track {
    background: #f1f1f1;
}

::-webkit-scrollbar-thumb {
    background: #888;
    border-radius: 4px;
}

::-webkit-scrollbar-thumb:hover {
    background: #555;
}
`,
  docs: `<!DOCTYPE html>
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
        <pre># AI题库服务API文档

## 概述

AI题库服务是一个基于OpenAI API的问题解答服务，专为[OCS (Online Course Script)](https://github.com/ocsjs/ocsjs)设计，可以通过AI自动回答题目。此服务实现了与OCS AnswererWrapper兼容的API接口，方便用户将AI能力整合到OCS题库搜索中。

## 接口详情

### 搜索接口

**URL**: \`/api/search\`

**方法**: \`GET\` 或 \`POST\`

**参数**:

| 参数名   | 类型   | 必填 | 说明                                                     |
|---------|--------|------|----------------------------------------------------------|
| title   | string | 是   | 题目内容                                                 |
| type    | string | 否   | 题目类型 (single-单选, multiple-多选, judgement-判断, completion-填空) |
| options | string | 否   | 选项内容，通常是A、B、C、D选项的文本                       |

**成功响应**:

\`\`\`json
{
  "code": 1,
  "question": "问题内容",
  "answer": "AI生成的答案"
}
\`\`\`

**失败响应**:

\`\`\`json
{
  "code": 0,
  "msg": "错误信息"
}
\`\`\`

### 健康检查接口

**URL**: \`/api/health\`

**方法**: \`GET\`

**响应**:

\`\`\`json
{
  "status": "ok",
  "message": "AI题库服务运行正常",
  "version": "1.0.0",
  "cache_enabled": true,
  "model": "gpt-3.5-turbo"
}
\`\`\`

### 缓存清理接口

**URL**: \`/api/cache/clear\`

**方法**: \`POST\`

**响应**:

\`\`\`json
{
  "success": true,
  "message": "缓存已清除"
}
\`\`\`

### 统计信息接口

**URL**: \`/api/stats\`

**方法**: \`GET\`

**响应**:

\`\`\`json
{
  "version": "1.0.0",
  "uptime": 1621234567.89,
  "model": "gpt-3.5-turbo",
  "cache_enabled": true,
  "cache_size": 123
}
\`\`\`

## OCS配置示例

在OCS的自定义题库配置中添加如下配置：

\`\`\`json
[
  {
    "name": "AI智能题库",
    "homepage": "https://github.com/yourusername/ai-answer-service",
    "url": "http://localhost:5000/api/search",
    "method": "get",
    "contentType": "json",
    "data": {
      "title": "\${title}",
      "type": "\${type}",
      "options": "\${options}"
    },
    "handler": "return (res)=&gt; res.code === 1 ? [res.question, res.answer] : [res.msg, undefined]"
  }
]
\`\`\`

## 安全设置

如果你想增加安全性，可以在\`.env\`文件中设置访问令牌：

\`\`\`
ACCESS_TOKEN=your_secret_token_here
\`\`\`

设置后，所有API请求都需要包含此令牌，可以通过以下两种方式之一传递：

1. HTTP头部: \`X-Access-Token: your_secret_token_here\`
2. URL参数: \`?token=your_secret_token_here\`

## 注意事项

1. **多选题答案格式**: 对于多选题，OCS期望的答案格式是用\`#\`分隔的选项，例如\`A#B#C\`。本服务会自动处理这个格式，将OpenAI返回的多选答案转换为此格式。

2. **API请求限制**: 注意OpenAI API有使用限制和费用。确保你的账户有足够的额度来处理预期的请求量。

3. **网络连接**: 确保部署此服务的服务器能够访问OpenAI API（api.openai.com）。某些地区可能需要代理服务。

4. **题库域名**: 根据OCS文档说明，需要将题库配置中\`homepage\`以及\`url\`所涉及到的域名，在脚本头部元信息\`@connect\`中新增，否则无法请求到数据。</pre>
    </div>
</body>
</html>
`,
};
