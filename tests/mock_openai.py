# -*- coding: utf-8 -*-
"""
Mock OpenAI API 服务器
模拟 OpenAI chat.completions 接口，用于本地功能测试，不产生真实 API 费用。

用法:
    from tests.mock_openai import MockOpenAIServer
    server = MockOpenAIServer(port=18099)
    server.start()
    ...
    server.stop()
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

DEFAULT_ANSWER = "北京"


class MockOpenAIHandler(BaseHTTPRequestHandler):
    """模拟 OpenAI /chat/completions 端点"""

    # 记录收到的请求，供测试断言
    requests_log = []
    # 可配置的应答内容
    answer = DEFAULT_ANSWER

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}

        MockOpenAIHandler.requests_log.append({
            "path": self.path,
            "model": body.get("model"),
            "messages": body.get("messages", []),
            "temperature": body.get("temperature"),
            "max_tokens": body.get("max_tokens"),
        })

        # 模拟 OpenAI 流式/非流式响应（非流式）
        payload = {
            "id": "chatcmpl-mock",
            "object": "chat.completion",
            "created": 1700000000,
            "model": body.get("model", "mock-model"),
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": MockOpenAIHandler.answer},
                "finish_reason": "stop",
            }],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        }
        data = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass  # 静默日志


class MockOpenAIServer:
    """可启动/停止的 Mock OpenAI 服务器"""

    def __init__(self, port=18099, answer=None):
        self.port = port
        if answer is not None:
            MockOpenAIHandler.answer = answer
        MockOpenAIHandler.requests_log = []
        self.httpd = HTTPServer(("127.0.0.1", port), MockOpenAIHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def answer(self):
        """当前 Mock 返回的答案内容"""
        return MockOpenAIHandler.answer

    @answer.setter
    def answer(self, value):
        MockOpenAIHandler.answer = value

    @property
    def base_url(self):
        return f"http://127.0.0.1:{self.port}/v1"

    def start(self):
        self.thread.start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()

    @property
    def request_count(self):
        return len(MockOpenAIHandler.requests_log)

    def reset(self):
        MockOpenAIHandler.requests_log = []
