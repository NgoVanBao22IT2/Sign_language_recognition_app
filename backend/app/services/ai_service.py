import os
import sys
import json
import torch
import asyncio
import numpy as np
import google.generativeai as genai
from typing import List, Optional
from dotenv import load_dotenv

# Load env vars
load_dotenv()

# Thêm CORE_DIR vào path để import các util cũ
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CORE_DIR = os.path.join(BACKEND_DIR, 'ml_core')
sys.path.append(CORE_DIR)

try:
    from inference_utils import normalize_sequence_for_tgcn, compute_hand_movement
    from tgcn_model import GCN_muti_att
except ImportError:
    print("Warning: Could not import TGCN modules from core directory.")

LOCAL_TRANSLATIONS = {
    # 1. Cleaned Single Words (vi)
    ("me", "vi"): "Tôi",
    ("you", "vi"): "Bạn",
    ("we", "vi"): "Chúng ta",
    ("friend", "vi"): "Bạn bè",
    ("hello", "vi"): "Xin chào",
    ("thankyou", "vi"): "Cảm ơn",
    ("sorry", "vi"): "Xin lỗi",
    ("please", "vi"): "Làm ơn",
    ("again", "vi"): "Lại lần nữa",
    ("yes", "vi"): "Vâng",
    ("no", "vi"): "Không",
    ("good", "vi"): "Tốt",
    ("bad", "vi"): "Tệ",
    ("eat", "vi"): "Ăn",
    ("drink", "vi"): "Uống nước",
    ("want", "vi"): "Muốn",
    ("need", "vi"): "Cần",
    ("help", "vi"): "Giúp đỡ",
    ("go", "vi"): "Đi",
    ("come", "vi"): "Đến",
    ("sleep", "vi"): "Ngủ",
    ("finish", "vi"): "Hoàn thành",
    ("what", "vi"): "Cái gì",
    ("where", "vi"): "Ở đâu",
    ("why", "vi"): "Tại sao",
    ("who", "vi"): "Ai",
    ("sick", "vi"): "Bị ốm",
    ("hurt", "vi"): "Bị đau",
    ("now", "vi"): "Bây giờ",
    ("time", "vi"): "Thời gian",

    # 1. Cleaned Single Words (en)
    ("me", "en"): "Me",
    ("you", "en"): "You",
    ("we", "en"): "We",
    ("friend", "en"): "Friend",
    ("hello", "en"): "Hello",
    ("thankyou", "en"): "Thank you",
    ("sorry", "en"): "Sorry",
    ("please", "en"): "Please",
    ("again", "en"): "Again",
    ("yes", "en"): "Yes",
    ("no", "en"): "No",
    ("good", "en"): "Good",
    ("bad", "en"): "Bad",
    ("eat", "en"): "Eat",
    ("drink", "en"): "Drink",
    ("want", "en"): "Want",
    ("need", "en"): "Need",
    ("help", "en"): "Help",
    ("go", "en"): "Go",
    ("come", "en"): "Come",
    ("sleep", "en"): "Sleep",
    ("finish", "en"): "Finish",
    ("what", "en"): "What",
    ("where", "en"): "Where",
    ("why", "en"): "Why",
    ("who", "en"): "Who",
    ("sick", "en"): "Sick",
    ("hurt", "en"): "Hurt",
    ("now", "en"): "Now",
    ("time", "en"): "Time",

    # 2. Common Combinations (vi)
    ("me", "want", "eat", "vi"): "Tôi muốn ăn",
    ("me", "want", "drink", "vi"): "Tôi muốn uống nước",
    ("me", "need", "help", "vi"): "Tôi cần giúp đỡ",
    ("me", "sick", "vi"): "Tôi bị ốm",
    ("me", "hurt", "vi"): "Tôi bị đau",
    ("me", "go", "sleep", "vi"): "Tôi đi ngủ",
    ("me", "finish", "vi"): "Tôi đã xong",
    ("you", "need", "help", "vi"): "Bạn có cần giúp đỡ không?",
    ("hello", "friend", "vi"): "Xin chào bạn",
    ("thankyou", "friend", "vi"): "Cảm ơn bạn",
    ("sorry", "friend", "vi"): "Xin lỗi bạn",
    ("you", "sick", "vi"): "Bạn bị ốm à?",
    ("what", "time", "vi"): "Mấy giờ rồi?",
    ("where", "you", "go", "vi"): "Bạn đi đâu đấy?",
    ("why", "you", "late", "vi"): "Tại sao bạn trễ?",
    ("who", "you", "vi"): "Bạn là ai?",
    ("good", "friend", "vi"): "Người bạn tốt",
    ("me", "sorry", "vi"): "Tôi xin lỗi",

    # 2. Common Combinations (en)
    ("me", "want", "eat", "en"): "I want to eat",
    ("me", "want", "drink", "en"): "I want to drink",
    ("me", "need", "help", "en"): "I need help",
    ("me", "sick", "en"): "I am sick",
    ("me", "hurt", "en"): "I am hurt",
    ("me", "go", "sleep", "en"): "I am going to sleep",
    ("me", "finish", "en"): "I am finished",
    ("you", "need", "help", "en"): "Do you need help?",
    ("hello", "friend", "en"): "Hello friend",
    ("thankyou", "friend", "en"): "Thank you friend",
    ("sorry", "friend", "en"): "Sorry friend",
    ("you", "sick", "en"): "Are you sick?",
    ("what", "time", "en"): "What time is it?",
    ("where", "you", "go", "en"): "Where are you going?",
    ("who", "you", "en"): "Who are you?",
    ("good", "friend", "en"): "Good friend",
    ("me", "sorry", "en"): "I am sorry",
}

class AIService:
    def __init__(self):
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        self.model = None
        self.id_to_word = {}
        
        # Cấu hình Gemini
        genai.configure(api_key=os.getenv('GEMINI_API_KEY'))
        self.generative_model = genai.GenerativeModel('gemini-2.5-flash')
        
        # Params
        self.num_samples = 30
        self.num_classes = 10 # Default, will be updated by load_labels
        self.hidden_size = 128 
        self.num_stages = 20
        
        self.load_labels()
        self.load_model()

    def load_labels(self):
        # Sử dụng label_map.json cũ (25 lớp)
        label_path = os.path.join(BACKEND_DIR, "data", "label_map.json")
            
        # Load label map
        with open(label_path, 'r', encoding='utf-8') as f:
            self.label_map = json.load(f)
        self.id_to_word = {int(v): k for k, v in self.label_map.items()}
        self.num_classes = len(self.label_map)

    def load_model(self):
        # Load model 30 lớp mới (90% Acc)
        weights_path = os.path.join(BACKEND_DIR, "weights", "best_tgcn_model_30.pth")
            
        try:
            self.model = GCN_muti_att(
                input_feature=self.num_samples*2, 
                hidden_feature=self.hidden_size, 
                num_class=self.num_classes, 
                p_dropout=0.3, # Đã đồng bộ với training script
                num_stage=self.num_stages
            )
            # LUÔN ĐƯA VỀ EVAL TRƯỚC để tránh lỗi BatchNorm nếu load weights thất bại
            self.model.to(self.device).eval()
            
            if os.path.exists(weights_path):
                self.model.load_state_dict(torch.load(weights_path, map_location=self.device))
                print(f"[SUCCESS] AI Model loaded from {weights_path} on {self.device}")
            else:
                print(f"[WARNING] Warning: Weights not found at {weights_path}. Running with random weights.")
        except Exception as e:
            print(f"[ERROR] Failed to load TGCN model: {e}")

    async def translate_gloss(self, gloss_list: List[str], target_lang: str = 'vi') -> str:
        if not gloss_list: return ""
        
        # Clean and normalize glosses (remove digits and convert to lowercase)
        clean_gloss = [(''.join([i for i in word if not i.isdigit()])).lower() for word in gloss_list]
        target_lang_clean = target_lang.strip().lower()
        
        # 1. Check local translation cache for instant response (0ms latency)
        cache_key = tuple(clean_gloss) + (target_lang_clean,)
        if cache_key in LOCAL_TRANSLATIONS:
            print(f"[CACHE HIT] Local translate for {clean_gloss} -> '{LOCAL_TRANSLATIONS[cache_key]}'")
            return LOCAL_TRANSLATIONS[cache_key]
        
        # 2. Fallback to Gemini API if not in cache
        gloss_text = ", ".join(clean_gloss).upper()
        lang_name = "Tiếng Việt" if target_lang_clean == 'vi' else "Tiếng Anh (English)"
        
        prompt = (
            f"Bạn là một chuyên gia dịch thuật Ngôn ngữ ký hiệu (ASL). Tôi có chuỗi từ khóa (Gloss): [{gloss_text}].\n"
            f"Nhiệm vụ: Chuyển chuỗi trên thành MỘT CÂU {lang_name} giao tiếp tự nhiên nhất.\n"
            "- Có thể thêm từ nối, trợ từ, hoặc danh từ phù hợp ngữ cảnh (VD: DRINK -> uống nước, EAT -> ăn cơm).\n"
            "- Phải phù hợp với văn phong giao tiếp hàng ngày.\n"
            "- CHỈ trả về nội dung câu đã dịch, không giải thích, không thêm ký tự lạ."
        )
        try:
            # Chạy call Gemini với cấu hình tối ưu độ trễ thấp
            generation_config = {
                "temperature": 0.1,
                "max_output_tokens": 40,
            }
            response = await asyncio.to_thread(
                self.generative_model.generate_content, 
                prompt,
                generation_config=generation_config
            )
            return response.text.replace('\n', ' ').strip()
        except Exception as e:
            err_str = str(e)
            if "429" in err_str or "quota" in err_str.lower() or "rate limit" in err_str.lower() or "limit exceeded" in err_str.lower():
                return "Hệ thống đang bận (quá tải giới hạn lượt dịch). Vui lòng thử lại sau vài giây!"
            return f"Lỗi dịch thuật: {err_str}"

    def predict(self, window_landmarks, prediction_history):
        if self.model is None: return "MODEL_ERROR", 0.0
        
        input_data = normalize_sequence_for_tgcn(window_landmarks)
        input_tensor = torch.FloatTensor(input_data).unsqueeze(0).to(self.device)
        
        with torch.no_grad():
            logits = self.model(input_tensor)
            probs = torch.softmax(logits, dim=1)
            prediction_history.append(probs)
            if len(prediction_history) > 5: prediction_history.pop(0)
            
            avg_probs = torch.mean(torch.stack(prediction_history), dim=0)
            conf, pred_idx = torch.max(avg_probs, dim=1)
            
            pred_word = self.id_to_word.get(pred_idx.item(), "Unknown")
            return pred_word, conf.item()

# Singleton instance
ai_service = AIService()
