from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.api import deps
from app.db.session import get_db
from app.schemas.user import UserResponse
from typing import Optional
from pydantic import BaseModel, EmailStr
from datetime import datetime, timedelta
from app.services.email_service import send_email_otp
import random
import os
import requests

router = APIRouter()

class EditProfileRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    auto_start: Optional[bool] = None
    avatar: Optional[str] = None
    new_password: Optional[str] = None
    otp_code: Optional[str] = None

class PasswordOtpRequest(BaseModel):
    user_id: int

@router.get("/me", response_model=UserResponse)
def get_me(current_user=Depends(deps.get_current_user)):
    """
    Lấy thông tin người dùng hiện tại
    """
    return current_user

@router.get("/profile")
def get_profile(user_id: int, db: Session = Depends(get_db)):
    query = text("SELECT user_id, name as full_name, email, phone, auto_start, avatar FROM users WHERE user_id = :user_id")
    user = db.execute(query, {"user_id": user_id}).mappings().first()
    
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Chuyển đổi thành dict để có thể chỉnh sửa nếu cần
    user_dict = dict(user)
    # Đảm bảo auto_start là boolean
    user_dict['auto_start'] = bool(user_dict.get('auto_start', 1))
    
    return {"status": "success", "user": user_dict}

@router.post("/profile")
def edit_profile(request: EditProfileRequest, user_id: int, db: Session = Depends(get_db)):
    # Nếu muốn thay đổi mật khẩu
    if request.new_password:
        if not request.otp_code:
            raise HTTPException(status_code=400, detail="Mã OTP là bắt buộc để thay đổi mật khẩu.")
            
        # Lấy email của user
        user_query = text("SELECT email FROM users WHERE user_id = :user_id")
        user = db.execute(user_query, {"user_id": user_id}).mappings().first()
        if not user or not user["email"]:
            raise HTTPException(status_code=400, detail="Người dùng không có email để xác thực OTP.")
            
        # Kiểm tra OTP
        otp_query = text("""
            SELECT * FROM otp_codes 
            WHERE recipient = :recipient 
              AND otp_code = :otp_code 
              AND purpose = 'PASSWORD_CHANGE'
              AND expires_at > :now
            ORDER BY created_at DESC
            LIMIT 1
        """)
        otp_match = db.execute(otp_query, {
            "recipient": user["email"],
            "otp_code": request.otp_code,
            "now": datetime.utcnow()
        }).mappings().first()
        
        if not otp_match:
            raise HTTPException(status_code=400, detail="Mã OTP đổi mật khẩu không hợp lệ hoặc đã hết hạn.")
            
        # Xoá OTP sau khi xác thực thành công
        db.execute(text("DELETE FROM otp_codes WHERE id = :id"), {"id": otp_match["id"]})
        db.commit()

    update_data = []
    params = {"user_id": user_id}
    
    if request.full_name:
        update_data.append("name = :name")
        params["name"] = request.full_name
    if request.email:
        # Kiểm tra xem email đã được sử dụng bởi tài khoản khác chưa
        dup_email_query = text("SELECT user_id FROM users WHERE email = :email AND user_id != :user_id")
        dup_email = db.execute(dup_email_query, {"email": request.email, "user_id": user_id}).mappings().first()
        if dup_email:
            raise HTTPException(status_code=400, detail="Email này đã được sử dụng bởi tài khoản khác.")
        update_data.append("email = :email")
        params["email"] = request.email
    if request.phone:
        # Kiểm tra xem số điện thoại đã được sử dụng bởi tài khoản khác chưa
        dup_phone_query = text("SELECT user_id FROM users WHERE phone = :phone AND user_id != :user_id")
        dup_phone = db.execute(dup_phone_query, {"phone": request.phone, "user_id": user_id}).mappings().first()
        if dup_phone:
            raise HTTPException(status_code=400, detail="Số điện thoại này đã được sử dụng bởi tài khoản khác.")
        update_data.append("phone = :phone")
        params["phone"] = request.phone
    if request.auto_start is not None:
        update_data.append("auto_start = :auto_start")
        params["auto_start"] = 1 if request.auto_start else 0
    if request.avatar:
        update_data.append("avatar = :avatar")
        params["avatar"] = request.avatar
    if request.new_password:
        from app.core.security import get_password_hash
        hashed_password = get_password_hash(request.new_password)
        update_data.append("password = :password")
        params["password"] = hashed_password
        
    if not update_data:
        return {"status": "no_change"}
    
    query = text(f"UPDATE users SET {', '.join(update_data)} WHERE user_id = :user_id")
    db.execute(query, params)
    db.commit()
    
    return {"status": "success", "message": "Profile updated"}

@router.post("/request-password-otp")
def request_password_otp(request: PasswordOtpRequest, db: Session = Depends(get_db)):
    # Tìm email của user
    user_query = text("SELECT email FROM users WHERE user_id = :user_id")
    user = db.execute(user_query, {"user_id": request.user_id}).mappings().first()
    if not user or not user["email"]:
        raise HTTPException(status_code=400, detail="Người dùng chưa đăng ký email.")
        
    otp_code = f"{random.randint(100000, 999999)}"
    expires_at = datetime.utcnow() + timedelta(minutes=5)
    
    db.execute(
        text("INSERT INTO otp_codes (recipient, otp_code, purpose, expires_at) VALUES (:recipient, :otp_code, 'PASSWORD_CHANGE', :expires_at)"),
        {"recipient": user["email"], "otp_code": otp_code, "expires_at": expires_at}
    )
    db.commit()
    
    send_email_otp(user["email"], otp_code)
    
    response_data = {
        "status": "otp_sent",
        "message": f"Đã gửi mã OTP tới email của bạn."
    }
    
    if not (os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD")):
        response_data["debug_otp"] = otp_code
        
    return response_data

class PushTokenRequest(BaseModel):
    user_id: int
    push_token: str

class PushTestRequest(BaseModel):
    user_id: int
    title: str
    body: str

@router.post("/push-token")
def register_push_token(request: PushTokenRequest, db: Session = Depends(get_db)):
    try:
        check_query = text("SELECT * FROM user_push_tokens WHERE push_token = :push_token")
        existing = db.execute(check_query, {"push_token": request.push_token}).mappings().first()
        
        if not existing:
            insert_query = text("INSERT INTO user_push_tokens (user_id, push_token) VALUES (:user_id, :push_token)")
            db.execute(insert_query, {"user_id": request.user_id, "push_token": request.push_token})
        else:
            update_query = text("UPDATE user_push_tokens SET user_id = :user_id WHERE push_token = :push_token")
            db.execute(update_query, {"user_id": request.user_id, "push_token": request.push_token})
        db.commit()
        return {"status": "success", "message": "Push token registered successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")

@router.post("/send-push-test")
def send_push_test(request: PushTestRequest, db: Session = Depends(get_db)):
    try:
        tokens_query = text("SELECT push_token FROM user_push_tokens WHERE user_id = :user_id")
        tokens = db.execute(tokens_query, {"user_id": request.user_id}).mappings().all()
        
        if not tokens:
            return {"status": "success", "sent": 0, "message": "No tokens registered for this user"}
            
        payloads = []
        for row in tokens:
            payloads.append({
                "to": row["push_token"],
                "sound": "default",
                "title": request.title,
                "body": request.body,
            })
            
        headers = {
            "accept": "application/json",
            "accept-encoding": "gzip, deflate",
            "content-type": "application/json",
        }
        
        response = requests.post("https://exp.host/--/api/v2/push/send", json=payloads, headers=headers)
        return {"status": "success", "sent": len(payloads), "response": response.json()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error sending push: {str(e)}")

@router.get("/leaderboard")
def get_leaderboard(
    db: Session = Depends(get_db),
    current_user = Depends(deps.get_current_user)
):
    """
    Lấy danh sách bảng xếp hạng TOP 10 người dùng theo XP
    """
    query = text("""
        SELECT u.user_id, u.name as full_name, u.avatar, u.total_xp,
               COALESCE(s.current_streak, 0) as streak
        FROM users u
        LEFT JOIN streaks s ON u.user_id = s.user_id
        ORDER BY u.total_xp DESC
        LIMIT 10
    """)
    results = db.execute(query).mappings().all()
    return {"status": "success", "leaderboard": [dict(r) for r in results]}

@router.get("/achievements")
def get_achievements(
    db: Session = Depends(get_db),
    current_user = Depends(deps.get_current_user)
):
    """
    Kiểm tra trạng thái các huy hiệu thành tích của người dùng hiện tại
    """
    user_id = current_user['user_id']
    
    # 1. Lấy thông tin XP của user
    xp_query = text("SELECT total_xp FROM users WHERE user_id = :u")
    total_xp = db.execute(xp_query, {"u": user_id}).scalar() or 0
    
    # 2. Lấy streak của user
    streak_query = text("SELECT current_streak FROM streaks WHERE user_id = :u")
    streak = db.execute(streak_query, {"u": user_id}).scalar() or 0
    
    # 3. Lấy số lượng quiz hoàn thành 100%
    quiz_query = text("""
        SELECT COUNT(*) FROM user_progress 
        WHERE user_id = :u 
          AND type = 'QUIZ' 
          AND correct_answers = total_questions 
          AND total_questions > 0
    """)
    perfect_quizzes = db.execute(quiz_query, {"u": user_id}).scalar() or 0

    # 4. Định nghĩa 5 huy hiệu
    badges = [
        {
            "id": "streak_starter",
            "title": "Streak Starter",
            "description": "Duy trì chuỗi học tập liên tiếp 3 ngày",
            "unlocked": streak >= 3,
            "progress": min(streak, 3),
            "target": 3,
            "unit": "ngày",
            "icon": "flame-outline"
        },
        {
            "id": "streak_master",
            "title": "Streak Master",
            "description": "Duy trì chuỗi học tập liên tiếp 7 ngày",
            "unlocked": streak >= 7,
            "progress": min(streak, 7),
            "target": 7,
            "unit": "ngày",
            "icon": "trophy-outline"
        },
        {
            "id": "xp_novice",
            "title": "XP Novice",
            "description": "Đạt mốc 150 điểm kinh nghiệm (XP)",
            "unlocked": total_xp >= 150,
            "progress": min(total_xp, 150),
            "target": 150,
            "unit": "XP",
            "icon": "shield-outline"
        },
        {
            "id": "xp_expert",
            "title": "XP Expert",
            "description": "Đạt mốc 500 điểm kinh nghiệm (XP)",
            "unlocked": total_xp >= 500,
            "progress": min(total_xp, 500),
            "target": 500,
            "unit": "XP",
            "icon": "ribbon-outline"
        },
        {
            "id": "quiz_champion",
            "title": "Quiz Champion",
            "description": "Hoàn thành 3 bài kiểm tra với điểm số tuyệt đối",
            "unlocked": perfect_quizzes >= 3,
            "progress": min(perfect_quizzes, 3),
            "target": 3,
            "unit": "bài",
            "icon": "star-outline"
        }
    ]
    
    return {
        "status": "success", 
        "badges": badges, 
        "stats": {
            "total_xp": total_xp, 
            "streak": streak, 
            "perfect_quizzes": perfect_quizzes
        }
    }
