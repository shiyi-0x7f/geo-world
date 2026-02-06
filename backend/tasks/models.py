"""
任务数据模型与状态机定义
"""
from enum import Enum
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime


class TaskStatus(str, Enum):
    """任务状态枚举 - 状态机的核心"""
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class GeoCommand(BaseModel):
    """GeoGebra 命令"""
    command: str
    label: str = ""
    description: str = ""


class Viewport(BaseModel):
    """GeoGebra坐标系视口"""
    xmin: float
    xmax: float
    ymin: float
    ymax: float


class TaskResult(BaseModel):
    """任务执行结果"""
    summary: str = ""
    thoughts: List[str] = []
    commands: List[GeoCommand] = []
    viewport: Optional[Viewport] = None


class TaskCreate(BaseModel):
    """创建任务的请求体"""
    locale: str = "en"
    mode: str = "standard"


class TaskResponse(BaseModel):
    """任务状态响应"""
    task_id: str
    status: TaskStatus
    progress: int = 0
    error_message: Optional[str] = None
    result: Optional[TaskResult] = None
    created_at: str
    updated_at: str
    cache_hit: bool = False
    cache_id: Optional[str] = None


class Task(BaseModel):
    """完整任务模型"""
    id: str
    status: TaskStatus = TaskStatus.PENDING
    created_at: datetime
    updated_at: datetime
    progress: int = 0
    error_message: Optional[str] = None
    result: Optional[TaskResult] = None
    locale: str = "en"
    mode: str = "standard"
    image_key: Optional[str] = None
    cache_hit: bool = False
    cache_id: Optional[str] = None
    
    def to_response(self) -> TaskResponse:
        return TaskResponse(
            task_id=self.id,
            status=self.status,
            progress=self.progress,
            error_message=self.error_message,
            result=self.result,
            created_at=self.created_at.isoformat(),
            updated_at=self.updated_at.isoformat(),
            cache_hit=self.cache_hit,
            cache_id=self.cache_id
        )
    
    class Config:
        use_enum_values = True
