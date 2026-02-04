"""
后台任务处理器 Worker
"""
import asyncio
from typing import Optional
from tasks.queue import task_queue
from tasks.models import TaskStatus
from app.logger import logger


class TaskWorker:
    """后台任务处理器"""
    
    def __init__(self):
        self._running = False
        self._current_task: Optional[asyncio.Task] = None
    
    async def start(self):
        self._running = True
        logger.info("🔧 Task worker started, waiting for tasks...")
        
        while self._running:
            try:
                task_id = await task_queue.get_next_pending()
                if task_id:
                    await self._process_task(task_id)
            except Exception as e:
                logger.error(f"💥 Worker error: {e}")
                await asyncio.sleep(1)
    
    async def stop(self):
        self._running = False
        if self._current_task:
            self._current_task.cancel()
        logger.info("🛑 Task worker stopped")
    
    async def _process_task(self, task_id: str):
        task = await task_queue.get_task(task_id)
        if not task:
            logger.warning(f"⚠️ Task not found: {task_id}")
            return
        
        if task.status == TaskStatus.CANCELLED:
            logger.info(f"⏭️ Skipping cancelled task: {task_id}")
            return
        
        logger.info(f"▶️ Processing task: {task_id}")
        await task_queue.update_task(task_id, status=TaskStatus.PROCESSING, progress=5)
        
        try:
            image_data = await task_queue.get_task_image(task_id)
            if not image_data:
                raise ValueError("Image data not found")
            
            await task_queue.update_task(task_id, progress=10)
            
            # 延迟导入避免循环依赖
            from services.ai_service import call_ai_for_task
            
            result = await call_ai_for_task(
                image_data=image_data,
                locale=task.locale,
                on_progress=lambda p: task_queue.update_task(task_id, progress=min(10 + int(p * 0.85), 95))
            )
            
            await task_queue.update_task(
                task_id,
                status=TaskStatus.COMPLETED,
                progress=100,
                result=result
            )
            logger.success(f"✅ Task completed: {task_id}")
            
        except asyncio.CancelledError:
            logger.warning(f"⚠️ Task cancelled: {task_id}")
            await task_queue.update_task(task_id, status=TaskStatus.CANCELLED)
        except Exception as e:
            logger.error(f"❌ Task failed: {task_id} - {e}")
            await task_queue.update_task(
                task_id,
                status=TaskStatus.FAILED,
                error_message=str(e)
            )


task_worker = TaskWorker()
