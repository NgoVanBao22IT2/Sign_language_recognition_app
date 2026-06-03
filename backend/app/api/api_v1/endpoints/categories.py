from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List
from app.db.session import get_db
from app.schemas.category import Category

from app.api.deps import get_current_user_optional
from typing import Optional

router = APIRouter()

@router.get("/", response_model=List[Category])
def read_categories(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user_optional)
):
    user_id = current_user['user_id'] if current_user else -1
    query = """
        SELECT c.*, 
               COUNT(l.lesson_id) as lesson_count,
               MAX(CASE 
                    WHEN up.type = 'QUIZ' AND up.total_questions > 0 
                    THEN (up.correct_answers / up.total_questions) * 100 
                    ELSE 0 
               END) as completion_percent
        FROM categories c
        LEFT JOIN lessons l ON c.category_id = l.category_id
        LEFT JOIN user_progress up ON c.category_id = up.category_id AND up.user_id = :u
        GROUP BY c.category_id
    """
    result = db.execute(text(query), {"u": user_id}).mappings().all()
    return result
