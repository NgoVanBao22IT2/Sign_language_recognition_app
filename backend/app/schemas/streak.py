from pydantic import BaseModel
from typing import List, Optional
from datetime import date

class DailyActivity(BaseModel):
    label: str
    type: str # 'flame', 'star', 'num'
    active: bool
    value: Optional[int] = None

class Milestone(BaseModel):
    title: str
    target_value: int
    current_value: int
    unit: str # 'hours', '%'
    desc: str
    progress_percent: int

class StreakInfo(BaseModel):
    user_id: Optional[int] = None
    current_streak: int
    last_activity_date: Optional[date] = None
    
    class Config:
        from_attributes = True

class StreakDetails(BaseModel):
    current_streak: int
    weekly_days: int
    weekly_goal_days: int
    daily_activity: List[DailyActivity]
    milestones: List[Milestone]
    ai_insight: str
