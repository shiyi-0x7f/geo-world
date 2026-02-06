"""
图像缓存数据模型 - SQLite 存储
"""
import aiosqlite
import os
from datetime import datetime
from typing import Optional, List
from dataclasses import dataclass
from app.logger import logger

# 数据库路径
DB_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "image_cache.db")


@dataclass
class CacheEntry:
    """缓存条目"""
    id: str
    md5_hash: str
    phash: str
    dhash: str
    ai_result: str  # JSON string
    created_at: str
    hit_count: int
    match_level: Optional[str] = None  # 运行时填充


class ImageCacheDB:
    """图像缓存数据库管理"""
    
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._ensure_dir()
    
    def _ensure_dir(self):
        """确保数据目录存在"""
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
    
    async def init_db(self):
        """初始化数据库表"""
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("""
                CREATE TABLE IF NOT EXISTS image_cache (
                    id TEXT PRIMARY KEY,
                    md5_hash TEXT NOT NULL,
                    phash TEXT NOT NULL,
                    dhash TEXT NOT NULL,
                    ai_result TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    hit_count INTEGER DEFAULT 0,
                    UNIQUE(md5_hash)
                )
            """)
            # 创建索引以加速哈希查询
            await db.execute("CREATE INDEX IF NOT EXISTS idx_md5 ON image_cache(md5_hash)")
            await db.execute("CREATE INDEX IF NOT EXISTS idx_phash ON image_cache(phash)")
            await db.commit()
            logger.info("📦 Image cache database initialized")
    
    async def insert(self, entry: CacheEntry) -> bool:
        """插入新缓存条目"""
        try:
            async with aiosqlite.connect(self.db_path) as db:
                await db.execute("""
                    INSERT INTO image_cache (id, md5_hash, phash, dhash, ai_result, created_at, hit_count)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (entry.id, entry.md5_hash, entry.phash, entry.dhash, 
                      entry.ai_result, entry.created_at, entry.hit_count))
                await db.commit()
                return True
        except aiosqlite.IntegrityError:
            logger.warning(f"Cache entry already exists: {entry.md5_hash}")
            return False
    
    async def find_by_md5(self, md5_hash: str) -> Optional[CacheEntry]:
        """通过 MD5 精确查找"""
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                "SELECT * FROM image_cache WHERE md5_hash = ?", (md5_hash,)
            ) as cursor:
                row = await cursor.fetchone()
                if row:
                    return CacheEntry(**dict(row))
        return None
    
    async def find_all(self) -> List[CacheEntry]:
        """获取所有缓存条目（用于哈希比对）"""
        entries = []
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute("SELECT * FROM image_cache") as cursor:
                async for row in cursor:
                    entries.append(CacheEntry(**dict(row)))
        return entries
    
    async def increment_hit(self, entry_id: str):
        """增加命中计数"""
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                "UPDATE image_cache SET hit_count = hit_count + 1 WHERE id = ?", 
                (entry_id,)
            )
            await db.commit()
    
    async def delete(self, entry_id: str) -> bool:
        """删除缓存条目"""
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute("DELETE FROM image_cache WHERE id = ?", (entry_id,))
            await db.commit()
            return cursor.rowcount > 0
    
    async def clear_all(self) -> int:
        """清空所有缓存"""
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute("DELETE FROM image_cache")
            await db.commit()
            return cursor.rowcount
    
    async def get_stats(self) -> dict:
        """获取缓存统计"""
        async with aiosqlite.connect(self.db_path) as db:
            async with db.execute("SELECT COUNT(*), SUM(hit_count) FROM image_cache") as cursor:
                row = await cursor.fetchone()
                return {
                    "total_entries": row[0] or 0,
                    "total_hits": row[1] or 0
                }
