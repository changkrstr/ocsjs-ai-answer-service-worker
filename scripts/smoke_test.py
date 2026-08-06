# -*- coding: utf-8 -*-
"""
端到端冒烟测试
以 uv 部署的真实 Flask 服务 (uv run python app.py 同构) + Mock OpenAI 服务器,
跑通 test_service.py 的全部用例 (健康检查 + 四种题型), 不产生真实 API 费用。

运行:
    uv run python scripts/smoke_test.py
"""
import os
import sys
import threading

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO_ROOT)

MOCK_PORT = 18099
APP_PORT = 5000


def main():
    # 1. 禁用 .env 覆盖, 强制指向 Mock OpenAI
    import dotenv
    dotenv.load_dotenv = lambda *args, **kwargs: None
    os.environ["OPENAI_API_KEY"] = "test-key"
    os.environ["OPENAI_API_BASE"] = f"http://127.0.0.1:{MOCK_PORT}/v1"
    os.environ["OPENAI_MODEL"] = "mock-model"
    os.environ["ENABLE_CACHE"] = "True"
    os.environ["DEBUG"] = "False"
    os.environ["PORT"] = str(APP_PORT)

    # 2. 启动 Mock OpenAI 服务器
    from tests.mock_openai import MockOpenAIServer
    mock = MockOpenAIServer(port=MOCK_PORT, answer="北京")
    mock.start()
    print(f"[smoke] Mock OpenAI 服务器已启动: {mock.base_url}")

    # 3. 启动真实 Flask 应用 (与 uv run python app.py 相同的代码路径)
    import app as app_module
    from werkzeug.serving import make_server
    server = make_server("127.0.0.1", APP_PORT, app_module.app)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    print(f"[smoke] 真实 Flask 服务已启动: http://127.0.0.1:{APP_PORT}")

    # 4. 复用现有集成测试脚本 test_service.py 的用例
    os.environ["SERVICE_URL"] = f"http://127.0.0.1:{APP_PORT}"
    import test_service

    results = []
    results.append(("health", test_service.test_health()))
    results.append(("single", test_service.test_search(
        "中国的首都是哪个城市？", "single", "A. 上海\nB. 北京\nC. 广州\nD. 深圳")))
    results.append(("multiple", test_service.test_search(
        "以下哪些是中国的一线城市？", "multiple",
        "A. 北京\nB. 上海\nC. 广州\nD. 深圳\nE. 成都\nF. 杭州")))
    results.append(("judgement", test_service.test_search("地球是太阳系中第三颗行星。", "judgement")))
    results.append(("completion", test_service.test_search("《红楼梦》的作者是_______。", "completion")))

    # 5. 额外验证缓存: 重复同一问题不应再次调用 OpenAI
    mock.reset()
    test_service.test_search("缓存验证题", "single", "A. 甲\nB. 乙")
    test_service.test_search("缓存验证题", "single", "A. 甲\nB. 乙")
    cache_ok = mock.request_count == 1
    print(f"[smoke] 缓存验证: 重复提问 OpenAI 调用次数={mock.request_count} "
          f"({'通过' if cache_ok else '失败'})")
    results.append(("cache", cache_ok))

    server.shutdown()
    mock.stop()

    failed = [name for name, ok in results if not ok]
    print("=" * 50)
    if failed:
        print(f"[smoke] 失败项: {failed}")
        sys.exit(1)
    print(f"[smoke] 全部 {len(results)} 项冒烟测试通过!")
    sys.exit(0)


if __name__ == "__main__":
    main()
