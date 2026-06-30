"""
SQLAlchemy engine and session factory.

Connection parameters are read from environment variables (see config.py):
  PG_HOST, PG_PORT, PG_USER, PG_PASSWORD, PG_DATABASE
"""

from __future__ import annotations

from contextlib import contextmanager
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from config import CONFIG


class Base(DeclarativeBase):
    pass


def _pg_connect_kwargs(dbname: str) -> dict:
    kwargs = {
        "host": CONFIG.PG_HOST,
        "port": CONFIG.PG_PORT,
        "user": CONFIG.PG_USER,
        "password": CONFIG.PG_PASSWORD,
        "dbname": dbname,
    }
    if CONFIG.PG_SSLMODE:
        kwargs["sslmode"] = CONFIG.PG_SSLMODE
    return kwargs


def _database_url(database: str | None = None) -> str:
    db = database or CONFIG.PG_DATABASE
    url = (
        f"postgresql+psycopg2://{CONFIG.PG_USER}:{CONFIG.PG_PASSWORD}"
        f"@{CONFIG.PG_HOST}:{CONFIG.PG_PORT}/{db}"
    )
    if CONFIG.PG_SSLMODE:
        url += f"?sslmode={CONFIG.PG_SSLMODE}"
    return url


def ensure_database() -> None:
    """Create the target database if PostgreSQL is reachable but the DB is missing."""
    import psycopg2
    from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

    try:
        psycopg2.connect(**_pg_connect_kwargs(CONFIG.PG_DATABASE)).close()
        return
    except psycopg2.OperationalError as exc:
        if "does not exist" not in str(exc):
            raise

    admin = psycopg2.connect(**_pg_connect_kwargs("postgres"))
    admin.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
    try:
        with admin.cursor() as cur:
            cur.execute(f'CREATE DATABASE "{CONFIG.PG_DATABASE}"')
        print(f"[db] created database {CONFIG.PG_DATABASE!r}")
    finally:
        admin.close()


engine = create_engine(
    _database_url(),
    pool_size=5,
    max_overflow=10,
    pool_pre_ping=True,
    echo=CONFIG.PG_ECHO,
)

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def init_db() -> None:
    """Create the database (if needed) and all tables from ORM models."""
    ensure_database()
    import db.models  # noqa: F401

    Base.metadata.create_all(bind=engine)


@contextmanager
def get_session() -> Generator[Session, None, None]:
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
