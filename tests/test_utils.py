# -*- coding: utf-8 -*-
"""
单元测试: utils.py 中的纯逻辑函数（无需启动服务、无需网络）

运行:
    uv run python -m unittest tests.test_utils -v
    # 或
    uv run python -m unittest discover -s tests -v
"""
import sys
import os
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from utils import (
    SimpleCache,
    format_answer_for_ocs,
    parse_question_and_options,
    extract_answer,
)


class TestSimpleCache(unittest.TestCase):
    def test_set_and_get(self):
        cache = SimpleCache(expiration_seconds=100)
        cache.set("问题1", "答案1", "single", "A. x")
        self.assertEqual(cache.get("问题1", "single", "A. x"), "答案1")

    def test_key_depends_on_type_and_options(self):
        cache = SimpleCache()
        cache.set("问题", "答案A", "single", "opt1")
        # 相同问题但类型/选项不同 -> 不同的缓存键
        self.assertIsNone(cache.get("问题", "multiple", "opt1"))
        self.assertIsNone(cache.get("问题", "single", "opt2"))

    def test_expired_entry_returns_none(self):
        cache = SimpleCache(expiration_seconds=0)
        cache.set("问题", "答案")
        self.assertIsNone(cache.get("问题"))

    def test_clear(self):
        cache = SimpleCache()
        cache.set("问题", "答案")
        cache.clear()
        self.assertIsNone(cache.get("问题"))
        self.assertEqual(len(cache.cache), 0)

    def test_remove_expired(self):
        cache = SimpleCache(expiration_seconds=0)
        cache.set("a", "1")
        cache.set("b", "2")
        removed = cache.remove_expired()
        self.assertEqual(removed, 2)
        self.assertEqual(len(cache.cache), 0)


class TestFormatAnswerForOcs(unittest.TestCase):
    def test_format(self):
        result = format_answer_for_ocs("题目", "答案")
        self.assertEqual(result, {"code": 1, "question": "题目", "answer": "答案"})


class TestParseQuestionAndOptions(unittest.TestCase):
    def test_single(self):
        prompt = parse_question_and_options("中国的首都是？", "A. 上海\nB. 北京", "single")
        self.assertIn("问题: 中国的首都是？", prompt)
        self.assertIn("这是一道单选题。", prompt)
        self.assertIn("选项:", prompt)
        self.assertIn("A. 上海\nB. 北京", prompt)

    def test_multiple_and_judgement(self):
        p1 = parse_question_and_options("多选", "", "multiple")
        self.assertIn("多选题", p1)
        p2 = parse_question_and_options("判断", "", "judgement")
        self.assertIn("判断题", p2)
        p3 = parse_question_and_options("填空", "", "completion")
        self.assertIn("填空题", p3)

    def test_unknown_type_no_crash(self):
        prompt = parse_question_and_options("问题", "", "unknown_type")
        self.assertIn("问题: 问题", prompt)


class TestExtractAnswer(unittest.TestCase):
    def test_multiple_extracts_letters(self):
        result = extract_answer("答案是 A、B 和 C", "multiple")
        self.assertEqual(result, "A#B#C")

    def test_multiple_keeps_hash_form(self):
        result = extract_answer("中国#世界#地球", "multiple")
        self.assertEqual(result, "中国#世界#地球")

    def test_single_returns_verbatim(self):
        result = extract_answer("北京", "single")
        self.assertEqual(result, "北京")

    def test_judgement_returns_verbatim(self):
        result = extract_answer("正确", "judgement")
        self.assertEqual(result, "正确")


if __name__ == "__main__":
    unittest.main()
