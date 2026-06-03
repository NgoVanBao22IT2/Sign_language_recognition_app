from fastapi import Depends, HTTPException, status
from typing import Optional
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.session import get_db
from app.core.security import SECRET_KEY, ALGORITHM
from app.schemas.user import TokenData

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/v1/auth/login")

def get_user_from_token(db: Session, token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return None
        
        query = text("""
            SELECT u.*, COALESCE(s.current_streak, 0) as current_streak 
            FROM users u 
            LEFT JOIN streaks s ON u.user_id = s.user_id 
            WHERE u.email = :email
        """)
        user_row = db.execute(query, {"email": email}).mappings().first()
        
        if user_row is None:
            return None
            
        user = dict(user_row)
        user['level'] = (user.get('total_xp', 0) // 500) + 1
        
        signs_q = text("SELECT COUNT(DISTINCT quiz_id) FROM learning_results WHERE user_id = :u AND is_correct = 1")
        user['signs_learned'] = db.execute(signs_q, {"u": user['user_id']}).scalar() or 0
        
        acc_q = text("SELECT AVG(is_correct) * 100 FROM learning_results WHERE user_id = :u")
        user['accuracy'] = float(db.execute(acc_q, {"u": user['user_id']}).scalar() or 0.0)
        
        return user
    except JWTError:
        return None

def get_current_user(db: Session = Depends(get_db), token: str = Depends(oauth2_scheme)):
    user = get_user_from_token(db, token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user

def get_current_user_optional(db: Session = Depends(get_db), token: Optional[str] = Depends(OAuth2PasswordBearer(tokenUrl="api/v1/auth/login", auto_error=False))):
    if not token:
        return None
    return get_user_from_token(db, token)
