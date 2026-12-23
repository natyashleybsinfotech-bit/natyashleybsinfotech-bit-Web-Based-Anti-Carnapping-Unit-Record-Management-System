#!/usr/bin/env python3

import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from app import create_app, mysql
from app.utils.helpers import generate_reference, get_ph_datetime
from app.utils.timezone import format_ph_datetime, get_ph_datetime_str


def main():
    app = create_app()
    assert app.config["TIMEZONE"] == "Asia/Manila"

    ph_now = datetime.now(ZoneInfo("Asia/Manila"))
    assert ph_now.strftime("%z") == "+0800"

    ph_datetime = get_ph_datetime()
    assert ph_datetime.tzinfo == ZoneInfo("Asia/Manila")
    assert generate_reference().startswith("CAR-")

    assert get_ph_datetime_str()
    assert format_ph_datetime(datetime.now(ZoneInfo("UTC")))

    with app.app_context():
        cursor = mysql.connection.cursor()
        cursor.execute("SET time_zone='+08:00'")
        cursor.execute("SELECT NOW(), @@session.time_zone")
        database_time, database_timezone = cursor.fetchone()
        cursor.close()

    assert database_time is not None
    assert database_timezone == "+08:00"
    print("Philippines timezone checks passed.")


if __name__ == "__main__":
    main()
