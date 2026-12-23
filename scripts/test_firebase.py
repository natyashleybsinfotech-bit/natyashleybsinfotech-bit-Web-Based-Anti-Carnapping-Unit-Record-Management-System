import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.firebase_sync import init_firebase, sync_case


def main():
    if not init_firebase():
        raise SystemExit("Firebase sync is disabled or credentials are unavailable.")

    test_case = {
        "reference_no": "TEST-SYNC-001",
        "complainant_name": "Juan Dela Cruz",
        "complainant_email": "juan@example.com",
        "complainant_address": "Ermita, Manila",
        "incident_location": "Rizal Park",
        "vehicle_type": "Motor",
        "vehicle_details": "Honda Click 125i, Black",
        "status": "Unsolved",
        "narrative": "Automated Firebase connectivity test.",
        "created_at": datetime.now().isoformat(),
    }

    if not sync_case("TEST-SYNC-001", test_case):
        raise SystemExit("Firebase test write failed.")

    print("Firebase connectivity test passed.")


if __name__ == "__main__":
    main()
