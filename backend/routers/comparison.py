
from fastapi import APIRouter, UploadFile, File, HTTPException
from services.image_comparison import compare_shapes
from app.logger import logger

router = APIRouter(
    prefix="/compare",
    tags=["comparison"]
)

@router.post("/shapes")
async def compare_image_shapes(
    file1: UploadFile = File(...),
    file2: UploadFile = File(...),
    threshold: float = 0.1
):
    """
    Compare the shape similarity of two uploaded images.
    Returns a similarity score (lower is better, 0 is identical).
    """
    if not file1 or not file2:
        raise HTTPException(status_code=400, detail="Both files must be provided")
        
    try:
        content1 = await file1.read()
        content2 = await file2.read()
        
        is_similar, score = compare_shapes(content1, content2, threshold)
        
        logger.info(f"Shape comparison: {file1.filename} vs {file2.filename} -> Score: {score}, Similar: {is_similar}")
        
        return {
            "score": score,
            "is_similar": is_similar,
            "threshold_used": threshold
        }
        
    except Exception as e:
        logger.error(f"Error in comparison endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))
