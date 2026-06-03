from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List
from datetime import date, timedelta
from app.db.session import get_db
from app.schemas.progress import ProgressDashboard, ActivityDay, CourseProgress

from app.api.deps import get_current_user

router = APIRouter()

@router.get("/dashboard", response_model=ProgressDashboard)
def get_dashboard_data(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_id = current_user['user_id']
    
    # 1. Overall Progress (Goal: 5 quizzes total)
    completed_quizzes_total = db.execute(
        text("SELECT COUNT(*) FROM user_progress WHERE user_id = :u AND completed = 1 AND type = 'QUIZ'"),
        {"u": user_id}
    ).scalar() or 0
    overall_percent = min(100, int((completed_quizzes_total / 5) * 100))
    
    # 2. Streak & XP
    streak = db.execute(
        text("SELECT current_streak FROM streaks WHERE user_id = :u"),
        {"u": user_id}
    ).scalar() or 0
    
    xp_progress = db.execute(
        text("SELECT SUM(score) FROM user_progress WHERE user_id = :u"),
        {"u": user_id}
    ).scalar() or 0
    xp_results = db.execute(
        text("SELECT SUM(score) FROM learning_results WHERE user_id = :u"),
        {"u": user_id}
    ).scalar() or 0
    total_xp = int(xp_progress + xp_results)
    
    # 3. Activity (Last 7 days)
    activity = []
    days_map = {0: 'Mon', 1: 'Tue', 2: 'Wed', 3: 'Thu', 4: 'Fri', 5: 'Sat', 6: 'Sun'}
    today = date.today()
    
    for i in range(6, -1, -1):
        target_date = today - timedelta(days=i)
        day_label = days_map[target_date.weekday()]
        
        count = db.execute(
            text("SELECT COUNT(*) FROM user_progress WHERE user_id = :u AND DATE(updated_at) = :d"),
            {"u": user_id, "d": target_date}
        ).scalar() or 0
        
        minutes = count * 15 
        is_today = (i == 0)
        
        activity.append(ActivityDay(
            label=day_label,
            minutes=minutes,
            active=is_today,
            h=min(144, minutes * 2 + 20) 
        ))
        
    # 4. Courses Progress (Goal: 5 quizzes per topic)
    courses = []
    category_results = db.execute(text("""
        SELECT c.category_id, c.category_name, 
               (SELECT COUNT(*) FROM user_progress up 
                WHERE up.category_id = c.category_id AND up.user_id = :u AND up.type = 'QUIZ') as quizzes_done
        FROM categories c
        LIMIT 3
    """), {"u": user_id}).mappings().all()
    
    badges = [
        {"badge": "ADVANCED", "bg": "#E7DEFF", "color": "#4A3D7C", "icon": "alpha-a-box-outline", "iconBg": "#E5DEFF"},
        {"badge": "INTERMEDIATE", "bg": "#E5DEFF", "color": "#451CC8", "icon": "numeric", "iconBg": "#E4E1EF"},
        {"badge": "BEGINNER", "bg": "#EBE6F3", "color": "#484555", "icon": "forum-outline", "iconBg": "#E5E0EE"},
    ]
    
    for i, row in enumerate(category_results):
        percent = min(100, int((row['quizzes_done'] / 5) * 100))
        badge_info = badges[i % len(badges)]
        
        courses.append(CourseProgress(
            id=str(row['category_id']),
            title=row['category_name'],
            percent=percent,
            badge=badge_info["badge"],
            badgeBg=badge_info["bg"],
            badgeColor=badge_info["color"],
            icon=badge_info["icon"],
            iconBg=badge_info["iconBg"]
        ))
        
    return {
        "overall_percent": overall_percent,
        "completed_quizzes": completed_quizzes_total,
        "total_quizzes_goal": 5, 
        "current_streak": streak,
        "total_xp": total_xp,
        "activity": activity,
        "courses": courses
    }
