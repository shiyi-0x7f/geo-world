"""
图像缓存服务 - 多重哈希策略实现
"""
import hashlib
import uuid
import json
from io import BytesIO
from typing import Optional, Tuple
from datetime import datetime

import imagehash
from PIL import Image

from models.image_cache import ImageCacheDB, CacheEntry
from tasks.models import TaskResult
from app.logger import logger


class MatchLevel:
    """匹配级别常量"""
    EXACT = "exact"      # 完全相同 (MD5 匹配)
    HIGH = "high"        # 高度相似 (pHash=0, dHash<=2)
    POSSIBLE = "possible"  # 可能相似 (pHash<=5, dHash<=8)
    NONE = "none"        # 无匹配


class ImageHasher:
    """图像哈希计算器"""
    
    HASH_SIZE = 16  # 使用 16x16 的哈希以获得更高精度
    
    @classmethod
    def compute_hashes(cls, image_bytes: bytes) -> dict:
        """计算多重哈希"""
        logger.debug(f"🔢 Computing hashes for image: {len(image_bytes)} bytes")
        
        # MD5 - 完全匹配
        md5 = hashlib.md5(image_bytes).hexdigest()
        
        # 感知哈希
        img = Image.open(BytesIO(image_bytes))
        phash = str(imagehash.phash(img, hash_size=cls.HASH_SIZE))
        dhash = str(imagehash.dhash(img, hash_size=cls.HASH_SIZE))
        
        logger.info(f"📊 Hashes computed: MD5={md5[:8]}..., pHash={phash[:16]}..., dHash={dhash[:16]}...")
        
        return {
            "md5": md5,
            "phash": phash,
            "dhash": dhash
        }
    
    @classmethod
    def hash_distance(cls, hash1: str, hash2: str) -> int:
        """计算两个哈希之间的汉明距离"""
        h1 = imagehash.hex_to_hash(hash1)
        h2 = imagehash.hex_to_hash(hash2)
        return h1 - h2


class ImageCacheService:
    """图像缓存服务"""
    
    # 阈值配置
    HIGH_PHASH_THRESHOLD = 0    # pHash 完全相同
    HIGH_DHASH_THRESHOLD = 2    # dHash 最多 2 位差异
    POSSIBLE_PHASH_THRESHOLD = 5
    POSSIBLE_DHASH_THRESHOLD = 8
    
    def __init__(self):
        self.db = ImageCacheDB()
    
    async def init(self):
        """初始化数据库"""
        await self.db.init_db()
    
    async def find_match(self, hashes: dict) -> Tuple[Optional[CacheEntry], str]:
        """
        查找匹配的缓存条目
        
        Returns:
            Tuple[Optional[CacheEntry], str]: (缓存条目, 匹配级别)
        """
        logger.info(f"🔎 Searching cache for MD5={hashes['md5'][:8]}...")
        
        # 1. 先尝试 MD5 精确匹配
        exact_match = await self.db.find_by_md5(hashes["md5"])
        if exact_match:
            exact_match.match_level = MatchLevel.EXACT
            await self.db.increment_hit(exact_match.id)
            logger.info(f"🎯 [CACHE HIT] Exact match found: {exact_match.id} (hit_count: {exact_match.hit_count + 1})")
            return exact_match, MatchLevel.EXACT
        
        logger.debug("No exact match, searching by perceptual hash...")
        
        # 2. 遍历所有条目进行感知哈希比对
        all_entries = await self.db.find_all()
        logger.debug(f"📦 Checking against {len(all_entries)} cached entries")
        
        best_match: Optional[CacheEntry] = None
        best_level = MatchLevel.NONE
        
        for entry in all_entries:
            p_dist = ImageHasher.hash_distance(hashes["phash"], entry.phash)
            d_dist = ImageHasher.hash_distance(hashes["dhash"], entry.dhash)
            
            # 高度相似
            if p_dist <= self.HIGH_PHASH_THRESHOLD and d_dist <= self.HIGH_DHASH_THRESHOLD:
                entry.match_level = MatchLevel.HIGH
                await self.db.increment_hit(entry.id)
                logger.info(f"🔥 High similarity match: {entry.id} (p={p_dist}, d={d_dist})")
                return entry, MatchLevel.HIGH
            
            # 可能相似
            if p_dist <= self.POSSIBLE_PHASH_THRESHOLD and d_dist <= self.POSSIBLE_DHASH_THRESHOLD:
                if best_level != MatchLevel.HIGH:
                    best_match = entry
                    best_level = MatchLevel.POSSIBLE
        
        if best_match:
            best_match.match_level = best_level
            logger.info(f"🔍 [CACHE POSSIBLE] Possible match found: {best_match.id}")
            return best_match, best_level
        
        logger.info("❌ [CACHE MISS] No matching cache entry found")
        return None, MatchLevel.NONE
    
    async def save_to_cache(
        self, 
        hashes: dict, 
        ai_result: TaskResult
    ) -> str:
        """保存到缓存"""
        entry_id = str(uuid.uuid4())
        
        entry = CacheEntry(
            id=entry_id,
            md5_hash=hashes["md5"],
            phash=hashes["phash"],
            dhash=hashes["dhash"],
            ai_result=ai_result.model_dump_json(),
            created_at=datetime.now().isoformat(),
            hit_count=0
        )
        
        await self.db.insert(entry)
        logger.info(f"💾 Saved to cache: {entry_id}")
        return entry_id
    
    async def get_statistics(self) -> dict:
        """获取缓存统计信息"""
        stats = await self.db.get_stats()
        logger.debug(f"📈 Cache stats: {stats['total_entries']} entries, {stats['total_hits']} total hits")
        return {
            "total_entries": stats["total_entries"],
            "total_hits": stats["total_hits"],
            "cache_enabled": True
        }
    
    async def delete_entry(self, entry_id: str) -> bool:
        """删除缓存条目"""
        success = await self.db.delete(entry_id)
        if success:
            logger.info(f"🗑️ Cache entry deleted: {entry_id}")
        else:
            logger.warning(f"⚠️ Failed to delete cache entry: {entry_id}")
        return success
    
    async def clear_cache(self) -> int:
        """清空缓存"""
        count = await self.db.clear_all()
        logger.info(f"🗑️ Cleared {count} cache entries")
        return count


# 全局单例
image_cache_service = ImageCacheService()
