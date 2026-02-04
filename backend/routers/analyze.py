"""
SSE 流式分析路由 - /v1/analyze
"""
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from services.ai_service import analyze_image_stream
from app.logger import logger

router = APIRouter(prefix="/v1", tags=["Analyze"])


@router.post("/analyze")
async def analyze_image(
    file: UploadFile = File(...),
    mode: str = Form("standard"),
    locale: str = Form("en")
):
    """
    [Legacy] 分析图片并通过 SSE 流式返回 GeoGebra 命令。
    """
    logger.info(f"📥 [SSE] Received analyze request: file={file.filename}, mode={mode}, locale={locale}")
    contents = await file.read()
    logger.debug(f"📊 File size: {len(contents)} bytes, content_type: {file.content_type}")
    
    return StreamingResponse(
        analyze_image_stream(contents, mode, locale),
        media_type="text/event-stream"
    )
