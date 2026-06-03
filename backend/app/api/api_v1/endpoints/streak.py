from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List, Optional
from datetime import date, timedelta, datetime
from app.db.session import get_db
from app.api.deps import get_current_user
from app.schemas.streak import StreakInfo, DailyActivity, Milestone, StreakDetails

router = APIRouter()

@router.get("/", response_model=StreakInfo)
def get_streak(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_id = current_user['user_id']
    query = text("SELECT current_streak, last_activity_date FROM streaks WHERE user_id = :u")
    result = db.execute(query, {"u": user_id}).mappings().first()
    
    if not result:
        return {"current_streak": 0, "last_activity_date": None}
    
    return result

@router.get("/details", response_model=StreakDetails)
def get_streak_details(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    user_id = current_user['user_id']
    
    # 1. Get current streak
    streak = db.execute(
        text("SELECT current_streak FROM streaks WHERE user_id = :u"),
        {"u": user_id}
    ).scalar() or 0
    
    # 2. Get weekly activity
    today = date.today()
    days_map = {0: 'M', 1: 'T', 2: 'W', 3: 'T', 4: 'F', 5: 'S', 6: 'S'}
    daily_activity = []
    active_days_count = 0
    
    for i in range(6, -1, -1):
        target_date = today - timedelta(days=i)
        # Count any activity (quiz or lesson) on this day
        count = db.execute(
            text("SELECT COUNT(*) FROM user_progress WHERE user_id = :u AND DATE(updated_at) = :d"),
            {"u": user_id, "d": target_date}
        ).scalar() or 0
        
        is_active = count > 0
        if is_active:
            active_days_count += 1
            
        daily_activity.append(DailyActivity(
            label=days_map[target_date.weekday()],
            active=is_active,
            type="flame" if is_active else "num",
            value=target_date.day
        ))
        
    # 3. Milestones (Cập nhật real data từ bảng users)
    total_xp = db.execute(
        text("SELECT total_xp FROM users WHERE user_id = :u"),
        {"u": user_id}
    ).scalar() or 0
    milestones = [
        Milestone(
            title="XP Beginner",
            target_value=500,
            current_value=min(total_xp, 500),
            unit="XP",
            progress_percent=min(int((total_xp / 500) * 100), 100),
            desc="Reach 500 XP to unlock beginner badge."
        ),
        Milestone(
            title="Streak Master",
            target_value=7,
            current_value=min(streak, 7),
            unit="days",
            progress_percent=min(int((streak / 7) * 100), 100),
            desc="Complete 7 days in a row."
        )
    ]
    
    # AI Insight
    insight = "You're building a great habit! Try to practice at the same time every day for best results."
    
    return StreakDetails(
        current_streak=streak,
        weekly_days=active_days_count,
        weekly_goal_days=7,
        daily_activity=daily_activity,
        milestones=milestones,
        ai_insight=insight
    )
