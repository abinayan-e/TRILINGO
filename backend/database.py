import os
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import select

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./localization.db")

engine = create_async_engine(DATABASE_URL, echo=False)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

from sqlalchemy import event
@event.listens_for(engine.sync_engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.close()


class Base(DeclarativeBase):
    pass


async def init_db():
    """Create all tables and seed initial courses if empty."""
    async with engine.begin() as conn:
        from models import User, Course, Video, Subtitle, AudioTrack, Enrollment, VideoProgress, AIDoubt, Job
        await conn.run_sync(Base.metadata.create_all)

    # Seed data
    async with async_session() as session:
        try:
            # Check if courses already exist
            result = await session.execute(select(Course))
            existing_courses = result.scalars().all()
            if not existing_courses:
                print("--- Seeding 10 Career-Oriented Courses ---")
                courses_to_seed = [
                    {
                        "title": "Cloud Infrastructure & DevOps",
                        "description": "Master AWS, Docker, Kubernetes, and CI/CD pipelines to build scalable cloud architectures.",
                        "instructor": "Sarah Jenkins",
                        "category": "Cloud & DevOps",
                        "difficulty": "Intermediate",
                        "thumbnail_url": "https://images.unsplash.com/photo-1600132806370-bf17e65e942f?w=500&q=80"
                    },
                    {
                        "title": "Advanced Data Analytics & AI",
                        "description": "Unlock business value with SQL, Pandas, Seaborn, and machine learning predictive models.",
                        "instructor": "Dr. Alex Rivera",
                        "category": "Data Science",
                        "difficulty": "Advanced",
                        "thumbnail_url": "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=500&q=80"
                    },
                    {
                        "title": "Full-Stack Web Development",
                        "description": "Build modern web apps from scratch using React, Vite, FastAPI, PostgreSQL, and Tailwind CSS.",
                        "instructor": "Michael Chen",
                        "category": "Development",
                        "difficulty": "Beginner",
                        "thumbnail_url": "https://images.unsplash.com/photo-1581291518633-83b4ebd1d83e?w=500&q=80"
                    },
                    {
                        "title": "Cybersecurity & Ethical Hacking",
                        "description": "Learn penetration testing, cryptography, threat modeling, and network security defense mechanisms.",
                        "instructor": "Emily Watson",
                        "category": "Security",
                        "difficulty": "Advanced",
                        "thumbnail_url": "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=500&q=80"
                    },
                    {
                        "title": "Mobile App Development (Flutter)",
                        "description": "Create high-performance, native iOS and Android apps using Google's Flutter and Dart framework.",
                        "instructor": "David Kim",
                        "category": "Development",
                        "difficulty": "Intermediate",
                        "thumbnail_url": "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=500&q=80"
                    },
                    {
                        "title": "Machine Learning & Deep Learning",
                        "description": "Train neural networks with TensorFlow and PyTorch for computer vision and NLP applications.",
                        "instructor": "Dr. Sophia Vance",
                        "category": "Artificial Intelligence",
                        "difficulty": "Advanced",
                        "thumbnail_url": "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500&q=80"
                    },
                    {
                        "title": "Product Management & Strategy",
                        "description": "Define product roadmaps, run agile sprints, analyze user metrics, and lead product launches.",
                        "instructor": "Marcus Brody",
                        "category": "Product",
                        "difficulty": "Beginner",
                        "thumbnail_url": "https://images.unsplash.com/photo-1531403009284-440f080d1e12?w=500&q=80"
                    },
                    {
                        "title": "Blockchain & Smart Contracts",
                        "description": "Develop decentralized applications and secure Ethereum smart contracts using Solidity.",
                        "instructor": "Vikram Patel",
                        "category": "Web3",
                        "difficulty": "Advanced",
                        "thumbnail_url": "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=500&q=80"
                    },
                    {
                        "title": "UI/UX Design & Design Systems",
                        "description": "Master user research, wireframing, high-fidelity layouts, and components inside Figma.",
                        "instructor": "Elena Rostova",
                        "category": "Design",
                        "difficulty": "Beginner",
                        "thumbnail_url": "https://images.unsplash.com/photo-1586717791821-3f44a563fa4c?w=500&q=80"
                    },
                    {
                        "title": "Python for Financial Engineering",
                        "description": "Build algorithmic trading strategies, simulate risk, and analyze stock portfolios using Python.",
                        "instructor": "Christian Becker",
                        "category": "Finance",
                        "difficulty": "Intermediate",
                        "thumbnail_url": "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=500&q=80"
                    }
                ]

                # Create Course objects
                for c_data in courses_to_seed:
                    course = Course(
                        title=c_data["title"],
                        description=c_data["description"],
                        instructor=c_data["instructor"],
                        category=c_data["category"],
                        difficulty=c_data["difficulty"],
                        thumbnail_url=c_data["thumbnail_url"]
                    )
                    session.add(course)
                    await session.flush()  # populate course.id

                    # Seed 1 default video lesson for each course
                    video = Video(
                        course_id=course.id,
                        title=f"Introduction to {course.title}",
                        description=f"In this introductory session, we explore the core principles of {course.title} and discuss the road ahead.",
                        order_index=1,
                        video_url="test.mp4", # Seeded file
                        duration=15
                    )
                    session.add(video)
                
                await session.commit()
                print("--- Seeding Complete! ---")
        except Exception as e:
            print(f"Error seeding database: {e}")
            await session.rollback()


async def get_db():
    """Dependency that yields an async DB session."""
    async with async_session() as session:
        yield session
