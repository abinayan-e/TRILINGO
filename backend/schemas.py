from pydantic import BaseModel
from datetime import datetime
from typing import Optional, List


# --- AUTH SCHEMAS ---
class UserRegister(BaseModel):
    name: str
    email: str
    password: str
    preferred_language: Optional[str] = "en"


class UserLogin(BaseModel):
    email: str
    password: str


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: str
    preferred_language: str
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


class TokenData(BaseModel):
    email: Optional[str] = None
    role: Optional[str] = None


# --- COURSE SCHEMAS ---
class SubtitleResponse(BaseModel):
    id: str
    language_code: str
    file_path: str

    class Config:
        from_attributes = True


class AudioTrackResponse(BaseModel):
    id: str
    language_code: str
    file_path: str
    voice_name: str

    class Config:
        from_attributes = True


class VideoResponse(BaseModel):
    id: str
    course_id: Optional[str] = None
    title: str
    description: Optional[str] = None
    order_index: int
    video_url: str
    duration: int
    subtitles: List[SubtitleResponse] = []
    audio_tracks: List[AudioTrackResponse] = []

    class Config:
        from_attributes = True


class CourseResponse(BaseModel):
    id: str
    title: str
    description: str
    instructor: str
    category: str
    difficulty: str
    thumbnail_url: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class CourseWithVideosResponse(CourseResponse):
    videos: List[VideoResponse] = []


# --- PROGRESS SCHEMAS ---
class ProgressUpdateRequest(BaseModel):
    video_id: str
    watch_time: float
    completed: bool


class ProgressResponse(BaseModel):
    video_id: str
    watch_time: float
    completed: bool
    last_watched_at: datetime


# --- AI TUTOR / RAG SCHEMAS ---
class TutorAskRequest(BaseModel):
    video_id: str
    timestamp: float
    question: str


class TutorAskResponse(BaseModel):
    answer: str
    context_used: str


class DoubtResponse(BaseModel):
    id: str
    video_id: str
    question: str
    answer: str
    timestamp: float
    created_at: datetime

    class Config:
        from_attributes = True


# --- PIPELINE JOB SCHEMAS ---
class JobResponse(BaseModel):
    id: str
    filename: str
    status: str
    progress: int
    source_lang: str
    target_lang: str
    created_at: datetime
    updated_at: datetime
    video_id: Optional[str] = None

    class Config:
        from_attributes = True


class JobStatusResponse(BaseModel):
    id: str
    status: str
    progress: int
    source_lang: str
    target_lang: str
    video_id: Optional[str] = None

    class Config:
        from_attributes = True
