# -*- coding: utf-8 -*-
"""
功能测试: Flask 应用 + Mock OpenAI 服务器（端到端，不产生真实 API 费用）

覆盖:
    - /api/health 健康检查
    - /api/search 各题型 (single/multiple/judgement/completion), GET/POST(JSON/表单)
    - 缓存命中逻辑 (重复提问只请求一次 OpenAI)
    - 访问令牌鉴权
    - 错误路径 (无题目、OpenAI 异常)
    - CORS 头

运行:
    uv run python -m unittest tests.test_api -v
"""
import sys
import os
import json
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from tests.mock_openai import MockOpenAIServer  # noqa: E402

MOCK_PORT = 18099


class BaseApiTest(unittest.TestCase):
    """启动 Mock OpenAI 并以测试环境导入应用"""

    @classmethod
    def setUpClass(cls):
        # 必须先启动 Mock 服务器再导入 app（app 导入时即创建 OpenAI client）
        cls.mock = MockOpenAIServer(port=MOCK_PORT, answer="北京")
        cls.mock.start()

        # 重要: config.py 使用 load_dotenv(override=True) 会用 .env 覆盖环境变量,
        # 必须将其替换为 no-op, 否则测试会打到真实的 OpenAI API。
        import dotenv
        dotenv.load_dotenv = lambda *args, **kwargs: None

        os.environ["OPENAI_API_KEY"] = "test-key"
        os.environ["OPENAI_API_BASE"] = cls.mock.base_url
        os.environ["OPENAI_MODEL"] = "mock-model"
        os.environ["ENABLE_CACHE"] = "True"

        global app_module
        import app as app_module
        cls.app = app_module.app
        cls.client = app_module.app.test_client()

    @classmethod
    def tearDownClass(cls):
        cls.mock.stop()

    def setUp(self):
        self.mock.reset()
        # 确保默认状态: 无访问令牌、缓存启用
        from config import Config
        Config.ACCESS_TOKEN = None
        app_module.cache = app_module.SimpleCache(Config.CACHE_EXPIRATION)

    def search(self, method="GET", **params):
        if method == "GET":
            resp = self.client.get("/api/search", query_string=params)
        else:
            resp = self.client.post("/api/search", json=params)
        return resp


class TestHealth(BaseApiTest):
    def test_health_ok(self):
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["cache_enabled"], True)
        self.assertEqual(data["model"], "mock-model")

    def test_cors_headers(self):
        resp = self.client.get("/api/health", headers={"Origin": "http://example.com"})
        self.assertIn("Access-Control-Allow-Origin", resp.headers)


class TestSearchSingle(BaseApiTest):
    def test_get_single_question(self):
        self.mock.answer = "北京"
        resp = self.search(
            method="GET",
            title="中国的首都是哪个城市？",
            type="single",
            options="A. 上海\nB. 北京\nC. 广州",
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["code"], 1)
        self.assertEqual(data["question"], "中国的首都是哪个城市？")
        self.assertEqual(data["answer"], "北京")

    def test_post_json(self):
        self.mock.answer = "B"
        resp = self.search(method="POST", title="测试题目", type="single", options="A. 甲\nB. 乙")
        data = resp.get_json()
        self.assertEqual(data["code"], 1)
        self.assertEqual(data["answer"], "B")

    def test_post_form(self):
        self.mock.answer = "表单答案"
        resp = self.client.post(
            "/api/search",
            data={"title": "表单题", "type": "single", "options": ""},
            content_type="application/x-www-form-urlencoded",
        )
        data = resp.get_json()
        self.assertEqual(data["code"], 1)
        self.assertEqual(data["answer"], "表单答案")


class TestSearchTypes(BaseApiTest):
    def test_multiple_answer_split_by_hash(self):
        # 模拟 AI 返回含选项字母的答案 -> 应转换为 A#B#C
        self.mock.answer = "答案：A、B 和 C"
        resp = self.search(title="多选", type="multiple", options="A. x\nB. y\nC. z")
        data = resp.get_json()
        self.assertEqual(data["code"], 1)
        self.assertEqual(data["answer"], "A#B#C")

    def test_multiple_hash_answer_passthrough(self):
        self.mock.answer = "中国#世界#地球"
        resp = self.search(title="多选2", type="multiple", options="A. 中国\nB. 世界\nC. 地球")
        data = resp.get_json()
        self.assertEqual(data["answer"], "中国#世界#地球")

    def test_judgement(self):
        self.mock.answer = "正确"
        resp = self.search(title="地球是圆的。", type="judgement")
        self.assertEqual(resp.get_json()["answer"], "正确")

    def test_completion(self):
        self.mock.answer = "曹雪芹"
        resp = self.search(title="《红楼梦》的作者是_______。", type="completion")
        self.assertEqual(resp.get_json()["answer"], "曹雪芹")


class TestCache(BaseApiTest):
    def test_second_request_hits_cache(self):
        self.mock.answer = "北京"
        r1 = self.search(title="缓存的题目", type="single")
        r2 = self.search(title="缓存的题目", type="single")
        self.assertEqual(r1.get_json()["answer"], r2.get_json()["answer"])
        # 第二次请求不应再调用 OpenAI
        self.assertEqual(self.mock.request_count, 1)

    def test_different_question_no_cache(self):
        self.search(title="题目A")
        self.search(title="题目B")
        self.assertEqual(self.mock.request_count, 2)

    def test_cache_disabled(self):
        from config import Config
        Config.ENABLE_CACHE = False
        try:
            self.search(title="不缓存题目")
            self.search(title="不缓存题目")
            self.assertEqual(self.mock.request_count, 2)
        finally:
            Config.ENABLE_CACHE = True

    def test_clear_cache(self):
        self.search(title="清理测试")
        resp = self.client.post("/api/cache/clear")
        self.assertEqual(resp.get_json()["success"], True)
        self.search(title="清理测试")
        # 清缓存后应重新请求 OpenAI
        self.assertEqual(self.mock.request_count, 2)


class TestAccessToken(BaseApiTest):
    def test_token_required(self):
        from config import Config
        Config.ACCESS_TOKEN = "secret123"
        try:
            # 无令牌 -> 403
            resp = self.search(title="需要令牌的题")
            self.assertEqual(resp.status_code, 403)
            self.assertEqual(resp.get_json()["code"], 0)
            # 有令牌 -> 正常
            resp = self.client.get(
                "/api/search",
                query_string={"title": "带令牌的题"},
                headers={"X-Access-Token": "secret123"},
            )
            self.assertEqual(resp.get_json()["code"], 1)
            # URL 参数令牌
            resp = self.client.get("/api/search", query_string={"title": "x", "token": "secret123"})
            self.assertEqual(resp.get_json()["code"], 1)
        finally:
            Config.ACCESS_TOKEN = None


class TestErrorPaths(BaseApiTest):
    def test_missing_question(self):
        resp = self.search(title="")
        self.assertEqual(resp.get_json()["code"], 0)
        self.assertIn("未提供问题", resp.get_json()["msg"])

    def test_openai_error_returns_code_0(self):
        # 将 app.client 替换为调用即抛异常的对象, 模拟 OpenAI 服务不可用
        original_client = app_module.client

        def _raise(**kwargs):
            raise Exception("模拟 OpenAI 服务不可用")

        broken = type("BrokenClient", (), {
            "chat": type("BrokenChat", (), {
                "completions": type("BrokenCompletions", (), {"create": _raise})()
            })()
        })()

        app_module.client = broken
        try:
            resp = self.search(title="触发错误的题")
            self.assertEqual(resp.get_json()["code"], 0)
            self.assertIn("发生错误", resp.get_json()["msg"])
        finally:
            app_module.client = original_client


class TestStatsAndDashboard(BaseApiTest):
    def test_stats(self):
        resp = self.client.get("/api/stats")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertIn("version", data)
        self.assertIn("uptime", data)
        self.assertIn("qa_records_count", data)

    def test_dashboard_and_index_pages(self):
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        resp = self.client.get("/dashboard")
        self.assertEqual(resp.status_code, 200)
        resp = self.client.get("/docs")
        self.assertEqual(resp.status_code, 200)


class TestDisableWeb(BaseApiTest):
    """ENABLE_WEB=False 时禁用前端页面, 仅保留 API"""

    def test_pages_disabled_but_api_works(self):
        from config import Config
        Config.ENABLE_WEB = False
        try:
            # 页面返回 404
            for path in ["/", "/dashboard", "/docs"]:
                resp = self.client.get(path)
                self.assertEqual(resp.status_code, 404, f"{path} 应返回 404")
                self.assertEqual(resp.get_json()["code"], 0)
            # API 不受影响
            resp = self.client.get("/api/health")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.get_json()["status"], "ok")
            self.mock.answer = "北京"
            resp = self.search(title="禁用页面时仍可答题", type="single")
            self.assertEqual(resp.get_json()["code"], 1)
        finally:
            Config.ENABLE_WEB = True


if __name__ == "__main__":
    unittest.main()
