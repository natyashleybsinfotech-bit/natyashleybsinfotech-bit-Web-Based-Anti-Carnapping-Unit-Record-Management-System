import argparse
import getpass
import os

import bcrypt
import MySQLdb
from dotenv import load_dotenv


def main():
    parser = argparse.ArgumentParser(description="Create an initial admin account")
    parser.add_argument("--username", default="admin")
    parser.add_argument("--full-name", default="System Admin")
    parser.add_argument("--email", default="admin@mpd.gov.ph")
    args = parser.parse_args()

    password = getpass.getpass("Admin password: ")
    if not password:
        parser.error("A password is required")

    load_dotenv()
    connection = MySQLdb.connect(
        host=os.getenv("MYSQL_HOST", "localhost"),
        user=os.getenv("MYSQL_USER", "root"),
        passwd=os.getenv("MYSQL_PASSWORD", ""),
        db=os.getenv("MYSQL_DB", "carnapping_db"),
    )

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM users WHERE username=%s", (args.username,))
        if cursor.fetchone():
            parser.error(f"Username '{args.username}' already exists")

        password_hash = bcrypt.hashpw(
            password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")
        cursor.execute(
            """
            INSERT INTO users
                (full_name, email, role, password_hash, username, is_active, force_password_change)
            VALUES (%s, %s, 'admin', %s, %s, 1, 0)
            """,
            (args.full_name, args.email, password_hash, args.username),
        )
        connection.commit()
        print(f"Admin '{args.username}' created successfully.")
    finally:
        connection.close()


if __name__ == "__main__":
    main()
