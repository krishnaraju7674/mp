import os
from pathlib import Path
from dotenv import dotenv_values
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# Support PostgreSQL or SQLite fallback for zero-setup execution
DEFAULT_SQLITE_PATH = Path(__file__).resolve().with_name("sepsis_cdss.db")
config = dotenv_values(Path(__file__).with_name(".env"), interpolate=False)
DATABASE_URL = os.getenv("DATABASE_URL") or config.get("DATABASE_URL") or f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"
url = make_url(DATABASE_URL)
if url.get_backend_name() == "postgresql":
    url = url.set(drivername="postgresql+psycopg")
    engine = create_engine(
        url, pool_pre_ping=True, pool_size=4, max_overflow=2, hide_parameters=True,
        connect_args={"sslmode": "require", "connect_timeout": 10},
    )

    @event.listens_for(engine, "connect", insert=True)
    def select_private_schema(connection, record):
        with connection.cursor() as cursor:
            cursor.execute("SET search_path TO cdss")
            cursor.execute("SET extra_float_digits TO 3")
        connection.commit()
else:
    engine = create_engine(url, connect_args={"check_same_thread": False})

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
