"""
AI 服务 - 处理 AI API 调用
"""
import json
import asyncio
import httpx
import base64
from typing import AsyncGenerator, Callable, Optional
from app.config import (
    API_MODE, GEOGEBRA_SYSTEM_PROMPT,
    GOOGLE_AI_API_KEY, GOOGLE_AI_MODEL, GOOGLE_AI_DIRECT_URL,
    CF_API_KEY, CF_MODEL, CF_AI_GATEWAY_URL
)
from app.logger import logger
from tasks.models import TaskResult, GeoCommand, Viewport


import inspect

# ============================================
# 任务队列版本 - 返回结构化结果
# ============================================
async def call_ai_for_task(
    image_data: bytes,
    locale: str = "en",
    on_progress: Optional[Callable[[float], None]] = None
) -> TaskResult:
    """为任务队列设计的 AI 调用接口"""
    logger.info(f"🔍 [Task] Starting analysis: locale={locale}, image_size={len(image_data)} bytes")
    
    async def _report_progress(p: float):
        if on_progress:
            # 如果是协程则等待，否则直接调用
            if inspect.iscoroutinefunction(on_progress):
                await on_progress(p)
            else:
                res = on_progress(p)
                if inspect.isawaitable(res):
                    await res

    await _report_progress(0.1)
    
    image_base64 = base64.b64encode(image_data).decode("utf-8")
    image_type = _detect_image_type(image_data)
    lang_instruction = _get_lang_instruction(locale)
    
    await _report_progress(0.2)
    
    if API_MODE == "direct":
        content = await _call_google_ai_direct_sync(image_base64, image_type, lang_instruction)
    else:
        content = await _call_cloudflare_gateway_sync(image_base64, image_type, lang_instruction)
    
    await _report_progress(0.7)
    
    result = _parse_ai_response_sync(content)
    
    await _report_progress(1.0)
    
    logger.success(f"✅ [Task] Analysis complete: {len(result.commands)} commands")
    return result


# ============================================
# SSE 流式版本 - 原有接口 (向后兼容)
# ============================================
async def analyze_image_stream(file_bytes: bytes, mode: str = "standard", locale: str = "en") -> AsyncGenerator[str, None]:
    """分析图片并通过 SSE 流式返回"""
    logger.info(f"🔍 Starting image analysis: mode={mode}, locale={locale}, image_size={len(file_bytes)} bytes")
    logger.info(f"📡 API Mode: {API_MODE}")
    
    # Config Check
    if API_MODE == "direct":
        if not GOOGLE_AI_API_KEY:
            logger.error("❌ GOOGLE_AI_API_KEY is missing")
            yield format_sse("error", {"message": "GOOGLE_AI_API_KEY missing."})
            return
    else:
        if not CF_API_KEY:
            logger.error("❌ CF_API_KEY is missing")
            yield format_sse("error", {"message": "CF_API_KEY missing."})
            return

    image_base64 = base64.b64encode(file_bytes).decode("utf-8")
    image_type = _detect_image_type(file_bytes)
    lang_instruction = _get_lang_instruction(locale)

    if API_MODE == "direct":
        async for event in _call_google_ai_direct(image_base64, image_type, lang_instruction):
            yield event
    else:
        async for event in _call_cloudflare_gateway(image_base64, image_type, lang_instruction):
            yield event


# ============================================
# 辅助函数
# ============================================
def _detect_image_type(image_data: bytes) -> str:
    if image_data.startswith(b'\xff\xd8\xff'):
        return "image/jpeg"
    elif image_data.startswith(b'RIFF') and b'WEBP' in image_data[:16]:
        return "image/webp"
    return "image/png"


def _get_lang_instruction(locale: str) -> str:
    if locale == "zh":
        return "Respond with calculations and reasoning in Simplified Chinese (zh-CN)."
    return "Respond with calculations and reasoning in English."


async def _call_google_ai_direct_sync(image_base64: str, image_type: str, lang_instruction: str) -> str:
    logger.info(f"🚀 [Task] Using DIRECT Google AI: {GOOGLE_AI_MODEL}")
    
    request_body = {
        "contents": [{
            "parts": [
                {"text": GEOGEBRA_SYSTEM_PROMPT + "\n\n" + lang_instruction},
                {"text": "Analyze geometric image. Return JSON."},
                {"inline_data": {"mime_type": image_type, "data": image_base64}}
            ]
        }],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 8192}
    }
    
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{GOOGLE_AI_DIRECT_URL}?key={GOOGLE_AI_API_KEY}",
            headers={"Content-Type": "application/json"},
            json=request_body
        )
        
        if response.status_code != 200:
            raise ValueError(f"Google AI Error: {response.status_code} - {response.text}")
        
        result = response.json()
        candidates = result.get("candidates", [])
        if not candidates:
            raise ValueError("No response from AI")
        
        return candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")


async def _call_cloudflare_gateway_sync(image_base64: str, image_type: str, lang_instruction: str) -> str:
    logger.info(f"☁️ [Task] Using Cloudflare Gateway: {CF_MODEL}")
    
    messages = [
        {"role": "system", "content": GEOGEBRA_SYSTEM_PROMPT + "\n\n" + lang_instruction},
        {"role": "user", "content": [
            {"type": "text", "text": "Analyze geometric image. Return JSON."},
            {"type": "image_url", "image_url": {"url": f"data:{image_type};base64,{image_base64}"}}
        ]}
    ]
    
    request_body = {"model": CF_MODEL, "messages": messages, "temperature": 0.1}
    
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            CF_AI_GATEWAY_URL,
            headers={"Authorization": f"Bearer {CF_API_KEY}", "Content-Type": "application/json"},
            json=request_body
        )
        
        if response.status_code != 200:
            raise ValueError(f"Cloudflare Error: {response.status_code} - {response.text}")
        
        result = response.json()
        return result.get("choices", [{}])[0].get("message", {}).get("content", "")


def _parse_ai_response_sync(content: str) -> TaskResult:
    if not content:
        raise ValueError("AI returned empty response")
    
    cleaned_content = content
    if "```json" in content:
        cleaned_content = content.split("```json")[1].split("```")[0]
    elif "```" in content:
        cleaned_content = content.split("```")[1]
    
    try:
        data = json.loads(cleaned_content.strip())
    except json.JSONDecodeError as e:
        logger.error(f"❌ JSON parse error: {e}")
        raise ValueError(f"Invalid JSON from AI: {e}")
    
    commands = [
        GeoCommand(command=cmd.get("command", ""), label=cmd.get("label", ""), description=cmd.get("description", ""))
        for cmd in data.get("commands", [])
    ]
    
    # Parse viewport if present
    viewport_data = data.get("viewport")
    viewport = None
    if viewport_data and isinstance(viewport_data, dict):
        try:
            viewport = Viewport(
                xmin=viewport_data.get("xmin", -10),
                xmax=viewport_data.get("xmax", 10),
                ymin=viewport_data.get("ymin", -10),
                ymax=viewport_data.get("ymax", 10)
            )
        except Exception as e:
            logger.warning(f"⚠️ Failed to parse viewport: {e}")
    
    return TaskResult(
        summary=data.get("summary", ""),
        thoughts=data.get("thoughts", []),
        commands=commands,
        viewport=viewport
    )


# SSE 流式 API 的具体实现
async def _call_google_ai_direct(image_base64: str, image_type: str, lang_instruction: str) -> AsyncGenerator[str, None]:
    logger.info(f"🚀 Using DIRECT Google AI API: {GOOGLE_AI_MODEL}")
    yield format_sse("status", {"message": f"Sending to {GOOGLE_AI_MODEL} (Direct)..."})
    
    request_body = {
        "contents": [{
            "parts": [
                {"text": GEOGEBRA_SYSTEM_PROMPT + "\n\n" + lang_instruction},
                {"text": "Analyze geometric image. Return JSON."},
                {"inline_data": {"mime_type": image_type, "data": image_base64}}
            ]
        }],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 8192}
    }
    
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{GOOGLE_AI_DIRECT_URL}?key={GOOGLE_AI_API_KEY}",
                headers={"Content-Type": "application/json"},
                json=request_body
            )
            
            if response.status_code != 200:
                yield format_sse("error", {"message": f"Google AI Error: {response.text}"})
                return
            
            result = response.json()
            candidates = result.get("candidates", [])
            if not candidates:
                yield format_sse("error", {"message": "No response from AI"})
                return
            
            content = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")
            async for event in _process_ai_response(content):
                yield event
                
    except httpx.TimeoutException:
        yield format_sse("error", {"message": "AI Analysis Timed Out"})
    except Exception as e:
        yield format_sse("error", {"message": f"Server Error: {str(e)}"})


async def _call_cloudflare_gateway(image_base64: str, image_type: str, lang_instruction: str) -> AsyncGenerator[str, None]:
    logger.info(f"☁️ Using Cloudflare AI Gateway: {CF_MODEL}")
    yield format_sse("status", {"message": f"Sending to {CF_MODEL} (Cloudflare)..."})
    
    messages = [
        {"role": "system", "content": GEOGEBRA_SYSTEM_PROMPT + "\n\n" + lang_instruction},
        {"role": "user", "content": [
            {"type": "text", "text": "Analyze geometric image. Return JSON."},
            {"type": "image_url", "image_url": {"url": f"data:{image_type};base64,{image_base64}"}}
        ]}
    ]
    
    request_body = {"model": CF_MODEL, "messages": messages, "temperature": 0.1}

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                CF_AI_GATEWAY_URL,
                headers={"Authorization": f"Bearer {CF_API_KEY}", "Content-Type": "application/json"},
                json=request_body
            )

            if response.status_code != 200:
                yield format_sse("error", {"message": f"Upstream Error: {response.text}"})
                return

            result = response.json()
            content = result.get("choices", [{}])[0].get("message", {}).get("content", "")
            async for event in _process_ai_response(content):
                yield event
                
    except httpx.TimeoutException:
        yield format_sse("error", {"message": "AI Analysis Timed Out"})
    except Exception as e:
        yield format_sse("error", {"message": f"Server Error: {str(e)}"})


async def _process_ai_response(content: str) -> AsyncGenerator[str, None]:
    if not content:
        yield format_sse("error", {"message": "AI returned empty response"})
        return

    yield format_sse("status", {"message": "Parsing geometry logic..."})

    try:
        cleaned_content = content
        if "```json" in content:
            cleaned_content = content.split("```json")[1].split("```")[0]
        elif "```" in content:
            cleaned_content = content.split("```")[1]
        
        data = json.loads(cleaned_content.strip())

        if "summary" in data:
            yield format_sse("status", {"message": data["summary"]})
        
        for thought in data.get("thoughts", []):
            yield format_sse("thought", {"content": thought})
            await asyncio.sleep(0.1)
        
        commands = data.get("commands", [])
        for cmd in commands:
            yield format_sse("command", {
                "command": cmd.get("command", ""),
                "label": cmd.get("label", ""),
                "description": cmd.get("description", "")
            })
            await asyncio.sleep(0.2)
        
        yield format_sse("done", {"count": len(commands)})
        
    except json.JSONDecodeError:
        yield format_sse("error", {"message": "Invalid JSON from AI"})


def format_sse(event_type: str, data: dict) -> str:
    return f"event: {event_type}\ndata: {json.dumps(data)}\n\n"
