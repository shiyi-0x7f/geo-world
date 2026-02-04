"""
基于 Redis 的任务队列管理器
"""
import uuid
from datetime import datetime
from typing import Optional, List
import redis.asyncio as redis
from tasks.models import Task, TaskStatus
from app.logger import logger
from app.config import REDIS_URL


class TaskQueue:
    """Redis 任务队列管理器"""
    
    TASK_PREFIX = "geoworld:task:"
    IMAGE_PREFIX = "geoworld:image:"
    PENDING_QUEUE = "geoworld:pending"
    
    def __init__(self):
        self._redis: Optional[redis.Redis] = None
    
    async def connect(self):
        if not self._redis:
            self._redis = redis.from_url(REDIS_URL, decode_responses=True)
            logger.info(f"📡 Connected to Redis: {REDIS_URL}")
    
    async def disconnect(self):
        if self._redis:
            await self._redis.close()
            self._redis = None
            logger.info("📡 Disconnected from Redis")
    
    async def create_task(
        self, 
        image_data: bytes, 
        locale: str = "en", 
        mode: str = "standard"
    ) -> Task:
        task_id = str(uuid.uuid4())[:8]
        now = datetime.now()
        
        task = Task(
            id=task_id,
            status=TaskStatus.PENDING,
            created_at=now,
            updated_at=now,
            locale=locale,
            mode=mode,
            image_key=f"{self.IMAGE_PREFIX}{task_id}"
        )
        
        # 存储图片数据
        redis_binary = redis.from_url(REDIS_URL, decode_responses=False)
        await redis_binary.set(task.image_key, image_data, ex=3600)
        await redis_binary.close()
        
        # 存储任务信息
        await self._redis.set(
            f"{self.TASK_PREFIX}{task_id}",
            task.model_dump_json(),
            ex=3600
        )
        
        await self._redis.lpush(self.PENDING_QUEUE, task_id)
        logger.info(f"✨ Task created: {task_id}")
        return task
    
    async def get_task(self, task_id: str) -> Optional[Task]:
        data = await self._redis.get(f"{self.TASK_PREFIX}{task_id}")
        if data:
            return Task.model_validate_json(data)
        return None
    
    async def get_task_image(self, task_id: str) -> Optional[bytes]:
        task = await self.get_task(task_id)
        if task and task.image_key:
            redis_binary = redis.from_url(REDIS_URL, decode_responses=False)
            image_data = await redis_binary.get(task.image_key)
            await redis_binary.close()
            return image_data
        return None
    
    async def update_task(self, task_id: str, **updates) -> Optional[Task]:
        task = await self.get_task(task_id)
        if not task:
            return None
        
        for key, value in updates.items():
            if hasattr(task, key):
                setattr(task, key, value)
        task.updated_at = datetime.now()
        
        await self._redis.set(
            f"{self.TASK_PREFIX}{task_id}",
            task.model_dump_json(),
            ex=3600
        )
        logger.debug(f"📝 Task updated: {task_id} -> {updates.keys()}")
        return task
    
    async def delete_task(self, task_id: str) -> bool:
        task = await self.get_task(task_id)
        if not task:
            return False
        
        if task.image_key:
            redis_binary = redis.from_url(REDIS_URL, decode_responses=False)
            await redis_binary.delete(task.image_key)
            await redis_binary.close()
        
        await self._redis.delete(f"{self.TASK_PREFIX}{task_id}")
        await self._redis.lrem(self.PENDING_QUEUE, 0, task_id)
        logger.info(f"🗑️ Task deleted: {task_id}")
        return True
    
    async def get_next_pending(self) -> Optional[str]:
        result = await self._redis.brpop(self.PENDING_QUEUE, timeout=1)
        if result:
            return result[1]
        return None
    
    async def list_tasks(self, limit: int = 50) -> List[Task]:
        tasks = []
        cursor = 0
        
        while True:
            cursor, keys = await self._redis.scan(
                cursor=cursor, 
                match=f"{self.TASK_PREFIX}*", 
                count=100
            )
            
            for key in keys:
                data = await self._redis.get(key)
                if data:
                    try:
                        tasks.append(Task.model_validate_json(data))
                    except Exception:
                        pass
            
            if cursor == 0 or len(tasks) >= limit:
                break
        
        tasks.sort(key=lambda t: t.created_at, reverse=True)
        return tasks[:limit]


task_queue = TaskQueue()
