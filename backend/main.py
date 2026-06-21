import os
import uuid
import jwt
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import FastAPI, UploadFile, File, Form, Depends, HTTPException, BackgroundTasks, Security, Header, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import APIKeyHeader
from sqlalchemy import select, func, delete, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
import bcrypt
import google.generativeai as genai

from database import init_db, get_db, async_session
from models import User, Course, Video, Subtitle, AudioTrack, Enrollment, VideoProgress, AIDoubt, Job, JobStatus, UserRole
from schemas import (
    UserRegister, UserLogin, UserResponse, Token,
    CourseResponse, VideoResponse, CourseWithVideosResponse,
    ProgressUpdateRequest, ProgressResponse,
    TutorAskRequest, TutorAskResponse, DoubtResponse,
    JobResponse, JobStatusResponse
)
from pipeline import run_pipeline, current_dir

# ---------------------------------------------------------------------------
# Setup & Security
# ---------------------------------------------------------------------------
UPLOAD_DIR = os.path.join(current_dir, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

SECRET_KEY = "SUPER_SECRET_NEON_EDTECH_KEY_1337"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 Hours

api_key_header = APIKeyHeader(name="Authorization", auto_error=False)

def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode('utf-8'), salt).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))
    except Exception:
        return False

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

async def get_current_user(
    token: str = Security(api_key_header),
    token_query: Optional[str] = Query(None, alias="token"),
    db: AsyncSession = Depends(get_db)
) -> User:
    actual_token = token
    if not actual_token or not actual_token.startswith("Bearer "):
        if token_query:
            actual_token = f"Bearer {token_query}"
        else:
            raise HTTPException(status_code=401, detail="Missing or invalid authentication token")
    
    token_str = actual_token.split(" ")[1]
    try:
        payload = jwt.decode(token_str, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid token claims")
    except Exception:
        raise HTTPException(status_code=401, detail="Could not validate credentials")
        
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=401, detail="User session not found")
    return user

async def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return user

# ---------------------------------------------------------------------------
# App Lifespan
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Check if admin user exists, seed one
    async with async_session() as session:
        result = await session.execute(select(User).where(User.email == "abinayan_08"))
        admin = result.scalar_one_or_none()
        if not admin:
            print("--- Seeding Admin User (abinayan_08 / 123456789@123) ---")
            admin_user = User(
                name="Trilingo Admin",
                email="abinayan_08",
                password_hash=hash_password("123456789@123"),
                role=UserRole.ADMIN.value,
                preferred_language="en"
            )
            session.add(admin_user)
            await session.commit()
    yield

app = FastAPI(
    title="AI Multilingual EdTech Platform",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Auth Router
# ---------------------------------------------------------------------------
@app.post("/api/auth/register", response_model=Token)
async def register(user_in: UserRegister, db: AsyncSession = Depends(get_db)):
    # Check if email exists
    result = await db.execute(select(User).where(User.email == user_in.email))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email is already registered")
    
    new_user = User(
        name=user_in.name,
        email=user_in.email,
        password_hash=hash_password(user_in.password),
        role=UserRole.STUDENT.value,
        preferred_language=user_in.preferred_language
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    
    token = create_access_token({"sub": new_user.email, "role": new_user.role})
    return {"access_token": token, "token_type": "bearer", "user": new_user}

@app.post("/api/auth/login", response_model=Token)
async def login(user_in: UserLogin, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == user_in.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(user_in.password, user.password_hash):
        raise HTTPException(status_code=400, detail="Incorrect email or password")
        
    token = create_access_token({"sub": user.email, "role": user.role})
    return {"access_token": token, "token_type": "bearer", "user": user}

@app.get("/api/auth/me", response_model=UserResponse)
async def get_me(user: User = Depends(get_current_user)):
    return user

# ---------------------------------------------------------------------------
# Course Catalog Router
# ---------------------------------------------------------------------------
@app.get("/api/courses", response_model=List[CourseResponse])
async def list_courses(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Course).order_by(Course.created_at.desc()))
    return result.scalars().all()

@app.get("/api/courses/{course_id}", response_model=CourseWithVideosResponse)
async def get_course_details(course_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Course).where(Course.id == course_id))
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    
    # Fetch videos in order with eagerly loaded relations
    result_v = await db.execute(
        select(Video)
        .where(Video.course_id == course_id)
        .options(selectinload(Video.subtitles), selectinload(Video.audio_tracks))
        .order_by(Video.order_index.asc())
    )
    videos = result_v.scalars().all()
    course.videos = videos
    return course

@app.post("/api/courses", response_model=CourseResponse)
async def create_course(
    title: str = Form(...),
    description: str = Form(...),
    instructor: str = Form(...),
    category: str = Form(...),
    difficulty: str = Form(...),
    thumbnail_url: Optional[str] = Form(None),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    course = Course(
        title=title,
        description=description,
        instructor=instructor,
        category=category,
        difficulty=difficulty,
        thumbnail_url=thumbnail_url
    )
    db.add(course)
    await db.commit()
    await db.refresh(course)
    return course

# ---------------------------------------------------------------------------
# Admin Video Upload Flow
# ---------------------------------------------------------------------------
@app.post("/api/courses/{course_id}/videos")
async def upload_course_video(
    course_id: str,
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    description: Optional[str] = Form(None),
    order_index: int = Form(1),
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db)
):
    # Check if course exists
    result_c = await db.execute(select(Course).where(Course.id == course_id))
    if not result_c.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Course not found")

    content = await file.read()
    if len(content) > 100 * 1024 * 1024:  # 100 MB limit
        raise HTTPException(status_code=413, detail="Video exceeds 100 MB limit")

    ext = os.path.splitext(file.filename or "lesson.mp4")[1]
    video_uuid = str(uuid.uuid4())
    saved_name = f"video_{video_uuid}{ext}"
    filepath = os.path.join(UPLOAD_DIR, saved_name)
    
    with open(filepath, "wb") as f:
        f.write(content)

    # 1. Create Video Record
    new_video = Video(
        id=video_uuid,
        course_id=course_id,
        title=title,
        description=description,
        order_index=order_index,
        video_url=saved_name,
        duration=0  # will be computed in pipeline
    )
    db.add(new_video)
    await db.flush()

    # 2. Create Background Job Tracker
    job_uuid = str(uuid.uuid4())
    job = Job(
        id=job_uuid,
        video_id=video_uuid,
        filename=file.filename or "untitled",
        status=JobStatus.QUEUED.value,
        progress=0,
        source_lang="en",
        target_lang="all",  # Translate into all supported languages
        video_metadata={"size_bytes": len(content), "extension": ext, "saved_as": saved_name}
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    # 3. Trigger translation + dubbing background pipeline
    background_tasks.add_task(run_pipeline, job_uuid, ["en", "hi", "ta", "te", "es", "hinglish", "tanglish"])

    return {"message": "Video uploaded successfully. AI Pipeline queued.", "video_id": video_uuid, "job_id": job_uuid}

# ---------------------------------------------------------------------------
# Student Custom Video Translation Tool
# ---------------------------------------------------------------------------
@app.post("/api/videos/custom")
async def upload_custom_video(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    description: Optional[str] = Form(None),
    target_lang: str = Form("en"),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    content = await file.read()
    if len(content) > 100 * 1024 * 1024:  # 100 MB limit
        raise HTTPException(status_code=413, detail="Video exceeds 100 MB limit")

    ext = os.path.splitext(file.filename or "custom.mp4")[1]
    video_uuid = str(uuid.uuid4())
    saved_name = f"custom_{video_uuid}{ext}"
    filepath = os.path.join(UPLOAD_DIR, saved_name)
    
    with open(filepath, "wb") as f:
        f.write(content)

    # 1. Create Video Record (course_id is None, user_id is set)
    new_video = Video(
        id=video_uuid,
        course_id=None,
        user_id=user.id,
        title=title,
        description=description,
        order_index=0,
        video_url=saved_name,
        duration=0
    )
    db.add(new_video)
    await db.flush()

    # 2. Create Background Job Tracker
    job_uuid = str(uuid.uuid4())
    job = Job(
        id=job_uuid,
        video_id=video_uuid,
        filename=file.filename or "untitled",
        status=JobStatus.QUEUED.value,
        progress=0,
        source_lang="en",
        target_lang=target_lang,
        video_metadata={"size_bytes": len(content), "extension": ext, "saved_as": saved_name}
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    # 3. Trigger translation + dubbing background pipeline (only translate original + target language!)
    pipeline_langs = ["en"]
    if target_lang != "en":
        pipeline_langs.append(target_lang)
    background_tasks.add_task(run_pipeline, job_uuid, pipeline_langs)

    return {"message": "Custom video uploaded. Pipeline queued.", "video_id": video_uuid, "job_id": job_uuid}

@app.get("/api/videos/custom", response_model=List[VideoResponse])
async def list_custom_videos(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(Video)
        .where(Video.user_id == user.id)
        .options(selectinload(Video.subtitles), selectinload(Video.audio_tracks))
        .order_by(Video.created_at.desc())
    )
    return result.scalars().all()

# ---------------------------------------------------------------------------
# Video Progress Router
# ---------------------------------------------------------------------------
@app.post("/api/progress", response_model=ProgressResponse)
async def update_progress(
    progress_in: ProgressUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    # Check if progress record exists
    result = await db.execute(
        select(VideoProgress)
        .where(VideoProgress.user_id == user.id, VideoProgress.video_id == progress_in.video_id)
    )
    progress = result.scalar_one_or_none()
    
    if progress:
        progress.watch_time = progress_in.watch_time
        progress.completed = progress_in.completed
    else:
        progress = VideoProgress(
            user_id=user.id,
            video_id=progress_in.video_id,
            watch_time=progress_in.watch_time,
            completed=progress_in.completed
        )
        db.add(progress)
        
    await db.commit()
    await db.refresh(progress)
    return progress

# ---------------------------------------------------------------------------
# RAG AI Doubt Panel Backend
# ---------------------------------------------------------------------------
def vtt_time_to_seconds(t_str: str) -> float:
    try:
        parts = t_str.strip().replace(",", ".").split(":")
        if len(parts) == 3:
            h, m, s = parts
            return int(h) * 3600 + int(m) * 60 + float(s)
        elif len(parts) == 2:
            m, s = parts
            return int(m) * 60 + float(s)
    except Exception:
        pass
    return 0.0

def parse_vtt_context(vtt_path: str, target_time: float, window_seconds: float = 45.0) -> str:
    """Parses VTT files and extracts subtitle blocks surrounding target_time."""
    if not os.path.exists(vtt_path):
        return ""

    context_lines = []
    try:
        with open(vtt_path, "r", encoding="utf-8") as f:
            content = f.read()
        
        # Split into blocks (separated by blank lines)
        blocks = content.strip().split("\n\n")
        
        for block in blocks:
            lines = [l.strip() for l in block.split("\n") if l.strip()]
            if len(lines) >= 2:
                # Find the line with the timestamp arrow
                time_line = None
                text_start_idx = 1
                
                # Sometime VTT has index as line 0, so check line 0 or 1
                if "-->" in lines[0]:
                    time_line = lines[0]
                    text_start_idx = 1
                elif len(lines) >= 3 and "-->" in lines[1]:
                    time_line = lines[1]
                    text_start_idx = 2
                
                if time_line:
                    times = time_line.split("-->")
                    start_sec = vtt_time_to_seconds(times[0])
                    
                    if (start_sec >= target_time - window_seconds) and (start_sec <= target_time + window_seconds):
                        time_str = f"[{int(start_sec // 60):02d}:{int(start_sec % 60):02d}]"
                        text = " ".join(lines[text_start_idx:])
                        context_lines.append(f"{time_str} {text}")
    except Exception as e:
        print(f"Error parsing VTT context: {e}")
    
    return "\n".join(context_lines)

@app.post("/api/tutor/ask", response_model=TutorAskResponse)
async def ask_ai_tutor(
    req: TutorAskRequest,
    x_gemini_key: Optional[str] = Header(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    # Fetch Video & Course
    res_v = await db.execute(select(Video).where(Video.id == req.video_id))
    video = res_v.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
        
    res_c = await db.execute(select(Course).where(Course.id == video.course_id))
    course = res_c.scalar_one_or_none()
    
    # Attempt to locate the subtitle file. Use the user's preferred language, fallback to English.
    lang = user.preferred_language or "en"
    res_sub = await db.execute(
        select(Subtitle)
        .where(Subtitle.video_id == req.video_id, Subtitle.language_code == lang)
        .order_by(Subtitle.created_at.desc())
    )
    subtitle = res_sub.scalars().first()
    
    if not subtitle:
        # Fallback to English subtitles
        res_sub_en = await db.execute(
            select(Subtitle)
            .where(Subtitle.video_id == req.video_id, Subtitle.language_code == "en")
            .order_by(Subtitle.created_at.desc())
        )
        subtitle = res_sub_en.scalars().first()
        
    context_text = ""
    if subtitle:
        vtt_path = os.path.join(UPLOAD_DIR, subtitle.file_path)
        context_text = parse_vtt_context(vtt_path, req.timestamp, window_seconds=45.0)

    # Use Grok completions via xAI API Key
    xai_api_key = os.getenv("XAI_API_KEY", "")
    answer = ""
    context_used = f"Course: {course.title if course else 'Unknown'} | Video: {video.title} | Timestamp: {int(req.timestamp)}s"
    
    prompt = f"""
    You are a helpful, smart, and witty EdTech AI tutor (Grok-style) for Trilingo.
    The student is currently watching a lesson titled "{video.title}" in the course "{course.title if course else ''}".
    They paused the video at {int(req.timestamp // 60)} minutes and {int(req.timestamp % 60)} seconds and asked a doubt.
    
    Here is the temporal transcript context from the video around that time (±45 seconds):
    ---
    {context_text if context_text else "[No speech detected in this segment]"}
    ---
    
    Student's Question:
    "{req.question}"
    
    Please answer their doubt accurately and contextually based on the course topic and what was discussed in the video snippet. Keep your answer engaging, clear, and concise.
    """

    if xai_api_key:
        try:
            import httpx
            with httpx.Client(timeout=45.0) as client:
                response = client.post(
                    "https://api.x.ai/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {xai_api_key}",
                        "Content-Type": "application/json"
                    },
                    json={
                        "model": "grok-beta",
                        "messages": [
                            {"role": "system", "content": "You are a helpful, smart, and witty EdTech AI tutor (Grok-style) for Trilingo."},
                            {"role": "user", "content": prompt}
                        ],
                        "temperature": 0.7
                    }
                )
                if response.status_code == 200:
                    answer = response.json()["choices"][0]["message"]["content"].strip()
                else:
                    print(f"xAI API non-200 code: {response.status_code} - {response.text}")
        except Exception as e:
            print(f"xAI API Error: {e}, falling back to Gemini...")

    # Fallback to Gemini if Grok fails
    if not answer:
        api_key = x_gemini_key or os.getenv("GEMINI_API_KEY")
        if api_key:
            try:
                genai.configure(api_key=api_key)
                model = genai.GenerativeModel("gemini-1.5-flash")
                response = model.generate_content(prompt)
                answer = response.text.strip()
            except Exception as e:
                print(f"Gemini Tutor Fallback Error: {e}")
            
    if not answer:
        # Structured mock fallback when API key is missing
        time_str = f"{int(req.timestamp // 60):02d}:{int(req.timestamp % 60):02d}"
        answer = (
            f"Hello! I am your AI Tutor. I see you're watching **{video.title}** and had a question at timestamp **{time_str}**.\n\n"
            f"Regarding your question: *\"{req.question}\"*\n\n"
        )
        if context_text:
            answer += (
                f"Based on the transcript context at this point of the video:\n"
                f"> *\"{context_text.replace(chr(10), ' ')}\"*\n\n"
                f"The instructor is explaining the foundation of this topic. In a production pipeline, this is critical because it ensures reliability and speed. "
            )
        else:
            answer += "At this segment of the video, we are introducing key terminology. "
            
        answer += "\n\n*(Note: Set the `GEMINI_API_KEY` environment variable in the backend to enable live, fully customized AI answers!)*"

    # Save to Doubt History
    doubt = AIDoubt(
        user_id=user.id,
        video_id=req.video_id,
        question=req.question,
        answer=answer,
        timestamp=req.timestamp
    )
    db.add(doubt)
    await db.commit()
    
    return {"answer": answer, "context_used": context_used}

@app.get("/api/tutor/history/{video_id}", response_model=List[DoubtResponse])
async def get_doubt_history(video_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(AIDoubt)
        .where(AIDoubt.video_id == video_id, AIDoubt.user_id == user.id)
        .order_by(AIDoubt.created_at.asc())
    )
    return result.scalars().all()

# ---------------------------------------------------------------------------
# Jobs Monitor Router
# ---------------------------------------------------------------------------
@app.get("/api/jobs", response_model=List[JobResponse])
async def list_jobs(admin: User = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Job).order_by(Job.created_at.desc()))
    return result.scalars().all()

@app.get("/api/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(job_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job

@app.delete("/api/jobs/{job_id}")
async def delete_job(job_id: str, admin: User = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    await db.execute(delete(Job).where(Job.id == job_id))
    await db.commit()
    return {"message": "Job deleted from queue"}

# ---------------------------------------------------------------------------
# Serve Media Files
# ---------------------------------------------------------------------------
def vtt_to_srt(vtt_path: str, srt_path: str):
    with open(vtt_path, "r", encoding="utf-8") as f:
        lines = f.readlines()
        
    srt_lines = []
    block_num = 1
    i = 0
    
    # Skip WEBVTT header
    while i < len(lines) and (lines[i].strip() == "" or "WEBVTT" in lines[i]):
        i += 1
        
    while i < len(lines):
        line = lines[i].strip()
        if "-->" in line:
            # Replace dot with comma for SRT milliseconds
            time_line = line.replace(".", ",")
            srt_lines.append(f"{block_num}\n")
            srt_lines.append(f"{time_line}\n")
            block_num += 1
            
            i += 1
            text_block = []
            while i < len(lines) and lines[i].strip() != "":
                text_block.append(lines[i])
                i += 1
            srt_lines.extend(text_block)
            srt_lines.append("\n")
        else:
            i += 1
            
    with open(srt_path, "w", encoding="utf-8") as f:
        f.writelines(srt_lines)

@app.get("/api/videos/{video_id}/download-video")
async def download_video(
    video_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(Video).where(Video.id == video_id))
    video = result.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
        
    multitrack_filename = f"{video.id}_multitrack.mp4"
    filepath = os.path.join(UPLOAD_DIR, multitrack_filename)
    
    if not os.path.exists(filepath):
        original_path = os.path.join(UPLOAD_DIR, video.video_url)
        if os.path.exists(original_path):
            return FileResponse(original_path, filename=f"{video.title}_original.mp4")
        raise HTTPException(status_code=404, detail="Video files not found")
        
    return FileResponse(filepath, filename=f"{video.title}_multitrack.mp4")

@app.get("/api/videos/{video_id}/download-subtitles")
async def download_subtitles(
    video_id: str,
    lang: str = "en",
    format: str = "vtt",
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(Subtitle)
        .where(Subtitle.video_id == video_id, Subtitle.language_code == lang)
        .order_by(Subtitle.created_at.desc())
    )
    sub = result.scalars().first()
    if not sub:
        result_en = await db.execute(
            select(Subtitle)
            .where(Subtitle.video_id == video_id, Subtitle.language_code == "en")
            .order_by(Subtitle.created_at.desc())
        )
        sub = result_en.scalars().first()
        
    if not sub:
        raise HTTPException(status_code=404, detail="Subtitles not found for this video")
        
    vtt_filename = sub.file_path
    vtt_filepath = os.path.join(UPLOAD_DIR, vtt_filename)
    if not os.path.exists(vtt_filepath):
        raise HTTPException(status_code=404, detail="Subtitle file not found on disk")
        
    if format.lower() == "srt":
        srt_filename = vtt_filename.replace(".vtt", ".srt")
        srt_filepath = os.path.join(UPLOAD_DIR, srt_filename)
        if not os.path.exists(srt_filepath):
            try:
                vtt_to_srt(vtt_filepath, srt_filepath)
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"Failed to convert subtitle to SRT: {e}")
        return FileResponse(srt_filepath, filename=srt_filename)
        
    return FileResponse(vtt_filepath, filename=vtt_filename)

@app.get("/files/{filename}")
async def serve_file(filename: str):
    filepath = os.path.join(UPLOAD_DIR, filename)
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(filepath)

@app.get("/")
async def root_health_check():
    return {
        "status": "Online",
        "service": "AI Multilingual EdTech API",
        "docs": "http://localhost:8000/docs"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)