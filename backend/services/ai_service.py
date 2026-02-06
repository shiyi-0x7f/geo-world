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
    on_progress: Optional[Callable[[float], None]] = None,
    system_prompt: Optional[str] = None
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
        content = await _call_google_ai_direct_sync(image_base64, image_type, lang_instruction, system_prompt)
    else:
        content = await _call_cloudflare_gateway_sync(image_base64, image_type, lang_instruction, system_prompt)
    
    await _report_progress(0.7)
    
    result = _parse_ai_response_sync(content)
    
    await _report_progress(1.0)
    
    logger.success(f"✅ [Task] Analysis complete: {len(result.commands)} commands")
    return result


# ============================================
# SSE 流式版本 - 统一接口（含缓存支持）
# ============================================
async def analyze_image_stream(
    file_bytes: bytes, 
    mode: str = "standard", 
    locale: str = "en",
    system_prompt: Optional[str] = None,
    user_prompt: Optional[str] = None,
    api_mode: Optional[str] = None
) -> AsyncGenerator[str, None]:
    """分析图片并通过 SSE 流式返回
    
    Args:
        file_bytes: 图片二进制数据
        mode: 分析模式
        locale: 语言
        system_prompt: 可选的自定义 system prompt（用于 Playground 调试）
        user_prompt: 可选的自定义 user prompt（用于 Playground 调试）
        api_mode: 可选的 API 模式覆盖 (direct/gateway)，默认使用配置
    """
    from services.image_cache import image_cache_service, ImageHasher, MatchLevel
    
    # 确定使用的 API 模式
    effective_api_mode = api_mode if api_mode in ["direct", "gateway"] else API_MODE
    
    logger.info(f"🔍 Starting image analysis: mode={mode}, locale={locale}, image_size={len(file_bytes)} bytes, custom_prompt={bool(system_prompt)}, custom_user={bool(user_prompt)}")
    logger.info(f"📡 API Mode: {effective_api_mode} (override={api_mode})")
    
    # Config Check
    if effective_api_mode == "direct":
        if not GOOGLE_AI_API_KEY:
            logger.error("❌ GOOGLE_AI_API_KEY is missing")
            yield format_sse("error", {"message": "GOOGLE_AI_API_KEY missing."})
            return
    else:
        if not CF_API_KEY:
            logger.error("❌ CF_API_KEY is missing")
            yield format_sse("error", {"message": "CF_API_KEY missing."})
            return

    # 计算图像哈希并检查缓存（仅当没有自定义 prompt 时）
    cache_id = None
    if not system_prompt:
        yield format_sse("status", {"message": "Checking cache..."})
        try:
            hashes = ImageHasher.compute_hashes(file_bytes)
            cached_entry, match_level = await image_cache_service.find_match(hashes)
            
            if cached_entry and match_level in [MatchLevel.EXACT, MatchLevel.HIGH]:
                # 缓存命中
                logger.info(f"🚀 Cache hit: {match_level}")
                yield format_sse("cache_hit", {"cacheId": cached_entry.id, "matchLevel": match_level})
                
                result = _parse_cached_result(cached_entry.ai_result)
                
                # 发送缓存的结果
                if result.get("summary"):
                    yield format_sse("status", {"message": result["summary"]})
                
                for thought in result.get("thoughts", []):
                    yield format_sse("thought", {"content": thought})
                    await asyncio.sleep(0.05)
                
                # 发送 viewport
                if result.get("viewport"):
                    yield format_sse("viewport", result["viewport"])
                
                for cmd in result.get("commands", []):
                    yield format_sse("command", {
                        "command": cmd.get("command", ""),
                        "label": cmd.get("label", ""),
                        "description": cmd.get("description", "")
                    })
                    await asyncio.sleep(0.05)
                
                yield format_sse("done", {"count": len(result.get("commands", [])), "cached": True})
                return
        except Exception as e:
            logger.warning(f"⚠️ Cache check failed: {e}, proceeding without cache")

    # 调用 AI
    image_base64 = base64.b64encode(file_bytes).decode("utf-8")
    image_type = _detect_image_type(file_bytes)
    lang_instruction = _get_lang_instruction(locale)
    
    # 收集结果用于缓存
    collected_result = {"summary": "", "thoughts": [], "commands": [], "viewport": None}

    if effective_api_mode == "direct":
        async for event in _call_google_ai_direct_with_collect(image_base64, image_type, lang_instruction, system_prompt, user_prompt, collected_result):
            yield event
    else:
        async for event in _call_cloudflare_gateway_with_collect(image_base64, image_type, lang_instruction, system_prompt, user_prompt, collected_result):
            yield event
    
    # 保存到缓存（仅当没有自定义 prompt 且有结果时）
    if not system_prompt and collected_result["commands"]:
        try:
            from tasks.models import TaskResult, GeoCommand, Viewport
            
            # 构建 TaskResult
            commands = [GeoCommand(**cmd) for cmd in collected_result["commands"]]
            viewport = Viewport(**collected_result["viewport"]) if collected_result["viewport"] else None
            task_result = TaskResult(
                summary=collected_result["summary"],
                thoughts=collected_result["thoughts"],
                commands=commands,
                viewport=viewport
            )
            
            hashes = ImageHasher.compute_hashes(file_bytes)
            cache_id = await image_cache_service.save_to_cache(hashes, task_result)
            logger.info(f"💾 Saved to cache: {cache_id}")
        except Exception as e:
            logger.warning(f"⚠️ Failed to save to cache: {e}")
            
    # 发送完成事件（包含缓存 ID）
    yield format_sse("done", {
        "count": len(collected_result["commands"]), 
        "cacheId": cache_id
    })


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


def _parse_cached_result(ai_result_json: str) -> dict:
    """解析缓存的 AI 结果 JSON"""
    import json
    try:
        data = json.loads(ai_result_json)
        # 处理 commands 可能是 GeoCommand 对象序列化的情况
        commands = []
        for cmd in data.get("commands", []):
            if isinstance(cmd, dict):
                commands.append(cmd)
            else:
                commands.append({"command": str(cmd), "label": "", "description": ""})
        data["commands"] = commands
        return data
    except Exception as e:
        logger.error(f"Failed to parse cached result: {e}")
        return {"summary": "", "thoughts": [], "commands": [], "viewport": None}


async def _call_google_ai_direct_sync(image_base64: str, image_type: str, lang_instruction: str, system_prompt: Optional[str] = None) -> str:
    logger.info(f"🚀 [Task] Using DIRECT Google AI: {GOOGLE_AI_MODEL}")
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT
    
    request_body = {
        "system_instruction": {
            "parts": [
                {"text": prompt_to_use + "\n\n" + lang_instruction}
            ]
        },
        "contents": [{
            "role": "user",
            "parts": [
                {"text": "Analyze geometric image. Return JSON."},
                {"inline_data": {"mime_type": image_type, "data": image_base64}}
            ]
        }],
        "generationConfig": {
            "temperature": 0.1, 
            "maxOutputTokens": 8192,
            "responseMimeType": "application/json"
        }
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


async def _call_cloudflare_gateway_sync(image_base64: str, image_type: str, lang_instruction: str, system_prompt: Optional[str] = None) -> str:
    logger.info(f"☁️ [Task] Using Cloudflare Gateway: {CF_MODEL}")
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT

    messages = [
        {"role": "system", "content": prompt_to_use + "\n\n" + lang_instruction},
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
        parts = content.split("```")
        if len(parts) >= 2:
            cleaned_content = parts[1]
    
    cleaned_content = cleaned_content.strip()
    
    # Try to repair common JSON issues
    def try_repair_json(json_str: str) -> dict:
        """Attempt to repair truncated or malformed JSON"""
        import re
        
        # First attempt: direct parse
        try:
            return json.loads(json_str)
        except json.JSONDecodeError:
            pass
        
        # Try to fix truncated strings by closing them
        # Count unmatched quotes
        repaired = json_str
        
        # Remove trailing incomplete elements
        # Find the last complete array element or object
        last_valid_pos = 0
        brace_count = 0
        bracket_count = 0
        in_string = False
        escape_next = False
        
        for i, char in enumerate(repaired):
            if escape_next:
                escape_next = False
                continue
            if char == '\\':
                escape_next = True
                continue
            if char == '"' and not escape_next:
                in_string = not in_string
                continue
            if in_string:
                continue
            if char == '{':
                brace_count += 1
            elif char == '}':
                brace_count -= 1
                if brace_count == 0:
                    last_valid_pos = i + 1
            elif char == '[':
                bracket_count += 1
            elif char == ']':
                bracket_count -= 1
        
        # If we have unclosed braces/brackets, try to close them
        if brace_count > 0 or bracket_count > 0 or in_string:
            # Truncate to last valid position if possible
            if last_valid_pos > 0:
                repaired = repaired[:last_valid_pos]
                try:
                    return json.loads(repaired)
                except:
                    pass
            
            # Try aggressive repair: close all open structures
            if in_string:
                repaired += '"'
            repaired += ']' * bracket_count
            repaired += '}' * brace_count
            
            try:
                return json.loads(repaired)
            except:
                pass
        
        # Last resort: try to extract just the commands array
        commands_match = re.search(r'"commands"\s*:\s*\[(.*?)\]', json_str, re.DOTALL)
        if commands_match:
            try:
                commands_json = '[' + commands_match.group(1) + ']'
                commands = json.loads(commands_json)
                return {"commands": commands, "summary": "Partial parse - commands only"}
            except:
                pass
        
        # Give up
        raise ValueError("Unable to repair JSON")
    
    try:
        data = try_repair_json(cleaned_content)
        if data.get("summary", "").startswith("Partial"):
            logger.warning("⚠️ JSON was truncated, only commands extracted")
    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"❌ JSON parse error: {e}")
        logger.error(f"❌ Raw content:\n{cleaned_content}")
        raise ValueError(f"Invalid JSON from AI: {e}")
    
    commands = []
    for cmd in data.get("commands", []):
        if isinstance(cmd, str):
            # AI returned plain strings like "A = (0, 0)"
            commands.append(GeoCommand(command=cmd, label="", description=""))
        elif isinstance(cmd, dict):
            # AI returned objects like {command: "...", label: "..."}
            commands.append(GeoCommand(
                command=cmd.get("command", ""),
                label=cmd.get("label", ""),
                description=cmd.get("description", "")
            ))
        else:
            logger.warning(f"⚠️ Unknown command format: {type(cmd)}")
    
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
async def _call_google_ai_direct(image_base64: str, image_type: str, lang_instruction: str, system_prompt: Optional[str] = None) -> AsyncGenerator[str, None]:
    logger.info(f"🚀 Using DIRECT Google AI API: {GOOGLE_AI_MODEL}")
    yield format_sse("status", {"message": f"Sending to {GOOGLE_AI_MODEL} (Direct)..."})
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT
    
    request_body = {
        "system_instruction": {
            "parts": [
                {"text": prompt_to_use + "\n\n" + lang_instruction}
            ]
        },
        "contents": [{
            "role": "user",
            "parts": [
                {"text": "Analyze geometric image. Return JSON."},
                {"inline_data": {"mime_type": image_type, "data": image_base64}}
            ]
        }],
        "generationConfig": {
            "temperature": 0.1, 
            "maxOutputTokens": 8192,
            "responseMimeType": "application/json"
        }
    }
    
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{GOOGLE_AI_DIRECT_URL}?key={GOOGLE_AI_API_KEY}",
                headers={"Content-Type": "application/json"},
                json=request_body
            )
            
            if response.status_code != 200:
                error_detail = response.text
                try:
                    error_detail = json.dumps(response.json(), indent=2)
                except:
                    pass
                error_msg = f"Google AI Error ({response.status_code}): {error_detail}"
                logger.error(error_msg)
                yield format_sse("error", {"message": error_msg})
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


async def _call_cloudflare_gateway(image_base64: str, image_type: str, lang_instruction: str, system_prompt: Optional[str] = None) -> AsyncGenerator[str, None]:
    logger.info(f"☁️ Using Cloudflare AI Gateway: {CF_MODEL}")
    yield format_sse("status", {"message": f"Sending to {CF_MODEL} (Cloudflare)..."})
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT
    
    messages = [
        {"role": "system", "content": prompt_to_use + "\n\n" + lang_instruction},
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


# ============================================
# 带结果收集的流式 API（用于缓存）
# ============================================
async def _call_google_ai_direct_with_collect(
    image_base64: str, 
    image_type: str, 
    lang_instruction: str, 
    system_prompt: Optional[str],
    user_prompt: Optional[str],
    collected_result: dict
) -> AsyncGenerator[str, None]:
    """调用 Google AI 并收集结果用于缓存"""
    logger.info(f"🚀 Using DIRECT Google AI API: {GOOGLE_AI_MODEL}")
    yield format_sse("status", {"message": f"Sending to {GOOGLE_AI_MODEL} (Direct)..."})
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT
    user_message = user_prompt if user_prompt else "Analyze geometric image. Return JSON."
    
    request_body = {
    # 1. 专门的 system_instruction 字段
    # 这对应了我们刚才讨论的 "Role" 和 "Task" 定义
    "system_instruction": {
        "parts": [
            {"text": prompt_to_use + "\n\n" + lang_instruction}
        ]
    },
    
    # 2. contents 只放用户当前的操作（图片 + 简短指令）
    "contents": [{
        "role": "user",
        "parts": [
            {"text": user_message}, # 例如 "Analyze this image"
            {"inline_data": {"mime_type": image_type, "data": image_base64}}
        ]
    }],
    
    # 3. 生成配置
    "generationConfig": {
        "temperature": 0.1, 
        "maxOutputTokens": 8192,
        "responseMimeType": "application/json" # 【可选】Gemini 1.5 Pro 支持强制 JSON 模式
    }
}
    
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{GOOGLE_AI_DIRECT_URL}?key={GOOGLE_AI_API_KEY}",
                headers={"Content-Type": "application/json"},
                json=request_body
            )
            
            if response.status_code != 200:
                error_detail = response.text
                try:
                    error_detail = json.dumps(response.json(), indent=2)
                except:
                    pass
                error_msg = f"Google AI Error ({response.status_code}): {error_detail}"
                logger.error(error_msg)
                yield format_sse("error", {"message": error_msg})
                return
            

            
            result = response.json()
            candidates = result.get("candidates", [])
            if not candidates:
                yield format_sse("error", {"message": "No response from AI"})
                return
            
            content = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")
            async for event in _process_ai_response_with_collect(content, collected_result):
                yield event
                
    except httpx.TimeoutException:
        yield format_sse("error", {"message": "AI Analysis Timed Out"})
    except Exception as e:
        yield format_sse("error", {"message": f"Server Error: {str(e)}"})


async def _call_cloudflare_gateway_with_collect(
    image_base64: str, 
    image_type: str, 
    lang_instruction: str, 
    system_prompt: Optional[str],
    user_prompt: Optional[str],
    collected_result: dict
) -> AsyncGenerator[str, None]:
    """调用 Cloudflare Gateway 并收集结果用于缓存"""
    logger.info(f"☁️ Using Cloudflare AI Gateway: {CF_MODEL}")
    yield format_sse("status", {"message": f"Sending to {CF_MODEL} (Cloudflare)..."})
    
    prompt_to_use = system_prompt if system_prompt else GEOGEBRA_SYSTEM_PROMPT
    user_message = user_prompt if user_prompt else "Analyze geometric image. Return JSON."
    
    messages = [
        {"role": "system", "content": prompt_to_use + "\n\n" + lang_instruction},
        {"role": "user", "content": [
            {"type": "text", "text": user_message},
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
            async for event in _process_ai_response_with_collect(content, collected_result):
                yield event
                
    except httpx.TimeoutException:
        yield format_sse("error", {"message": "AI Analysis Timed Out"})
    except Exception as e:
        yield format_sse("error", {"message": f"Server Error: {str(e)}"})


async def _process_ai_response_with_collect(content: str, collected_result: dict) -> AsyncGenerator[str, None]:
    """处理 AI 响应并收集结果"""
    if not content:
        yield format_sse("error", {"message": "AI returned empty response"})
        return

    yield format_sse("status", {"message": "Parsing geometry logic..."})
    
    # Emit raw content for debugging
    yield format_sse("debug_raw", {"content": content})

    try:
        cleaned_content = content
        if "```json" in content:
            cleaned_content = content.split("```json")[1].split("```")[0]
        elif "```" in content:
            cleaned_content = content.split("```")[1]
        
        data = json.loads(cleaned_content.strip())

        # 收集结果
        collected_result["summary"] = data.get("summary", "")
        collected_result["thoughts"] = data.get("thoughts", [])
        collected_result["viewport"] = data.get("viewport")

        if data.get("summary"):
            yield format_sse("status", {"message": data["summary"]})
        
        for thought in data.get("thoughts", []):
            yield format_sse("thought", {"content": thought})
            await asyncio.sleep(0.1)
        
        # 发送 viewport (如果有)
        if data.get("viewport"):
            yield format_sse("viewport", data["viewport"])
        
        commands = data.get("commands", [])
        for cmd in commands:
            cmd_data = {
                "command": cmd.get("command", ""),
                "label": cmd.get("label", ""),
                "description": cmd.get("description", "")
            }
            collected_result["commands"].append(cmd_data)
            yield format_sse("command", cmd_data)
            await asyncio.sleep(0.1)
        
        # yield format_sse("done", {"count": len(commands)}) -> Moved to analyze_image_stream
        
    except json.JSONDecodeError:
        yield format_sse("error", {"message": "Invalid JSON from AI"})

