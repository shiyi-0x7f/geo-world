"""
缓存管理 API 路由 - /v1/cache
"""
from fastapi import APIRouter, HTTPException
from services.image_cache import image_cache_service
from app.logger import logger

router = APIRouter(prefix="/v1/cache", tags=["Cache"])


@router.get("/stats")
async def get_cache_stats():
    """获取缓存统计信息"""
    stats = await image_cache_service.get_statistics()
    return stats


@router.delete("/{entry_id}")
async def delete_cache_entry(entry_id: str):
    """删除指定缓存条目"""
    success = await image_cache_service.delete_entry(entry_id)
    if not success:
        raise HTTPException(status_code=404, detail="Cache entry not found")
    return {"message": "Cache entry deleted", "id": entry_id}


@router.delete("/")
async def clear_all_cache():
    """清空所有缓存"""
    count = await image_cache_service.clear_cache()
    logger.info(f"🗑️ Cleared all cache: {count} entries")
    return {"message": "Cache cleared", "deleted_count": count}
