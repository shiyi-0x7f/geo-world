"""
任务队列路由 - /v1/tasks
"""
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from tasks.queue import task_queue
from tasks.models import TaskStatus
from app.logger import logger

router = APIRouter(prefix="/v1/tasks", tags=["Tasks"])


@router.post("")
async def create_task(
    file: UploadFile = File(...),
    mode: str = Form("standard"),
    locale: str = Form("en")
):
    """创建分析任务"""
    logger.info(f"📥 [Task] Creating task: file={file.filename}, mode={mode}, locale={locale}")
    contents = await file.read()
    
    task = await task_queue.create_task(
        image_data=contents,
        locale=locale,
        mode=mode
    )
    
    return {
        "taskId": task.id,
        "status": task.status if isinstance(task.status, str) else task.status.value,
        "createdAt": task.created_at.isoformat()
    }


@router.get("/{task_id}")
async def get_task_status(task_id: str):
    """查询任务状态"""
    task = await task_queue.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    
    return {
        "taskId": task.id,
        "status": task.status.value if hasattr(task.status, 'value') else task.status,
        "progress": task.progress,
        "result": task.result.model_dump() if task.result else None,
        "error": task.error_message,
        "createdAt": task.created_at.isoformat(),
        "updatedAt": task.updated_at.isoformat()
    }


@router.delete("/{task_id}")
async def delete_task(task_id: str):
    """删除/取消任务"""
    task = await task_queue.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    
    if task.status == TaskStatus.PROCESSING:
        await task_queue.update_task(task_id, status=TaskStatus.CANCELLED)
    
    await task_queue.delete_task(task_id)
    logger.info(f"🗑️ Task deleted: {task_id}")
    
    return {"success": True, "taskId": task_id}


@router.get("")
async def list_tasks(limit: int = 50):
    """列出所有任务"""
    tasks = await task_queue.list_tasks(limit=limit)
    
    return {
        "tasks": [
            {
                "taskId": t.id,
                "status": t.status.value if hasattr(t.status, 'value') else t.status,
                "progress": t.progress,
                "createdAt": t.created_at.isoformat()
            }
            for t in tasks
        ],
        "total": len(tasks)
    }
