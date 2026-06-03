from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Optional
from app.db.session import get_db
from app.schemas.lesson import Lesson

router = APIRouter()

from app.api.deps import get_current_user_optional, get_current_user

@router.get("/", response_model=List[Lesson])
def read_lessons(
    category_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user_optional)
):
    user_id = current_user['user_id'] if current_user else -1
    
    # Query to get lessons along with their completion percentage
    # Logic: 100% if category quiz is 100%, else best quiz score for this specific lesson
    query = """
        SELECT l.*, 
               GREATEST(
                   COALESCE((
                       SELECT LEAST(100, COUNT(*) * 20.0)
                       FROM user_progress up_cat 
                       WHERE up_cat.category_id = l.category_id AND up_cat.user_id = :u AND up_cat.type = 'QUIZ'
                   ), 0),
                   COALESCE((
                       SELECT MAX(CASE 
                                   WHEN up_les.type = 'QUIZ' AND up_les.total_questions > 0 
                                   THEN (CAST(up_les.correct_answers AS FLOAT) / up_les.total_questions) * 100 
                                   ELSE 0 
                               END)
                       FROM user_progress up_les 
                       WHERE up_les.lesson_id = l.lesson_id AND up_les.user_id = :u
                   ), 0),
                   COALESCE((
                       SELECT MAX(CASE WHEN up_les.completed = 1 THEN 100 ELSE 0 END)
                       FROM user_progress up_les
                       WHERE up_les.lesson_id = l.lesson_id AND up_les.user_id = :u AND up_les.type = 'LESSON'
                   ), 0)
               ) as completion_percent
        FROM lessons l
    """
    params = {"u": user_id}
    if category_id:
        query += " WHERE l.category_id = :cat_id"
        params["cat_id"] = category_id
    
    result = db.execute(text(query), params).mappings().all()
    return result

@router.get("/search-sequence", response_model=List[Lesson])
def search_sequence(
    text_input: str = Query(..., alias="text"),
    db: Session = Depends(get_db)
):
    """
    Dịch chuỗi văn bản (Anh/Việt) thành danh sách video ký hiệu tương ứng.
    """
    if not text_input:
        return []
        
    # Dictionary dịch từ tiếng Việt sang các từ khóa tiếng Anh trong hệ thống
    vi_to_en = {
        "tôi": "ME", "tao": "ME", "tớ": "ME", "mình": "ME",
        "bạn": "YOU", "mày": "YOU", "cậu": "YOU", "anh": "YOU", "chị": "YOU",
        "chúng ta": "WE", "chúng tôi": "WE", "chúng tớ": "WE", "chúng mình": "WE",
        "bạn bè": "FRIEND", "bạn thân": "FRIEND",
        "xin chào": "HELLO", "chào": "HELLO", "hi": "HELLO",
        "cảm ơn": "THANKYOU", "cám ơn": "THANKYOU", "cảm ơn bạn": "THANKYOU",
        "xin lỗi": "SORRY", "lỗi": "SORRY",
        "vui lòng": "PLEASE", "làm ơn": "PLEASE",
        "lại": "AGAIN", "lặp lại": "AGAIN",
        "có": "YES", "đúng": "YES", "vâng": "YES",
        "không": "NO", "sai": "NO",
        "tốt": "GOOD", "khỏe": "GOOD", "ngon": "GOOD",
        "xấu": "BAD", "tệ": "BAD",
        "ăn": "EAT1", "măm": "EAT1",
        "uống": "DRINK1",
        "muốn": "WANT1", "thích": "WANT1",
        "nước": "WATER",
        "cần": "NEED",
        "giúp": "HELP", "giúp đỡ": "HELP",
        "đi": "GO",
        "đến": "COME", "tới": "COME",
        "ngủ": "SLEEP",
        "xong": "FINISH", "hoàn thành": "FINISH",
        "gì": "WHAT1", "cái gì": "WHAT1",
        "đâu": "WHERE", "ở đâu": "WHERE",
        "tại sao": "WHY", "sao": "WHY", "vì sao": "WHY",
        "ai": "WHO",
        "ốm": "SICK", "bệnh": "SICK", "mệt": "SICK",
        "đau": "HURT", "chấn thương": "HURT",
        "bây giờ": "NOW", "nay": "NOW", "hiện tại": "NOW",
        "thời gian": "TIME", "giờ": "TIME"
    }

    import re
    cleaned_input = text_input.lower().strip()
    words = []
    
    # Tìm các cụm từ ghép trước rồi tới từ đơn
    raw_words = re.findall(r'\b\w+\b', cleaned_input)
    
    i = 0
    while i < len(raw_words):
        if i < len(raw_words) - 1:
            phrase = f"{raw_words[i]} {raw_words[i+1]}"
            if phrase in vi_to_en:
                words.append(vi_to_en[phrase])
                i += 2
                continue
        
        word = raw_words[i]
        if word in vi_to_en:
            words.append(vi_to_en[word])
        else:
            en_word = word.upper()
            if en_word == "EAT": en_word = "EAT1"
            elif en_word == "DRINK": en_word = "DRINK1"
            elif en_word == "WANT": en_word = "WANT1"
            elif en_word == "WHAT": en_word = "WHAT1"
            words.append(en_word)
        i += 1

    words = [w for w in words if w]
    if not words:
        return []

    query_words = set()
    for w in words:
        query_words.add(w)
        if w.endswith("1"):
            query_words.add(w[:-1])
            
    query_words_list = list(query_words)
    placeholders = ", ".join(f":w_{idx}" for idx in range(len(query_words_list)))
    query = f"SELECT * FROM lessons WHERE UPPER(title) IN ({placeholders})"
    params = {f"w_{idx}": word for idx, word in enumerate(query_words_list)}
    
    db_lessons = db.execute(text(query), params).mappings().all()
    
    lessons_map = {}
    for l in db_lessons:
        title_upper = l["title"].upper()
        lessons_map[title_upper] = l

    ordered_result = []
    for word in words:
        matched_lesson = lessons_map.get(word)
        if not matched_lesson and word.endswith("1"):
            matched_lesson = lessons_map.get(word[:-1])
        if matched_lesson:
            lesson_dict = dict(matched_lesson)
            lesson_dict["completion_percent"] = 0.0
            if "description" not in lesson_dict:
                lesson_dict["description"] = None
            if "difficulty" not in lesson_dict or lesson_dict["difficulty"] is None:
                lesson_dict["difficulty"] = "Basic"
            if "category_id" not in lesson_dict or lesson_dict["category_id"] is None:
                lesson_dict["category_id"] = 1
            ordered_result.append(lesson_dict)
            
    return ordered_result

@router.get("/{lesson_id}", response_model=Lesson)
def read_lesson(lesson_id: int, db: Session = Depends(get_db)):
    result = db.execute(
        text("SELECT * FROM lessons WHERE lesson_id = :id"), 
        {"id": lesson_id}
    ).mappings().first()
    
    if not result:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return result

@router.post("/{lesson_id}/complete")
def complete_lesson(
    lesson_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_id = current_user["user_id"]
    
    # 1. Fetch lesson to get category_id
    lesson = db.execute(
        text("SELECT * FROM lessons WHERE lesson_id = :id"),
        {"id": lesson_id}
    ).mappings().first()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
        
    category_id = lesson["category_id"]
    
    # 2. Check if progress already exists
    existing = db.execute(
        text("SELECT * FROM user_progress WHERE user_id = :u AND lesson_id = :l AND type = 'LESSON'"),
        {"u": user_id, "l": lesson_id}
    ).mappings().first()
    
    if not existing:
        db.execute(
            text("""
                INSERT INTO user_progress 
                (user_id, lesson_id, category_id, type, completed, score) 
                VALUES (:u, :l, :cat, 'LESSON', 1, 30.0)
            """),
            {"u": user_id, "l": lesson_id, "cat": category_id}
        )
        
        # Give some XP for completing the lesson! E.g. 30 XP
        db.execute(
            text("UPDATE users SET total_xp = total_xp + 30 WHERE user_id = :u"),
            {"u": user_id}
        )
    else:
        # Just update completion time or completed status
        db.execute(
            text("UPDATE user_progress SET completed = 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = :u AND lesson_id = :l AND type = 'LESSON'"),
            {"u": user_id, "l": lesson_id}
        )
        
    db.commit()
    return {"status": "success", "message": "Lesson progress updated successfully"}

# End of endpoints
