"""
调试路由 - Prompt 管理（仅开发模式）
注：分析调试功能已统一到 /v1/analyze 接口（通过 prompt_override 参数）
"""
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from typing import Optional, List
from app.utils.prompt_manager import PromptManager
from app.config import IS_DEV

router = APIRouter(
    prefix="/api/debug",
    tags=["Debug & Prompts"]
)

manager = PromptManager()

class PromptVersion(BaseModel):
    id: str
    name: str
    description: str = ""

class PromptListResponse(BaseModel):
    active: Optional[str]
    versions: List[PromptVersion]

class PromptCreateRequest(BaseModel):
    name: str
    content: str
    user_content: Optional[str] = None
    description: str = ""

class PromptUpdateRequest(BaseModel):
    content: str
    user_content: Optional[str] = None
    name: Optional[str] = None

class SetActiveRequest(BaseModel):
    version_id: str

def check_dev_mode():
    if not IS_DEV:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prompt engineering is disabled in production environment."
        )

@router.get("/prompts", response_model=PromptListResponse)
async def list_prompts():
    """List all available prompt versions."""
    # Allow reading prompts in all modes? Or strict? 
    # Plan said "Development mode editable". Reading might be fine, but let's restrict to keep it clean.
    check_dev_mode() 
    return manager.list_versions()

@router.get("/prompts/{version_id}")
async def get_prompt_content(version_id: str):
    check_dev_mode()
    check_dev_mode()
    data = manager.get_prompt_data(version_id)
    if not data and version_id != "default":
        raise HTTPException(status_code=404, detail="Version not found")
    return data

@router.post("/prompts")
async def create_prompt(request: PromptCreateRequest):
    check_dev_mode()
    try:
        version_id = manager.create_version(
            request.name, 
            request.content, 
            request.description,
            request.user_content
        )
        return {"id": version_id, "message": "Prompt version created"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.put("/prompts/{version_id}")
async def update_prompt(version_id: str, request: PromptUpdateRequest):
    check_dev_mode()
    try:
        manager.update_version(
            version_id, 
            request.content, 
            request.name,
            request.user_content
        )
        return {"message": "Prompt version updated"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/prompts/active")
async def set_active_prompt(request: SetActiveRequest):
    check_dev_mode()
    try:
        manager.set_active_version(request.version_id)
        return {"message": f"Active version set to {request.version_id}"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

# 注：/generate 端点已弃用
# 请使用 POST /v1/analyze 并传入 prompt_override 参数代替
# 该接口同时支持 SSE 流式响应，功能更强大
