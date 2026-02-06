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
            from services.image_cache import image_cache_service, ImageHasher, MatchLevel
            import json
            from tasks.models import TaskResult
            
            # 计算图像哈希
            hashes = ImageHasher.compute_hashes(image_data)
            await task_queue.update_task(task_id, progress=15)
            
            # 检查缓存
            cached_entry, match_level = await image_cache_service.find_match(hashes)
            
            if cached_entry and match_level in [MatchLevel.EXACT, MatchLevel.HIGH]:
                # 缓存命中，直接返回
                logger.info(f"🚀 Cache hit for task {task_id}: {match_level}")
                result = TaskResult.model_validate_json(cached_entry.ai_result)
                # 添加缓存来源标记
                await task_queue.update_task(
                    task_id,
                    status=TaskStatus.COMPLETED,
                    progress=100,
                    result=result,
                    cache_hit=True,
                    cache_id=cached_entry.id
                )
                logger.success(f"✅ Task completed (from cache): {task_id}")
                return
            
            # 缓存未命中，调用 AI
            result = await call_ai_for_task(
                image_data=image_data,
                locale=task.locale,
                on_progress=lambda p: task_queue.update_task(task_id, progress=min(15 + int(p * 0.80), 95))
            )
            
            # 保存到缓存
            cache_id = await image_cache_service.save_to_cache(hashes, result)
            
            await task_queue.update_task(
                task_id,
                status=TaskStatus.COMPLETED,
                progress=100,
                result=result,
                cache_hit=False,
                cache_id=cache_id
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
