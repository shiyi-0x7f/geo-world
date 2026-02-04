"""
GeoWorld AI Backend - 主入口
"""
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from tasks.queue import task_queue
from tasks.worker import task_worker
from routers import analyze, tasks
from app.logger import logger


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("🚀 GeoGebra AI Backend starting up...")
    
    # 连接 Redis
    await task_queue.connect()
    
    # 启动后台 Worker
    worker_task = asyncio.create_task(task_worker.start())
    
    logger.info("✅ Server ready to accept connections")
    yield
    
    # Shutdown
    logger.info("👋 GeoGebra AI Backend shutting down...")
    await task_worker.stop()
    worker_task.cancel()
    await task_queue.disconnect()


app = FastAPI(
    title="GeoGebra + AI Backend",
    version="2.0.0",
    lifespan=lifespan
)

# CORS Setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
app.include_router(analyze.router)
app.include_router(tasks.router)


@app.get("/")
def read_root():
    return {"message": "GeoGebra AI Backend is running", "version": "2.0.0"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
