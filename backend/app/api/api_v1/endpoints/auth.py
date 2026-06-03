from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.session import get_db
from app.schemas.user import UserCreate, Token
from app.core.security import get_password_hash, verify_password, create_access_token
from app.services.email_service import send_email_otp
from datetime import datetime, timedelta
from pydantic import BaseModel
import random
import os

router = APIRouter()

class VerifyOtpRequest(BaseModel):
    phone: str
    email: str
    otp_code: str

class ResendOtpRequest(BaseModel):
    phone: str
    email: str

@router.post("/register")
def register(user_in: UserCreate, db: Session = Depends(get_db)):
    # 1. Kiểm tra email đã tồn tại chưa
    check_query = text("SELECT * FROM users WHERE email = :email")
    existing_user = db.execute(check_query, {"email": user_in.email}).mappings().first()
    
    if existing_user:
        if bool(existing_user.get("is_active", 1)):
            raise HTTPException(
                status_code=400,
                detail="Email này đã được sử dụng."
            )
        else:
            # Cập nhật thông tin tài khoản chưa kích hoạt
            hashed_password = get_password_hash(user_in.password)
            db.execute(text("""
                UPDATE users 
                SET name = :name, password = :password, phone = :phone
                WHERE email = :email
            """), {
                "name": user_in.name,
                "password": hashed_password,
                "phone": user_in.phone,
                "email": user_in.email
            })
            db.commit()
    else:
        # 2. Thêm vào database dạng chưa kích hoạt (is_active = 0)
        hashed_password = get_password_hash(user_in.password)
        insert_query = text("""
            INSERT INTO users (name, email, password, phone, is_active, created_at)
            VALUES (:name, :email, :password, :phone, 0, :created_at)
        """)
        db.execute(insert_query, {
            "name": user_in.name,
            "email": user_in.email,
            "password": hashed_password,
            "phone": user_in.phone,
            "created_at": datetime.utcnow()
        })
        db.commit()
    
    # 3. Tạo mã OTP
    otp_code = f"{random.randint(100000, 999999)}"
    expires_at = datetime.utcnow() + timedelta(minutes=5)
    
    db.execute(
        text("INSERT INTO otp_codes (recipient, otp_code, purpose, expires_at) VALUES (:recipient, :otp_code, 'REGISTER', :expires_at)"),
        {"recipient": user_in.email, "otp_code": otp_code, "expires_at": expires_at}
    )
    db.commit()
    
    # 4. Gửi OTP qua Email
    send_email_otp(user_in.email, otp_code)
    
    response_data = {
        "status": "otp_sent",
        "email": user_in.email,
        "phone": user_in.phone
    }
    
    # Trả về debug_otp nếu chưa thiết lập SMTP để lập trình viên dễ test
    if not (os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD")):
        response_data["debug_otp"] = otp_code
        
    return response_data

@router.post("/verify-registration")
def verify_registration(request: VerifyOtpRequest, db: Session = Depends(get_db)):
    # Tìm mã OTP khớp và chưa hết hạn dựa trên email người nhận
    otp_query = text("""
        SELECT * FROM otp_codes 
        WHERE recipient = :recipient 
          AND otp_code = :otp_code 
          AND purpose = 'REGISTER'
          AND expires_at > :now
        ORDER BY created_at DESC
        LIMIT 1
    """)
    otp_match = db.execute(otp_query, {
        "recipient": request.email,
        "otp_code": request.otp_code,
        "now": datetime.utcnow()
    }).mappings().first()
    
    if not otp_match:
        raise HTTPException(
            status_code=400,
            detail="Mã OTP không chính xác hoặc đã hết hạn."
        )
    
    # Kích hoạt người dùng
    db.execute(
        text("UPDATE users SET is_active = 1 WHERE email = :email"),
        {"email": request.email}
    )
    
    # Xoá mã OTP đã sử dụng
    db.execute(
        text("DELETE FROM otp_codes WHERE id = :id"),
        {"id": otp_match["id"]}
    )
    db.commit()
    
    # Lấy thông tin user để tự động đăng nhập
    user_query = text("SELECT * FROM users WHERE email = :email")
    user = db.execute(user_query, {"email": request.email}).mappings().first()
    
    access_token = create_access_token(subject=user['email'])
    return {
        "status": "success",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user['user_id'],
            "name": user['name'],
            "email": user['email'],
            "phone": user['phone']
        }
    }

@router.post("/resend-otp")
def resend_otp(request: ResendOtpRequest, db: Session = Depends(get_db)):
    user_query = text("SELECT * FROM users WHERE email = :email")
    user = db.execute(user_query, {"email": request.email}).mappings().first()
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
    if bool(user.get("is_active", 1)):
        raise HTTPException(status_code=400, detail="Tài khoản đã được kích hoạt.")
        
    otp_code = f"{random.randint(100000, 999999)}"
    expires_at = datetime.utcnow() + timedelta(minutes=5)
    
    db.execute(
        text("INSERT INTO otp_codes (recipient, otp_code, purpose, expires_at) VALUES (:recipient, :otp_code, 'REGISTER', :expires_at)"),
        {"recipient": request.email, "otp_code": otp_code, "expires_at": expires_at}
    )
    db.commit()
    
    send_email_otp(request.email, otp_code)
    
    response_data = {
        "status": "otp_sent",
        "message": f"Đã gửi lại mã OTP tới {request.email}"
    }
    
    if not (os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD")):
        response_data["debug_otp"] = otp_code
        
    return response_data

@router.post("/login")
def login(user_in: UserCreate, db: Session = Depends(get_db)):
    # 1. Tìm user theo email
    query = text("SELECT * FROM users WHERE email = :email")
    user = db.execute(query, {"email": user_in.email}).mappings().first()
    
    if not user or not verify_password(user_in.password, user['password']):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    # 1.5. Kiểm tra tài khoản đã kích hoạt chưa
    if not bool(user.get("is_active", 1)):
        raise HTTPException(
            status_code=400,
            detail="Tài khoản chưa kích hoạt. Vui lòng đăng ký lại để nhận mã xác thực OTP qua Email."
        )
    
    # 2. Tạo Token
    access_token = create_access_token(subject=user['email'])
    
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user['user_id'],
            "name": user['name'],
            "email": user['email']
        }
    }
