"""
SSE 流式分析路由 - /v1/analyze
统一的分析接口，支持开发模式下的 prompt 自定义
"""
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from services.ai_service import analyze_image_stream
from app.config import IS_DEV
from app.logger import logger

router = APIRouter(prefix="/v1", tags=["Analyze"])


@router.post("/analyze")
async def analyze_image(
    file: UploadFile = File(...),
    mode: str = Form("standard"),
    locale: str = Form("en"),
    prompt_override: Optional[str] = Form(None),
    user_prompt: Optional[str] = Form(None),
    api_mode: Optional[str] = Form(None)
):
    """
    分析图片并通过 SSE 流式返回 GeoGebra 命令。
    
    Args:
        file: 上传的图片文件
        mode: 分析模式 (standard/detailed)
        locale: 语言 (en/zh)
        prompt_override: [仅开发模式] 自定义 system prompt
        user_prompt: [仅开发模式] 自定义 user prompt
        api_mode: [仅开发模式] 指定 API 模式 (direct/gateway)，覆盖配置
    """
    # 生产环境忽略 prompt_override, user_prompt 和 api_mode
    effective_system_prompt = prompt_override if IS_DEV and prompt_override else None
    effective_user_prompt = user_prompt if IS_DEV and user_prompt else None
    effective_api_mode = api_mode if IS_DEV and api_mode else None
    
    logger.info(f"📥 [SSE] Received analyze request: file={file.filename}, mode={mode}, locale={locale}, custom_system={bool(effective_system_prompt)}, custom_user={bool(effective_user_prompt)}, api_mode={effective_api_mode or 'config'}")
    contents = await file.read()
    logger.debug(f"📊 File size: {len(contents)} bytes, content_type: {file.content_type}")
    
    return StreamingResponse(
        analyze_image_stream(contents, mode, locale, effective_system_prompt, effective_user_prompt, effective_api_mode),
        media_type="text/event-stream"
    )
