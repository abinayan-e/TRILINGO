import asyncio
import sys
import os

# Ensure backend directory is in path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import async_session
from sqlalchemy import update
from models import Job
from pipeline import run_pipeline

async def main():
    job_id = "4a88a42a-66b5-4beb-a0b1-64063407333f"
    print(f"--- Resetting Job {job_id} to queued ---")
    
    async with async_session() as session:
        await session.execute(
            update(Job)
            .where(Job.id == job_id)
            .values(status="queued", progress=0)
        )
        await session.commit()
        
    print(f"--- Running pipeline for Job {job_id} ---")
    # Run the pipeline with English and Tamil
    await run_pipeline(job_id, ["en", "ta"])
    print("--- Done ---")

if __name__ == "__main__":
    asyncio.run(main())
