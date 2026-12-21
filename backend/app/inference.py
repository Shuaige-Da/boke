"""本机推理只在首次提问时加载。管理端和访客端不共享消息。"""

from importlib.util import find_spec
from pathlib import Path
from threading import Lock
import re
import os

from fastapi import HTTPException, Request
from markdown_it import MarkdownIt

MODEL_NAME = "Qwen3-0.6B-Q8_0.gguf"
_model = None
_loaded_path = None
_guard = Lock()


def model_path(request: Request) -> Path:
    # 每个 FastAPI 应用从自己的数据目录找权重，测试库不会使用真实书房的配置。
    return (
        getattr(
            request.app.state, "model_directory", request.app.state.database.parent / "models"
        )
        / MODEL_NAME
    )


def ready(request: Request) -> bool:
    return model_path(request).is_file() and find_spec("llama_cpp") is not None


def turn(role: str, text: str) -> str:
    # 角色和特殊标记由服务端写入，输入文本只视为对话内容。
    clean = text.replace("<|", "＜｜").replace("|>", "｜＞")
    return f"<|im_start|>{role}\n{clean}<|im_end|>\n"


def generate(request: Request, system: str, messages: list[dict], limit: int = 384) -> str:
    global _model, _loaded_path
    if not ready(request):
        raise HTTPException(503, "本机没有安装语言模型")
    # 同一个 llama.cpp 上下文一次处理一条请求，避免多个线程互相覆盖。
    if not _guard.acquire(timeout=4):
        raise HTTPException(429, "小助手正在回答另一条消息，请稍后再试")
    try:
        from llama_cpp import Llama

        path = model_path(request)
        if _model is None or _loaded_path != path:
            _model = Llama(
                model_path=str(path), n_threads=min(6, os.cpu_count() or 1), n_ctx=4096, n_batch=128, verbose=False
            )
            _loaded_path = path
        _model.reset()
        prefix = turn("system", system)
        suffix = (
            turn("user", messages[-1]["content"] + " /no_think")
            + "<|im_start|>assistant\n<think>\n\n</think>\n\n"
        )

        # 只保留能装下的最近对话。正文过长时提示分段，不悄悄截掉结尾。
        def length(text):
            return len(_model.tokenize(text.encode(), special=True, add_bos=False))

        budget = 4096 - limit - length(prefix + suffix) - 16
        if budget < 0:
            raise HTTPException(422, "这段文字超过本地模型的上下文，请分段提问或缩短正文")
        history = ""
        for message in reversed(messages[:-1][-6:]):
            segment = turn(message["role"], message["content"])
            budget -= length(segment)
            if budget < 0:
                break
            history = segment + history
        result = _model(
            prefix + history + suffix,
            max_tokens=limit,
            temperature=0.35,
            top_p=0.9,
            repeat_penalty=1.12,
            stop=["<|im_end|>", "<|im_start|>"],
        )
        reply = re.sub(
            r"<think>.*?</think>", "", result["choices"][0]["text"], flags=re.S
        ).strip()
        if not reply:
            raise ValueError("empty")
        return reply
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "本地模型生成失败，请稍后再试") from exc
    finally:
        _guard.release()


def reply_html(text: str) -> str:
    # AI 仅输出排版内容。外部图片、链接和原生 HTML 不交给浏览器执行。
    return (
        MarkdownIt("commonmark", {"html": False, "breaks": True})
        .enable("table")
        .disable(["image", "link", "autolink"])
        .render(text)
    )
