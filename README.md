# Lumina Sign - Advanced Multi-Modal Sign Language System

Lumina Sign is a high-performance, AI-driven sign language recognition and learning platform designed to bridge the communication gap for the deaf and hard-of-hearing. Powered by **TGCN (Temporal Graph Convolutional Network)**, **MediaPipe**, and **Gemini AI**, it provides real-time, bilingual translation with a premium user experience.

---

## ✨ Key Features

- **Premium Lumina UI**: A state-of-the-art mobile interface built with React Native (Expo), featuring modern dark-mode elements, glassmorphism wrappers, and Outfit/Space Grotesk typography.
- **Real-time Recognition**: Continuous ASL translation of **30 vocabulary classes** via WebSockets, supported by a PyTorch-based TGCN sequence classifier (90% Accuracy).
- **Two-way Translator**: Sequential sign-language video generation from written text or spoken voice (Speech-to-Sign) with integrated speech recognition.
- **Searchable Dictionary**: Access loop playback, tips, and direct camera practice buttons for all 30 core vocabulary signs.
- **AI Practice Mistake Feedback**: Instant overlay banner showing the detected wrong sign and action tips from a dynamic movement dictionary when confidence is ≥ 60%.
- **Gamification Features**: Interactive Podium & Top-10 Leaderboard based on XP/Streaks, and a Profile Achievement Badge system showing user milestones.
- **Accessibility Integration**: Subtle haptic vibrations (success/warning clicks) via Expo-Haptics and voice rep counting/mistake coaching using Text-to-Speech (TTS).

---

## 📂 Project Structure

- **`backend/`**: FastAPI production server handling real-time WebSocket inference, database connections, and Gemini sequence translation API.
- **`frontend/`**: Expo-based React Native mobile application containing all visual screens under `src/`.
- **`training/`**: Consolidated, self-contained training environment containing training pipelines, local datasets (`data/` folder), feature extraction scripts, and helper modules (`WLASL/`).
- **`unused_archive/`**: Central storage folder containing old weights, intermediate backups, obsolete API endpoints, and backup zip files.

---

## 🚀 Quick Start

### 1. AI Backend Setup
Configure your environment variables in `backend/.env` (Gemini API key, MySQL details, and mail SMTP), then run:
```bash
cd backend
pip install -r requirements.txt
python run.py
```

### 2. Mobile App (Frontend)
Make sure dependencies are installed, then launch the development server:
```bash
cd frontend
npm install
npx expo start
```

### 3. Model Feature Extraction & Training
To prepare datasets and train the TGCN model:
```bash
cd training
# Extract keypoints using MediaPipe Holistic
python extract_final_features.py

# Run model training
python train_tgcn_final.py
```

---

## 🛠 Tech Stack

- **AI/ML**: PyTorch, TGCN, MediaPipe, Gemini AI.
- **Backend**: Python, FastAPI, WebSockets, SQLAlchemy, MySQL.
- **Mobile**: React Native, Expo, Expo-Speech, Expo-Haptics, React Navigation.

---
© 2026 Lumina Sign Team. All rights reserved.