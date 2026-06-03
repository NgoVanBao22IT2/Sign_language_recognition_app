from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Any
import random
from datetime import date, timedelta

from app.api import deps
from app.db.session import get_db

router = APIRouter()

@router.get("/generate", response_model=List[Any])
def generate_quiz(
    category_id: int = Query(None),
    count: int = 10,
    db: Session = Depends(get_db)
):
    """
    Fetch quiz questions from the real 'quizzes' table.
    """
    # If category_id is provided, we might want to get the category name first
    category_name = None
    if category_id:
        cat_result = db.execute(text(f"SELECT category_name FROM categories WHERE category_id = {category_id}")).fetchone()
        if cat_result:
            category_name = cat_result[0]

    # Build query
    query_str = "SELECT quiz_id, question, option_1, option_2, option_3, option_4, correct_answer, video_url, difficulty, category FROM quizzes"
    
    # Filter by category if provided
    if category_name:
        # Match by category name string as suggested by the schema
        query_str += f" WHERE category = '{category_name}'"
    
    # Pick random count
    query_str += f" ORDER BY RAND() LIMIT {count}"
    
    results = db.execute(text(query_str)).fetchall()
    
    quiz_data = []
    for row in results:
        q_id, question, o1, o2, o3, o4, correct, video, diff, cat = row
        
        # Prepare options list
        options = [o1, o2, o3, o4]
        # Remove empty options if any
        options = [o for o in options if o]
        
        quiz_data.append({
            "quiz_id": q_id,
            "question_text": question,
            "video_url": video,
            "options": options,
            "correct_answer": correct,
            "difficulty": diff or "Basic",
            "topic": cat
        })
        
    return quiz_data

@router.post("/submit")
def submit_quiz_results(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: Any = Depends(deps.get_current_user)
):
    """
    Submit multiple quiz results at once and save session summary.
    Expects: { "categoryId": int, "duration": int, "results": [ ... ] }
    """
    user_id = current_user["user_id"]
    category_id = payload.get("categoryId")
    duration = payload.get("duration", 0)
    results = payload.get("results", [])
    
    if not results:
        raise HTTPException(status_code=400, detail="No results provided")
        
    correct_count = 0
    total_score = 0
    
    for res in results:
        q_id = res.get("quiz_id")
        ans = res.get("selected_answer")
        is_cor = res.get("is_correct")
        score = res.get("score", 1.0 if is_cor else 0.0)
        
        if is_cor:
            correct_count += 1
        total_score += score
        
        db.execute(
            text("INSERT INTO learning_results (user_id, quiz_id, selected_answer, is_correct, score) VALUES (:u, :q, :a, :c, :s)"),
            {"u": user_id, "q": q_id, "a": ans, "c": is_cor, "s": score}
        )
    
    # Save the summary into user_progress (Repurposed for Quizzes)
    db.execute(
        text("""
            INSERT INTO user_progress 
            (user_id, category_id, type, completed, score, correct_answers, total_questions, duration_seconds) 
            VALUES (:u, :cat, 'QUIZ', 1, :s, :corr, :t, :d)
        """),
        {
            "u": user_id, 
            "cat": category_id, 
            "s": total_score, 
            "corr": correct_count, 
            "t": len(results), 
            "d": duration
        }
    )

        
    # Update user streak
    today = date.today()
    streak_record = db.execute(
        text("SELECT current_streak, last_active_date FROM streaks WHERE user_id = :u"),
        {"u": user_id}
    ).mappings().first()
    
    if not streak_record:
        db.execute(
            text("INSERT INTO streaks (user_id, current_streak, last_active_date) VALUES (:u, 1, :d)"),
            {"u": user_id, "d": today}
        )
    else:
        last_date = streak_record["last_active_date"]
        
        if last_date == today:
            pass # Already active today
        elif last_date == today - timedelta(days=1):
            db.execute(
                text("UPDATE streaks SET current_streak = current_streak + 1, last_active_date = :d WHERE user_id = :u"),
                {"u": user_id, "d": today}
            )
        else:
            db.execute(
                text("UPDATE streaks SET current_streak = 1, last_active_date = :d WHERE user_id = :u"),
                {"u": user_id, "d": today}
            )
            
    # Update user total XP
    earned_xp = correct_count * 15
    db.execute(
        text("UPDATE users SET total_xp = total_xp + :xp WHERE user_id = :u"),
        {"xp": earned_xp, "u": user_id}
    )
    
    db.commit()
    
    return {"status": "success", "score": total_score, "correct": correct_count, "count": len(results), "earned_xp": earned_xp}





