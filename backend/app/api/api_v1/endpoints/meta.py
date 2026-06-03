from fastapi import APIRouter
from app.core.config import settings

router = APIRouter()


@router.get("/urls")
def get_public_urls():
    """Trả về các URL từ .env (ngrok / local) cho mobile hoặc debug."""
    return settings.client_urls()
