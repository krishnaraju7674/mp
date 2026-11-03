import getpass

from database import Base, SessionLocal, engine
import models
from security import hash_password


def main() -> None:
    email = input("Administrator email: ").strip().lower()
    name = input("Administrator name: ").strip()
    password = getpass.getpass("Password (at least 12 characters): ")
    confirmation = getpass.getpass("Confirm password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    try:
        password_hash = hash_password(password)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        if db.query(models.User).filter(models.User.email == email).first():
            raise SystemExit("An account with that email already exists.")
        db.add(models.User(
            name=name,
            email=email,
            password_hash=password_hash,
            role="admin",
            department="Hospital Operations",
        ))
        db.commit()
    print(f"Administrator account created for {email}.")


if __name__ == "__main__":
    main()
