
import cv2
import numpy as np
from app.logger import logger


def compare_shapes(image_bytes_1: bytes, image_bytes_2: bytes, threshold: float = 0.1) -> tuple[bool, float]:
    """
    Compare the shape similarity of several images.
    
    Args:
        image_bytes_1: Bytes of the first image.
        image_bytes_2: Bytes of the second image.
        threshold: The threshold for similarity score. Lower is better. 
                   If score < threshold, returns True.
                   
    Returns:
        tuple: (is_similar: bool, score: float)
               is_similar is True if score < threshold.
               score is the Hu-Moments distance (lower means more similar).
    """
    logger.info(f"⚖️ Starting shape comparison: img1={len(image_bytes_1)} bytes, img2={len(image_bytes_2)} bytes, threshold={threshold}")
    
    try:
        # Preprocess images
        logger.debug("🔍 Extracting contours from image 1...")
        contours_1 = _get_largest_contour(image_bytes_1)
        
        logger.debug("🔍 Extracting contours from image 2...")
        contours_2 = _get_largest_contour(image_bytes_2)
        
        if contours_1 is None or contours_2 is None:
            logger.warning("⚠️ Could not find contours in one or both images")
            return False, float('inf')
        
        logger.debug(f"📐 Contour points: img1={len(contours_1)}, img2={len(contours_2)}")
            
        # Compare shapes using Hu Moments
        # methods: CV_CONTOURS_MATCH_I1, I2, I3. I1 is standard.
        score = cv2.matchShapes(contours_1, contours_2, cv2.CONTOURS_MATCH_I1, 0.0)
        
        is_similar = score < threshold
        result_emoji = "✅" if is_similar else "❌"
        logger.info(f"{result_emoji} Shape comparison complete: score={score:.6f}, threshold={threshold}, is_similar={is_similar}")
        
        return is_similar, score
        
    except Exception as e:
        logger.error(f"💥 Error comparing shapes: {e}")
        return False, float('inf')

def _get_largest_contour(image_bytes: bytes):
    """
    Helper to load image from bytes, convert to grayscale, threshold, and find largest contour.
    """
    # Convert bytes to numpy array
    nparr = np.frombuffer(image_bytes, np.uint8)
    
    # Decode image
    img = cv2.imdecode(nparr, cv2.IMREAD_GRAYSCALE)
    if img is None:
        logger.warning("⚠️ Failed to decode image")
        return None
    
    logger.debug(f"📷 Image decoded: {img.shape[1]}x{img.shape[0]}")
    
    # Thresholding
    # Using simple binary threshold. Otsu's binarization is often more robust.
    _, thresh = cv2.threshold(img, 127, 255, cv2.THRESH_BINARY)
    
    # Find contours
    # RETR_EXTERNAL: retrieves only the extreme outer contours.
    contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    
    if not contours:
        logger.debug("No contours found in image")
        return None
    
    logger.debug(f"Found {len(contours)} contours")
        
    # valid contours are those with some area
    valid_contours = [c for c in contours if cv2.contourArea(c) > 10]
    
    if not valid_contours:
        logger.debug("No valid contours (area > 10) found")
        return None

    # Return the largest contour by area
    largest_contour = max(valid_contours, key=cv2.contourArea)
    logger.debug(f"Largest contour area: {cv2.contourArea(largest_contour):.0f}")
    return largest_contour

