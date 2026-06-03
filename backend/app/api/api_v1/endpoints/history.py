from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Optional
from datetime import datetime, date, timedelta
from pydantic import BaseModel

from app.db.session import get_db, SessionLocal
from app.schemas.history import RecognitionHistory, RecognitionStats
from app.api.deps import get_current_user
from app.services.ai_service import ai_service
from app.services.cloudinary_service import upload_video_base64

class RecognitionHistorySaveRequest(BaseModel):
    words: List[str]
    lang: str = "vi"
    video_base64: Optional[str] = None
    confidence: float = 1.0

router = APIRouter()

@router.get("/", response_model=List[RecognitionHistory])
def read_history(
    type: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 20,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    query = "SELECT * FROM recognition_history WHERE user_id = :user_id"
    params = {"user_id": current_user['user_id']}
    
    if type and type != "All":
        query += " AND type = :type"
        params["type"] = type.upper()
    
    if search:
        query += " AND recognized_text LIKE :search"
        params["search"] = f"%{search}%"
        
    query += " ORDER BY created_at DESC LIMIT :limit OFFSET :skip"
    params["limit"] = limit
    params["skip"] = skip
    
    result = db.execute(text(query), params).mappings().all()
    return result

@router.get("/stats", response_model=RecognitionStats)
def read_history_stats(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    today = date.today()
    yesterday = today - timedelta(days=1)
    user_id = current_user['user_id']
    
    # Translations today
    today_query = "SELECT COUNT(*) as count, AVG(confidence) as avg_conf FROM recognition_history WHERE user_id = :u AND DATE(created_at) = :d"
    today_result = db.execute(text(today_query), {"u": user_id, "d": today}).mappings().first()
    
    # Translations yesterday
    yesterday_query = "SELECT COUNT(*) as count FROM recognition_history WHERE user_id = :u AND DATE(created_at) = :d"
    yesterday_row = db.execute(text(yesterday_query), {"u": user_id, "d": yesterday}).mappings().first()
    yesterday_count = yesterday_row["count"] if yesterday_row else 0
    
    today_count = today_result["count"] or 0
    avg_conf = (today_result["avg_conf"] or 0.0) * 100
    increase = today_count - yesterday_count
    
    return {
        "today_count": today_count,
        "avg_confidence": round(avg_conf, 1),
        "increase_from_yesterday": increase
    }

@router.patch("/{history_id}/bookmark")
def toggle_bookmark(history_id: int, db: Session = Depends(get_db)):
    # Get current status
    item = db.execute(text("SELECT is_bookmarked FROM recognition_history WHERE history_id = :id"), {"id": history_id}).mappings().first()
    if not item:
        raise HTTPException(status_code=404, detail="History item not found")
    
    new_status = not item["is_bookmarked"]
    db.execute(
        text("UPDATE recognition_history SET is_bookmarked = :s WHERE history_id = :id"),
        {"s": new_status, "id": history_id}
    )
    db.commit()
    return {"status": "success", "is_bookmarked": new_status}

@router.delete("/{history_id}")
def delete_history_item(history_id: int, db: Session = Depends(get_db)):
    db.execute(text("DELETE FROM recognition_history WHERE history_id = :id"), {"id": history_id})
    db.commit()
    return {"status": "success"}

def upload_and_update_video(history_id: int, video_base64: str):
    db = SessionLocal()
    try:
        video_url = upload_video_base64(video_base64)
        thumbnail = "https://images.unsplash.com/photo-1516321497487-e288fb19713f"
        if video_url:
            if "cloudinary.com" in video_url:
                thumbnail = video_url.rsplit(".", 1)[0] + ".jpg"
            else:
                thumbnail = "https://images.unsplash.com/photo-1516321497487-e288fb19713f"
        db.execute(
            text("UPDATE recognition_history SET video_url = :v, thumbnail = :thumb WHERE history_id = :id"),
            {"v": video_url, "thumb": thumbnail, "id": history_id}
        )
        db.commit()
    except Exception as e:
        print(f"Error in background video upload: {e}")
    finally:
        db.close()

@router.post("/", response_model=RecognitionHistory)
async def save_history_item(
    req: RecognitionHistorySaveRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    # 1. Translate the list of words into a full sentence
    if not req.words:
        return {
            "history_id": 0,
            "user_id": current_user['user_id'],
            "recognized_text": "",
            "confidence": 0.0,
            "type": "VIDEO",
            "thumbnail": "",
            "video_url": "",
            "is_bookmarked": False,
            "created_at": datetime.utcnow()
        }
    translated_text = await ai_service.translate_gloss(req.words, target_lang=req.lang)

    # 2. Save initial record to database
    query = """
        INSERT INTO recognition_history (user_id, recognized_text, confidence, type, thumbnail, video_url)
        VALUES (:u, :t, :c, 'VIDEO', :thumb, :v)
    """
    initial_thumbnail = "https://images.unsplash.com/photo-1516321497487-e288fb19713f"
    initial_video_url = ""
    
    db.execute(text(query), {
        "u": current_user['user_id'],
        "t": translated_text,
        "c": req.confidence,
        "thumb": initial_thumbnail,
        "v": initial_video_url
    })
    db.commit()

    # Get the last inserted item to return
    last_item = db.execute(
        text("SELECT * FROM recognition_history WHERE user_id = :u ORDER BY created_at DESC LIMIT 1"),
        {"u": current_user['user_id']}
    ).mappings().first()

    # 3. Schedule the video upload in the background if base64 is provided
    if req.video_base64 and last_item:
        background_tasks.add_task(
            upload_and_update_video,
            history_id=last_item["history_id"],
            video_base64=req.video_base64
        )
        
    return last_item
