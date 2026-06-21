import asyncio
import sys
import os

# Ensure backend directory is in path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import async_session
from sqlalchemy import update, delete
from models import Job, Subtitle, AudioTrack
from pipeline import run_pipeline

async def main():
    job_id = "4a88a42a-66b5-4beb-a0b1-64063407333f"
    video_id = "9d0b1182-1f7b-49b9-a452-76b72fc74b94"
    
    print(f"--- Cleaning up old database records for tanglish on video {video_id} ---")
    async with async_session() as session:
        # Delete existing subtitle/audio track records for 'tanglish' so we can rebuild them
        await session.execute(
            delete(Subtitle)
            .where(Subtitle.video_id == video_id, Subtitle.language_code == 'tanglish')
        )
        await session.execute(
            delete(AudioTrack)
            .where(AudioTrack.video_id == video_id, AudioTrack.language_code == 'tanglish')
        )
        await session.execute(
            update(Job)
            .where(Job.id == job_id)
            .values(status="queued", progress=0)
        )
        await session.commit()
        
    print(f"--- Running pipeline for Job {job_id} into [en, tanglish] ---")
    await run_pipeline(job_id, ["en", "tanglish"])
    print("--- Pipeline processing complete ---")

if __name__ == "__main__":
    asyncio.run(main())
