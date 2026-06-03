from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime

class UserBase(BaseModel):
    email: EmailStr
    name: str

class UserCreate(UserBase):
    password: str
    phone: Optional[str] = None

class UserResponse(UserBase):
    user_id: int
    created_at: datetime
    avatar: Optional[str] = None
    phone: Optional[str] = None
    auto_start: bool = True
    total_xp: int = 0
    current_streak: int = 0
    level: int = 1
    signs_learned: int = 0
    accuracy: float = 0.0

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: Optional[str] = None
