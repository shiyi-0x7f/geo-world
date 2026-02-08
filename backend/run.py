"""
GeoWorld Backend 启动入口
使用: python run.py
"""
import sys
import os

# 添加 backend 目录到 Python 路径
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

if __name__ == "__main__":
    import uvicorn
    
    # 使用 import string 格式以支持 reload
    port = int(os.getenv("PORT", 25678))
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=True)
