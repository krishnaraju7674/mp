"""Copy the active local database once, with a verified backup and atomic cutover."""
import sqlite3
from datetime import datetime

from sqlalchemy import create_engine, select, text

import models
from database import Base, DEFAULT_SQLITE_PATH, engine
from security import hash_password


def migrate():
    if engine.dialect.name != "postgresql":
        raise RuntimeError("Configure the PostgreSQL DATABASE_URL first.")
    backup = DEFAULT_SQLITE_PATH.with_name(f"before-cloud-{datetime.now():%Y%m%d%H%M%S}.db")
    with sqlite3.connect(DEFAULT_SQLITE_PATH.as_uri() + "?mode=ro", uri=True) as source:
        with sqlite3.connect(backup) as snapshot:
            source.backup(snapshot)
            if snapshot.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise RuntimeError("Backup integrity check failed.")
            if snapshot.execute("PRAGMA foreign_key_check").fetchone():
                raise RuntimeError("SQLite contains broken references.")
    print("Backup:", backup.name, flush=True)
    local = create_engine(f"sqlite:///{backup.as_posix()}")
    with local.connect() as source, engine.begin() as target:
        target.execute(text("CREATE SCHEMA IF NOT EXISTS cdss"))
        target.execute(text("REVOKE ALL ON SCHEMA cdss FROM PUBLIC, anon, authenticated"))
        if target.scalar(text("SELECT current_schema()")) != "cdss":
            raise RuntimeError("Wrong target schema.")
        if target.scalar(text("SELECT count(*) FROM pg_tables WHERE schemaname='cdss'")):
            raise RuntimeError("Target already contains tables. Refusing to overwrite them.")
        Base.metadata.create_all(target, checkfirst=False)
        for table in Base.metadata.sorted_tables:
            rows = [dict(row) for row in source.execute(select(table)).mappings()]
            if table is models.User.__table__:
                for row in rows:
                    password = row["password_hash"]
                    if password != "supabase" and not password.startswith("pbkdf2_sha256$"):
                        row["password_hash"] = hash_password(password)
            if rows:
                target.execute(table.insert(), rows)
            copied = {row["id"]: dict(row) for row in target.execute(select(table)).mappings()}
            if copied != {row["id"]: row for row in rows}:
                for row in rows:
                    saved = copied[row["id"]]
                    for field, value in row.items():
                        if saved[field] != value:
                            print(field, type(value).__name__, type(saved[field]).__name__)
                raise RuntimeError(f"Copy verification failed for {table.name}")
            print(table.name, len(rows), flush=True)
        target.execute(text("REVOKE ALL ON ALL TABLES IN SCHEMA cdss FROM PUBLIC, anon, authenticated"))


if __name__ == "__main__":
    migrate()
