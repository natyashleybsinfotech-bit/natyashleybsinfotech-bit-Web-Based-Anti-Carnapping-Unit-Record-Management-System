"""
REST API Blueprint — JSON endpoints for the React frontend.

All endpoints live under /api/ and return JSON.  Session-based auth
(Flask session cookies) is retained so the React frontend can
authenticate via /api/auth/login and use cookies for subsequent calls.

The legacy Flask page routes are intentionally not registered; React is the
only user-facing frontend.
"""

from flask import (
    Blueprint,
    request,
    session,
    current_app,
    jsonify,
    send_file,
)
from app import mysql
from .utils.auth import login_required, role_required
from .utils.helpers import generate_reference, generate_qr
from .services.mailer import send_reference_email
from .services.mailer import send_password_reset_email
from .services.pdf_service import generate_reference_pdf
from .services.firebase_sync import (
    sync_case,
    sync_user,
    sync_activity_log,
    sync_receipt,
    sync_complainant,
    is_ready as firebase_ready,
)
from .services.database_export_service import (
    export_database_csv,
    export_database_excel,
    export_database_pdf,
    export_database_sql,
)
import MySQLdb
import bcrypt
import re
import secrets
import string
from datetime import datetime, date

api = Blueprint("api", __name__, url_prefix="/api")


# ───────────────────────────────────────────
# Helpers (same logic as routes.py)
# ───────────────────────────────────────────
def _log_activity(user_id, action, description):
    """Log an activity and sync to Firebase."""
    try:
        cur = mysql.connection.cursor()
        cur.execute(
            "INSERT INTO activity_logs (user_id, action, description) VALUES (%s, %s, %s)",
            (user_id, action, description),
        )
        log_id = cur.lastrowid
        cur.execute("SELECT created_at FROM activity_logs WHERE id=%s", (log_id,))
        created_at_row = cur.fetchone()
        mysql.connection.commit()
        cur.close()

        if firebase_ready():
            activity_data = {
                "id": log_id,
                "user_id": user_id,
                "action": action,
                "description": description,
                "created_at": (
                    created_at_row[0].isoformat()
                    if created_at_row and created_at_row[0]
                    else datetime.now().isoformat()
                ),
            }
            sync_activity_log(log_id, activity_data)
    except Exception as e:
        print("API LOG ACTIVITY ERROR:", e)


def _assign_round_robin():
    """Sequential round-robin officer assignment."""
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT id FROM users
            WHERE role = 'officer' AND is_active = 1
            ORDER BY id ASC
        """)
        officers = [row[0] for row in cur.fetchall()]
        if not officers:
            cur.close()
            return None

        cur.execute("""
            SELECT assigned_officer_id FROM cases
            WHERE assigned_officer_id IS NOT NULL
            ORDER BY id DESC LIMIT 1
        """)
        last = cur.fetchone()
        cur.close()

        if not last or last[0] not in officers:
            return officers[0]

        idx = officers.index(last[0])
        return officers[(idx + 1) % len(officers)]
    except Exception as e:
        print("API ROUND ROBIN ERROR:", e)
        return None


def _generate_secure_password(length=12):
    """Generate a cryptographically-secure random password."""
    if length < 4:
        raise ValueError("Password length must be at least 4 characters")

    upper = string.ascii_uppercase
    lower = string.ascii_lowercase
    digits = string.digits
    symbols = "!@#$%&*"
    alphabet = upper + lower + digits + symbols
    password = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(symbols),
    ]
    password.extend(secrets.choice(alphabet) for _ in range(length - len(password)))
    secrets.SystemRandom().shuffle(password)
    return "".join(password)


def _sanitize_string(value, max_len=255):
    """Sanitize a string input: strip, truncate, remove control chars."""
    if value is None or not isinstance(value, str):
        return ""
    value = value.strip()
    # Remove control characters except newline/tab
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value)
    return value[:max_len]


def _validate_date_range(start_str, end_str):
    """Validate optional ISO date filters and return their parsed values."""
    try:
        start = date.fromisoformat(start_str) if start_str else None
        end = date.fromisoformat(end_str) if end_str else None
        if start_str and start.isoformat() != start_str:
            return False, "start_date must use YYYY-MM-DD format"
        if end_str and end.isoformat() != end_str:
            return False, "end_date must use YYYY-MM-DD format"
        if start and end and start > end:
            return False, "start_date must be before or equal to end_date"
        return True, (start, end)
    except (ValueError, TypeError):
        return False, "Dates must use YYYY-MM-DD format"


def _parse_pagination(args, default_per_page):
    """Parse bounded pagination parameters, returning an error for bad input."""
    try:
        page = int(args.get("page", 1))
        per_page = int(args.get("per_page", default_per_page))
    except (TypeError, ValueError):
        return None, None
    if page < 1 or per_page < 1:
        return None, None
    return page, min(per_page, 100)


def _is_valid_backup_name(backup_name):
    """Allow only plain SQL backup filenames inside the configured backup folder."""
    return (
        isinstance(backup_name, str)
        and backup_name.endswith(".sql")
        and ".." not in backup_name
        and "/" not in backup_name
        and "\\" not in backup_name
    )


def _serialize_datetime(val):
    """Safely serialize a datetime or date value to ISO string."""
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, date):
        return val.isoformat()
    return str(val)


def _get_police_stations():
    """Fetch police stations list from DB."""
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT id, station_number, station_name, location
            FROM police_stations ORDER BY station_number ASC
        """)
        stations = [
            {
                "id": row[0],
                "station_number": row[1],
                "station_name": row[2],
                "location": row[3],
            }
            for row in cur.fetchall()
        ]
        cur.close()
        return stations
    except Exception:
        return []


# ───────────────────────────────────────────
# AUTH
# ───────────────────────────────────────────
@api.route("/auth/login", methods=["POST"])
def api_login():
    """Authenticate and create session.  Accepts JSON body."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    username = _sanitize_string(data.get("username"), 50)
    password = data.get("password", "")
    if not isinstance(password, str):
        return jsonify({"error": "Username and password are required"}), 400
    password = password.strip()

    if not username or not password:
        return jsonify({"error": "Username and password are required"}), 400

    try:
        cur = mysql.connection.cursor()
        cur.execute(
            """
            SELECT id, full_name, username, password_hash, role,
                   is_active, force_password_change
            FROM users WHERE username=%s
            """,
            (username,),
        )
        user = cur.fetchone()
        cur.close()

        if not user:
            return jsonify({"error": "Invalid username or password"}), 401

        (
            user_id, full_name, db_username, db_password,
            role, is_active, force_pw,
        ) = user

        if not is_active:
            return jsonify({"error": "Your account is inactive"}), 403

        # Verify password (bcrypt first, then plaintext fallback)
        password_valid = False
        try:
            password_valid = bcrypt.checkpw(
                password.encode("utf-8"), db_password.encode("utf-8")
            )
        except Exception:
            password_valid = password == db_password

        if not password_valid:
            return jsonify({"error": "Invalid username or password"}), 401

        session["user_id"] = user_id
        session["full_name"] = full_name
        session["username"] = db_username
        session["role"] = role
        session["force_password_change"] = bool(force_pw)

        _log_activity(user_id, "Login", f"{db_username} logged in")

        return jsonify({
            "user": {
                "id": user_id,
                "full_name": full_name,
                "username": db_username,
                "role": role,
            },
            "force_password_change": bool(force_pw),
        })

    except Exception as e:
        print("API LOGIN ERROR:", e)
        return jsonify({"error": f"Login error: {e}"}), 500


@api.route("/auth/logout", methods=["POST"])
def api_logout():
    if session.get("user_id"):
        _log_activity(
            session["user_id"], "Logout", f"{session.get('username')} logged out"
        )
    session.clear()
    return jsonify({"message": "Logged out"})


@api.route("/auth/me", methods=["GET"])
def api_me():
    """Return the currently authenticated user, or 401."""
    if "user_id" not in session:
        return jsonify({"error": "Not authenticated"}), 401
    try:
        cur = mysql.connection.cursor()
        cur.execute(
            "SELECT force_password_change FROM users WHERE id=%s",
            (session["user_id"],),
        )
        user_status = cur.fetchone()
        cur.close()
        if not user_status:
            session.clear()
            return jsonify({"error": "Not authenticated"}), 401

        force_password_change = bool(user_status[0])
        session["force_password_change"] = force_password_change
        return jsonify({
            "user": {
                "id": session["user_id"],
                "full_name": session.get("full_name"),
                "username": session.get("username"),
                "role": session.get("role"),
            },
            "force_password_change": force_password_change,
        })
    except Exception as e:
        return jsonify({"error": f"Error retrieving session: {e}"}), 500


@api.route("/auth/change-password", methods=["POST"])
@login_required
def api_change_password():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    new_password = data.get("new_password", "")
    confirm_password = data.get("confirm_password", "")
    if not isinstance(new_password, str) or not isinstance(confirm_password, str):
        return jsonify({"error": "Password fields must be strings"}), 400
    new_password = new_password.strip()
    confirm_password = confirm_password.strip()

    if not new_password or not confirm_password:
        return jsonify({"error": "Password fields cannot be empty"}), 400
    if new_password != confirm_password:
        return jsonify({"error": "Passwords do not match"}), 400
    if len(new_password) < 8:
        return jsonify({"error": "Password must be at least 8 characters long"}), 400
    if not re.search(r"[A-Z]", new_password):
        return jsonify({"error": "Password must contain at least one uppercase letter"}), 400
    if not re.search(r"[a-z]", new_password):
        return jsonify({"error": "Password must contain at least one lowercase letter"}), 400
    if not re.search(r"[0-9]", new_password):
        return jsonify({"error": "Password must contain at least one digit"}), 400

    try:
        user_id = session["user_id"]
        password_hash = bcrypt.hashpw(
            new_password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

        cur = mysql.connection.cursor()
        cur.execute(
            "UPDATE users SET password_hash=%s, force_password_change=0 WHERE id=%s",
            (password_hash, user_id),
        )
        mysql.connection.commit()
        cur.close()

        session["force_password_change"] = False
        _log_activity(user_id, "Password Change", "User changed password")
        return jsonify({"message": "Password changed successfully"})
    except Exception as e:
        return jsonify({"error": f"Error changing password: {e}"}), 500


@api.route("/auth/forgot-password", methods=["POST"])
def api_forgot_password():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400

    username = _sanitize_string(data.get("username"), 50)
    email = _sanitize_string(data.get("email"), 150)
    if not username or not email:
        return jsonify({"error": "Username and email are required"}), 400

    generic_message = (
        "If the username and email match an active account, a temporary "
        "password has been sent."
    )

    try:
        cur = mysql.connection.cursor()
        cur.execute(
            """
            SELECT id, email, password_hash, force_password_change
            FROM users
            WHERE username=%s AND is_active=1
            """,
            (username,),
        )
        user = cur.fetchone()
        if not user or not user[1] or user[1].strip().lower() != email.lower():
            cur.close()
            return jsonify({"message": generic_message}), 200

        user_id, _, old_hash, old_force_password_change = user
        temporary_password = _generate_secure_password()
        temporary_hash = bcrypt.hashpw(
            temporary_password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

        cur.execute(
            "UPDATE users SET password_hash=%s, force_password_change=1 WHERE id=%s",
            (temporary_hash, user_id),
        )
        email_ok, email_message = send_password_reset_email(
            email, username, temporary_password
        )
        if not email_ok:
            cur.execute(
                "UPDATE users SET password_hash=%s, force_password_change=%s WHERE id=%s",
                (old_hash, old_force_password_change, user_id),
            )
            mysql.connection.commit()
            cur.close()
            current_app.logger.error(
                f"Password reset email failed for username {username}: {email_message}"
            )
            return jsonify({
                "error": "Unable to send the temporary password. Contact your administrator."
            }), 503

        mysql.connection.commit()
        cur.close()
        return jsonify({"message": generic_message}), 200
    except Exception as exc:
        current_app.logger.exception("Forgot-password request failed")
        return jsonify({"error": "Unable to process password reset"}), 500


# ───────────────────────────────────────────
# DASHBOARD
# ───────────────────────────────────────────
@api.route("/dashboard", methods=["GET"])
@login_required
def api_dashboard():
    """Unified dashboard endpoint — returns admin or officer stats based on role."""
    role = session.get("role")
    if role == "admin":
        return _admin_dashboard_data()
    else:
        return _officer_dashboard_data()


def _admin_dashboard_data():
    stats = {
        "total_cases": 0,
        "unsolved_cases": 0,
        "solved_cases": 0,
        "cleared_cases": 0,
        "total_officers": 0,
        "active_officers": 0,
        "cases_today": 0,
        "resolution_rate": 0,
        "top_barangay": None,
        "top_barangay_count": 0,
        "officer_workload": [],
        "case_status_data": {"unsolved": 0, "solved": 0, "cleared": 0},
        "recent_cases": [],
    }
    try:
        cur = mysql.connection.cursor()

        cur.execute("SELECT COUNT(*) FROM cases")
        stats["total_cases"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM cases WHERE status='Unsolved'")
        stats["unsolved_cases"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM cases WHERE status='Solved'")
        stats["solved_cases"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM cases WHERE status='Cleared'")
        stats["cleared_cases"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM users WHERE role='officer'")
        stats["total_officers"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM users WHERE role='officer' AND is_active=1")
        stats["active_officers"] = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM cases WHERE DATE(created_at)=CURDATE()")
        stats["cases_today"] = cur.fetchone()[0]

        if stats["total_cases"] > 0:
            stats["resolution_rate"] = round(
                (stats["cleared_cases"] / stats["total_cases"]) * 100, 1
            )

        cur.execute("""
            SELECT barangay_number, COUNT(*) as cnt
            FROM cases WHERE barangay_number IS NOT NULL
            GROUP BY barangay_number ORDER BY cnt DESC LIMIT 1
        """)
        top = cur.fetchone()
        if top:
            stats["top_barangay"] = f"Barangay {top[0]}"
            stats["top_barangay_count"] = top[1]

        cur.execute("""
            SELECT u.full_name, COUNT(c.id) as case_count
            FROM users u
            LEFT JOIN cases c ON u.id = c.assigned_officer_id
            WHERE u.role='officer' AND u.is_active=1
            GROUP BY u.id, u.full_name
            ORDER BY case_count DESC LIMIT 10
        """)
        stats["officer_workload"] = [
            {"name": r[0], "cases": r[1]} for r in cur.fetchall()
        ]

        stats["case_status_data"] = {
            "unsolved": stats["unsolved_cases"],
            "solved": stats["solved_cases"],
            "cleared": stats["cleared_cases"],
        }

        cur.execute("""
            SELECT reference_no, complainant_name, status, created_at
            FROM cases ORDER BY created_at DESC LIMIT 5
        """)
        stats["recent_cases"] = [
            {
                "reference_no": r[0],
                "complainant_name": r[1],
                "status": r[2],
                "created_at": _serialize_datetime(r[3]),
            }
            for r in cur.fetchall()
        ]
        cur.close()
    except Exception as e:
        print("API ADMIN DASHBOARD ERROR:", e)

    return jsonify({"role": "admin", **stats})


def _officer_dashboard_data():
    user_id = session["user_id"]
    stats = {
        "my_cases": 0,
        "my_unsolved": 0,
        "my_solved": 0,
        "my_cleared": 0,
        "completion_rate": 0,
        "my_recent_cases": [],
        "case_status_data": {"unsolved": 0, "solved": 0, "cleared": 0},
        "total_officers": 0,
    }
    try:
        cur = mysql.connection.cursor()

        cur.execute("SELECT COUNT(*) FROM cases WHERE assigned_officer_id=%s", (user_id,))
        stats["my_cases"] = cur.fetchone()[0]

        cur.execute(
            "SELECT COUNT(*) FROM cases WHERE assigned_officer_id=%s AND status='Unsolved'",
            (user_id,),
        )
        stats["my_unsolved"] = cur.fetchone()[0]

        cur.execute(
            "SELECT COUNT(*) FROM cases WHERE assigned_officer_id=%s AND status='Solved'",
            (user_id,),
        )
        stats["my_solved"] = cur.fetchone()[0]

        cur.execute(
            "SELECT COUNT(*) FROM cases WHERE assigned_officer_id=%s AND status='Cleared'",
            (user_id,),
        )
        stats["my_cleared"] = cur.fetchone()[0]

        if stats["my_cases"] > 0:
            stats["completion_rate"] = round(
                (stats["my_cleared"] / stats["my_cases"]) * 100, 1
            )

        stats["case_status_data"] = {
            "unsolved": stats["my_unsolved"],
            "solved": stats["my_solved"],
            "cleared": stats["my_cleared"],
        }

        cur.execute(
            """
            SELECT reference_no, complainant_name, status, created_at, incident_date
            FROM cases WHERE assigned_officer_id=%s
            ORDER BY created_at DESC LIMIT 5
            """,
            (user_id,),
        )
        stats["my_recent_cases"] = [
            {
                "reference_no": r[0],
                "complainant_name": r[1],
                "status": r[2],
                "created_at": _serialize_datetime(r[3]),
                "incident_date": _serialize_datetime(r[4]),
            }
            for r in cur.fetchall()
        ]

        cur.execute("SELECT COUNT(*) FROM users WHERE role='officer' AND is_active=1")
        stats["total_officers"] = cur.fetchone()[0]

        cur.close()
    except Exception as e:
        print("API OFFICER DASHBOARD ERROR:", e)

    return jsonify({"role": "officer", **stats})


# ───────────────────────────────────────────
# USERS
# ───────────────────────────────────────────
@api.route("/users", methods=["GET"])
@login_required
@role_required("admin")
def api_list_users():
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT id, full_name, username, role, email, is_active, created_at
            FROM users ORDER BY id ASC
        """)
        users = [
            {
                "id": r[0],
                "full_name": r[1],
                "username": r[2],
                "role": r[3],
                "email": r[4],
                "is_active": bool(r[5]),
                "created_at": _serialize_datetime(r[6]) if len(r) > 6 else None,
            }
            for r in cur.fetchall()
        ]
        cur.close()
        return jsonify({"users": users})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users", methods=["POST"])
@login_required
@role_required("admin")
def api_create_user():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    full_name = _sanitize_string(data.get("full_name"), 100)
    username = _sanitize_string(data.get("username"), 50)
    email = _sanitize_string(data.get("email"), 150)
    role = _sanitize_string(data.get("role", "officer"), 20)

    if not full_name or not username:
        return jsonify({"error": "Full name and username are required"}), 400
    if not re.match(r"^[a-zA-Z0-9_]{3,20}$", username):
        return jsonify({"error": "Username must be 3-20 chars: letters, numbers, underscores"}), 400
    if email and not re.match(r"^[^@]+@[^@]+\.[^@]+$", email):
        return jsonify({"error": "Invalid email address"}), 400
    if role not in ("admin", "officer"):
        return jsonify({"error": "Role must be 'admin' or 'officer'"}), 400

    # Generate a secure random password instead of 'default123'
    generated_password = _generate_secure_password()
    password_hash = bcrypt.hashpw(
        generated_password.encode("utf-8"), bcrypt.gensalt()
    ).decode("utf-8")

    try:
        cur = mysql.connection.cursor()
        cur.execute(
            """
            INSERT INTO users (full_name, username, password_hash, role, email, is_active, force_password_change)
            VALUES (%s, %s, %s, %s, %s, 1, 1)
            """,
            (full_name, username, password_hash, role, email),
        )
        mysql.connection.commit()
        user_id = cur.lastrowid
        cur.close()

        _log_activity(
            session["user_id"], "User Created", f"Created new {role}: {username}"
        )

        return jsonify({
            "message": f"User '{username}' created successfully",
            "user_id": user_id,
            "generated_password": generated_password,
        }), 201

    except MySQLdb.IntegrityError:
        return jsonify({"error": f"Username '{username}' already exists"}), 409
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users/<int:user_id>", methods=["GET"])
@login_required
@role_required("admin")
def api_get_user(user_id):
    try:
        cur = mysql.connection.cursor()
        cur.execute(
            "SELECT id, full_name, username, role, email, is_active FROM users WHERE id=%s",
            (user_id,),
        )
        row = cur.fetchone()
        cur.close()
        if not row:
            return jsonify({"error": "User not found"}), 404
        return jsonify({
            "user": {
                "id": row[0],
                "full_name": row[1],
                "username": row[2],
                "role": row[3],
                "email": row[4],
                "is_active": bool(row[5]),
            }
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users/<int:user_id>", methods=["PUT"])
@login_required
@role_required("admin")
def api_update_user(user_id):
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    full_name = _sanitize_string(data.get("full_name"), 100)
    email = _sanitize_string(data.get("email"), 150)
    role = _sanitize_string(data.get("role", "officer"), 20)
    if role not in ("admin", "officer"):
        return jsonify({"error": "Role must be 'admin' or 'officer'"}), 400
    is_active_value = data.get("is_active", 1)
    if isinstance(is_active_value, bool):
        is_active = int(is_active_value)
    elif is_active_value in (0, 1, "0", "1"):
        is_active = int(is_active_value)
    else:
        return jsonify({"error": "is_active must be a boolean or 0/1"}), 400

    if not full_name:
        return jsonify({"error": "Full name is required"}), 400
    if email and not re.match(r"^[^@]+@[^@]+\.[^@]+$", email):
        return jsonify({"error": "Invalid email address"}), 400

    try:
        cur = mysql.connection.cursor()
        cur.execute(
            "UPDATE users SET full_name=%s, email=%s, role=%s, is_active=%s WHERE id=%s",
            (full_name, email, role, is_active, user_id),
        )
        mysql.connection.commit()
        cur.close()

        _log_activity(session["user_id"], "User Updated", f"Updated user {user_id}")
        return jsonify({"message": "User updated successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users/<int:user_id>", methods=["DELETE"])
@login_required
@role_required("admin")
def api_delete_user(user_id):
    if user_id == session.get("user_id"):
        return jsonify({"error": "You cannot delete your own account"}), 400

    try:
        cur = mysql.connection.cursor()
        cur.execute("SELECT username FROM users WHERE id=%s", (user_id,))
        user = cur.fetchone()
        if not user:
            return jsonify({"error": "User not found"}), 404

        username = user[0]
        cur.execute("DELETE FROM users WHERE id=%s", (user_id,))
        mysql.connection.commit()
        cur.close()

        _log_activity(session["user_id"], "User Deleted", f"Deleted user: {username}")
        return jsonify({"message": f"User '{username}' deleted successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users/<int:user_id>/toggle-status", methods=["POST"])
@login_required
@role_required("admin")
def api_toggle_user_status(user_id):
    if user_id == session.get("user_id"):
        return jsonify({"error": "You cannot disable your own account"}), 400

    try:
        cur = mysql.connection.cursor()
        cur.execute("SELECT is_active, username FROM users WHERE id=%s", (user_id,))
        user = cur.fetchone()
        if not user:
            return jsonify({"error": "User not found"}), 404

        is_active, username = user
        new_status = 1 - is_active
        cur.execute("UPDATE users SET is_active=%s WHERE id=%s", (new_status, user_id))
        mysql.connection.commit()
        cur.close()

        status_text = "activated" if new_status else "deactivated"
        _log_activity(
            session["user_id"], "User Status Changed", f"{status_text} user: {username}"
        )
        return jsonify({
            "message": f"User '{username}' has been {status_text}",
            "is_active": bool(new_status),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/users/<int:user_id>/reset-password", methods=["POST"])
@login_required
@role_required("admin")
def api_reset_user_password(user_id):
    """Admin resets a user's password to a new secure random one."""
    try:
        cur = mysql.connection.cursor()
        cur.execute("SELECT username FROM users WHERE id=%s", (user_id,))
        user = cur.fetchone()
        if not user:
            return jsonify({"error": "User not found"}), 404

        new_password = _generate_secure_password()
        password_hash = bcrypt.hashpw(
            new_password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

        cur.execute(
            "UPDATE users SET password_hash=%s, force_password_change=1 WHERE id=%s",
            (password_hash, user_id),
        )
        mysql.connection.commit()
        cur.close()

        _log_activity(
            session["user_id"], "Password Reset", f"Reset password for user {user[0]}"
        )
        return jsonify({
            "message": f"Password reset for '{user[0]}'",
            "generated_password": new_password,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# CASES
# ───────────────────────────────────────────
@api.route("/cases", methods=["GET"])
@login_required
@role_required("admin", "officer")
def api_list_cases():
    """Paginated, filterable case listing (mirrors /admin/cases)."""
    search = _sanitize_string(request.args.get("search", ""), 100)
    status_filter = _sanitize_string(request.args.get("status", ""), 30)
    barangay_filter = _sanitize_string(request.args.get("barangay", ""), 10)
    page, per_page = _parse_pagination(request.args, 20)
    if page is None:
        return jsonify({"error": "page and per_page must be positive integers"}), 400

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    valid_range, parsed_range = _validate_date_range(start_date, end_date)
    if not valid_range:
        return jsonify({"error": parsed_range}), 400

    try:
        cur = mysql.connection.cursor()

        conditions = []
        params = []

        if search:
            conditions.append(
                "(c.blotter_entry_no LIKE %s OR c.reference_no LIKE %s OR c.complainant_name LIKE %s)"
            )
            like = f"%{search}%"
            params.extend([like, like, like])

        if status_filter:
            conditions.append("c.status = %s")
            params.append(status_filter)

        if barangay_filter:
            conditions.append("c.barangay_number = %s")
            params.append(barangay_filter)

        start, end = parsed_range
        if start:
            conditions.append("c.incident_date >= %s")
            params.append(start.isoformat())
        if end:
            conditions.append("c.incident_date <= %s")
            params.append(end.isoformat())

        where = ("WHERE " + " AND ".join(conditions)) if conditions else ""

        cur.execute(f"SELECT COUNT(*) FROM cases c {where}", params)
        total = cur.fetchone()[0]

        offset = (page - 1) * per_page
        cur.execute(
            f"""
            SELECT
                c.id, c.reference_no, c.complainant_name, c.complainant_email,
                c.vehicle_details, c.status, c.barangay_number,
                c.incident_date, c.created_at,
                u.full_name AS officer_name,
                c.blotter_entry_no, c.vehicle_type, c.ioc
            FROM cases c
            LEFT JOIN users u ON c.assigned_officer_id = u.id
            {where}
            ORDER BY
                CASE WHEN c.last_processed_at IS NULL THEN 0 ELSE 1 END ASC,
                CASE WHEN c.last_processed_at IS NULL THEN c.created_at END DESC,
                c.last_processed_at ASC
            LIMIT %s OFFSET %s
            """,
            params + [per_page, offset],
        )

        cases = [
            {
                "id": r[0],
                "reference_no": r[1],
                "complainant_name": r[2],
                "complainant_email": r[3],
                "vehicle_details": r[4],
                "status": r[5],
                "barangay_number": r[6],
                "incident_date": _serialize_datetime(r[7]),
                "created_at": _serialize_datetime(r[8]),
                "officer_name": r[9],
                "blotter_entry_no": r[10],
                "vehicle_type": r[11],
                "ioc": r[12],
            }
            for r in cur.fetchall()
        ]
        cur.close()

        total_pages = max(1, (total + per_page - 1) // per_page)

        return jsonify({
            "cases": cases,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": total_pages,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/cases/<reference_no>", methods=["GET"])
@login_required
@role_required("admin", "officer")
def api_get_case(reference_no):
    """Get full case details including suspects."""
    try:
        cur = mysql.connection.cursor()

        cur.execute(
            """
            SELECT
                c.id, c.reference_no,
                c.complainant_name, c.complainant_email, c.complainant_contact,
                c.complainant_address,
                c.incident_date, c.incident_location,
                c.place_of_occurrence, c.barangay_number,
                c.station_concern_id, c.blotter_entry_no,
                c.vehicle_type, c.vehicle_details,
                c.narrative, c.status,
                u.full_name AS officer_name,
                c.ioc, c.suspect_details,
                ps.station_name, ps.station_number,
                c.assigned_officer_id, c.created_at, c.incident_time
            FROM cases c
            LEFT JOIN users u ON c.assigned_officer_id = u.id
            LEFT JOIN police_stations ps ON c.station_concern_id = ps.id
            WHERE c.reference_no=%s
            """,
            (reference_no,),
        )
        row = cur.fetchone()

        if not row:
            cur.close()
            return jsonify({"error": "Case not found"}), 404

        case = {
            "id": row[0],
            "reference_no": row[1],
            "complainant_name": row[2],
            "complainant_email": row[3],
            "complainant_contact": row[4],
            "complainant_address": row[5],
            "incident_date": _serialize_datetime(row[6]),
            "incident_location": row[7],
            "place_of_occurrence": row[8],
            "barangay_number": row[9],
            "station_concern_id": row[10],
            "blotter_entry_no": row[11],
            "vehicle_type": row[12],
            "vehicle_details": row[13],
            "narrative": row[14],
            "status": row[15],
            "officer_name": row[16],
            "ioc": row[17],
            "suspect_details_summary": row[18],
            "station_name": f"{row[19]} — Station {row[20]}" if row[19] else None,
            "assigned_officer_id": row[21],
            "created_at": _serialize_datetime(row[22]),
            "incident_time": str(row[23]) if row[23] else None,
        }

        # Fetch suspects
        cur.execute(
            """
            SELECT id, full_name, alias, address, gang_affiliation, other_details
            FROM suspects WHERE case_id=%s
            """,
            (case["id"],),
        )
        case["suspects"] = [
            {
                "id": s[0],
                "full_name": s[1],
                "alias": s[2],
                "address": s[3],
                "gang_affiliation": s[4],
                "other_details": s[5],
            }
            for s in cur.fetchall()
        ]
        cur.close()

        return jsonify({"case": case})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/cases", methods=["POST"])
@login_required
@role_required("admin", "officer")
def api_create_case():
    """Create a new case. Accepts JSON body."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400

    # Required fields
    complainant_name = _sanitize_string(data.get("complainant_name"), 200)
    complainant_email = _sanitize_string(data.get("complainant_email"), 150)
    incident_date = _sanitize_string(data.get("incident_date"), 10)
    incident_location = _sanitize_string(data.get("incident_location"), 255)
    narrative = _sanitize_string(data.get("narrative"), 5000)

    if not complainant_name:
        return jsonify({"error": "Complainant name is required"}), 400
    if not incident_date:
        return jsonify({"error": "Incident date is required"}), 400
    if not incident_location:
        return jsonify({"error": "Incident location is required"}), 400
    if not narrative:
        return jsonify({"error": "Narrative is required"}), 400

    # Validate incident_date
    valid_date, _ = _validate_date_range(incident_date, incident_date)
    if not valid_date:
        return jsonify({"error": "Invalid incident_date format (use YYYY-MM-DD)"}), 400
    if complainant_email and not re.match(r"^[^@]+@[^@]+\.[^@]+$", complainant_email):
        return jsonify({"error": "Invalid complainant email address"}), 400

    # Optional fields
    complainant_contact = _sanitize_string(data.get("complainant_contact"), 30)
    complainant_address = _sanitize_string(data.get("complainant_address"), 255)
    incident_time = _sanitize_string(data.get("incident_time"), 8) or None
    place_of_occurrence = _sanitize_string(data.get("place_of_occurrence"), 255) or None
    barangay_number = data.get("barangay_number")
    station_concern_id = data.get("station_concern_id")
    blotter_entry_no = _sanitize_string(data.get("blotter_entry_no"), 100)
    vehicle_type = _sanitize_string(data.get("vehicle_type"), 50)
    ioc = _sanitize_string(data.get("ioc"), 150)
    status = _sanitize_string(data.get("status", "Unsolved"), 30)
    if status not in ("Unsolved", "Solved", "Cleared"):
        return jsonify({"error": "status must be Unsolved, Solved, or Cleared"}), 400

    for field_name, value in (
        ("barangay_number", barangay_number),
        ("station_concern_id", station_concern_id),
    ):
        if value not in (None, ""):
            try:
                parsed_value = int(value)
            except (TypeError, ValueError):
                return jsonify({"error": f"{field_name} must be a positive integer"}), 400
            if parsed_value < 1:
                return jsonify({"error": f"{field_name} must be a positive integer"}), 400
            if field_name == "barangay_number":
                barangay_number = parsed_value
            else:
                station_concern_id = parsed_value
        elif field_name == "barangay_number":
            barangay_number = None
        else:
            station_concern_id = None

    # Vehicle details
    v_make = _sanitize_string(data.get("vehicle_make"), 100)
    v_model = _sanitize_string(data.get("vehicle_model"), 100)
    v_color = _sanitize_string(data.get("vehicle_color"), 50)
    v_plate = _sanitize_string(data.get("plate_number"), 20).upper()
    v_year = _sanitize_string(data.get("vehicle_year"), 4)
    v_chassis = _sanitize_string(data.get("chassis_number"), 50).upper()
    v_engine = _sanitize_string(data.get("engine_number"), 50).upper()
    v_cc = _sanitize_string(data.get("engine_cc"), 10)
    vehicle_details = _sanitize_string(data.get("vehicle_details"), 1000) or (
        f"{vehicle_type or ''} | {v_color} {v_year} {v_make} {v_model} | "
        f"Plate: {v_plate} | Chassis: {v_chassis} | Engine: {v_engine} {v_cc}cc"
    ).strip(" |")

    # Suspects
    suspects_data = data.get("suspects", [])
    if not isinstance(suspects_data, list) or any(
        not isinstance(suspect, dict) for suspect in suspects_data
    ):
        return jsonify({"error": "suspects must be an array of objects"}), 400
    suspect_summaries = []
    for s in suspects_data:
        suspect_values = {
            "full_name": _sanitize_string(s.get("full_name"), 200),
            "alias": _sanitize_string(s.get("alias"), 200),
            "address": _sanitize_string(s.get("address"), 255),
            "gang_affiliation": _sanitize_string(s.get("gang_affiliation"), 200),
            "other_details": _sanitize_string(s.get("other_details"), 500),
        }
        parts = []
        if suspect_values["full_name"]:
            parts.append(f"Name: {suspect_values['full_name']}")
        if suspect_values["alias"]:
            parts.append(f"Alias: {suspect_values['alias']}")
        if suspect_values["address"]:
            parts.append(f"Address: {suspect_values['address']}")
        if suspect_values["gang_affiliation"]:
            parts.append(f"Gang: {suspect_values['gang_affiliation']}")
        if suspect_values["other_details"]:
            parts.append(f"Notes: {suspect_values['other_details']}")
        if parts:
            suspect_summaries.append(" | ".join(parts))
    suspect_details_summary = "; ".join(suspect_summaries)

    # Station concern lookup
    station_concern_name = None
    if station_concern_id:
        try:
            station_concern_id = int(station_concern_id)
            cur = mysql.connection.cursor()
            cur.execute(
                "SELECT station_name FROM police_stations WHERE id=%s",
                (station_concern_id,),
            )
            sr = cur.fetchone()
            cur.close()
            if not sr:
                return jsonify({"error": "Police station not found"}), 400
            station_concern_name = sr[0]
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid station_concern_id"}), 400

    try:
        reference_no = generate_reference()
        assigned_officer_id = _assign_round_robin()

        cur = mysql.connection.cursor()

        # Complainant record
        name_parts = complainant_name.split(" ", 1)
        first_name = name_parts[0]
        last_name = name_parts[1] if len(name_parts) > 1 else ""

        cur.execute(
            "INSERT INTO complainants (first_name, last_name, contact_number, address) VALUES (%s,%s,%s,%s)",
            (first_name, last_name, complainant_contact, complainant_address),
        )
        complainant_id = cur.lastrowid

        # Case record
        cur.execute(
            """
            INSERT INTO cases (
                reference_no, complainant_name, complainant_email,
                complainant_contact, complainant_address,
                incident_date, incident_time, incident_location,
                place_of_occurrence, barangay_number,
                station_concern_id, blotter_entry_no,
                vehicle_type, vehicle_details,
                narrative, status, ioc,
                suspect_details,
                assigned_officer_id, created_by, complainant_id
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                reference_no, complainant_name, complainant_email,
                complainant_contact, complainant_address,
                incident_date, incident_time, incident_location,
                place_of_occurrence, barangay_number,
                station_concern_id, blotter_entry_no,
                vehicle_type, vehicle_details,
                narrative, status, ioc,
                suspect_details_summary,
                assigned_officer_id, session["user_id"], complainant_id,
            ),
        )
        case_id = cur.lastrowid

        # Insert suspects
        for s in suspects_data:
            sname = _sanitize_string(s.get("full_name"), 200)
            salias = _sanitize_string(s.get("alias"), 200)
            if sname or salias:
                cur.execute(
                    """
                    INSERT INTO suspects (case_id, full_name, alias, address, gang_affiliation, other_details)
                    VALUES (%s,%s,%s,%s,%s,%s)
                    """,
                    (
                        case_id,
                        sname,
                        salias,
                        _sanitize_string(s.get("address"), 255),
                        _sanitize_string(s.get("gang_affiliation"), 200),
                        _sanitize_string(s.get("other_details"), 500),
                    ),
                )

        mysql.connection.commit()
        cur.close()

        # QR + PDF
        qr_path, track_url = generate_qr(reference_no)
        case_for_pdf = {
            "reference_no": reference_no,
            "complainant_name": complainant_name,
            "complainant_email": complainant_email,
            "complainant_contact": complainant_contact,
            "complainant_address": complainant_address,
            "incident_date": incident_date,
            "incident_location": incident_location,
            "vehicle_details": vehicle_details,
            "ioc": ioc,
            "narrative": narrative,
            "status": status,
        }
        pdf_path = generate_reference_pdf(case_for_pdf, qr_path)

        # Receipt
        cur = mysql.connection.cursor()
        cur.execute(
            "INSERT INTO receipts (Receipt_Code, email_sent, Case_ID, pdf_path, qr_path) VALUES (%s,%s,%s,%s,%s)",
            (reference_no, complainant_email, case_id, pdf_path, qr_path),
        )
        receipt_id = cur.lastrowid
        mysql.connection.commit()
        cur.close()

        # Email
        email_ok, email_msg = send_reference_email(
            recipient=complainant_email,
            reference_no=reference_no,
            track_url=track_url,
            complainant_name=complainant_name,
            incident_date=str(incident_date),
            incident_location=incident_location,
            vehicle_details=vehicle_details or "N/A",
            ioc=ioc or "N/A",
        )

        # Firebase sync
        now_iso = datetime.now().isoformat()
        if firebase_ready():
            sync_complainant(complainant_id, {
                "id": complainant_id,
                "First_Name": first_name,
                "Last_Name": last_name,
                "Contact_Number": complainant_contact,
                "Address": complainant_address,
            })
            sync_case(case_id, {
                "id": case_id,
                "reference_no": reference_no,
                "complainant_name": complainant_name,
                "complainant_email": complainant_email,
                "complainant_contact": complainant_contact,
                "incident_date": str(incident_date),
                "incident_location": incident_location,
                "barangay_number": barangay_number,
                "vehicle_details": vehicle_details,
                "narrative": narrative,
                "status": status,
                "place_of_occurrence": place_of_occurrence or "",
                "station_concern_id": station_concern_id,
                "station_concern_name": station_concern_name,
                "stationConcerned": station_concern_name,
                "blotter_entry_no": blotter_entry_no,
                "vehicle_type": vehicle_type or "",
                "ioc": ioc,
                "suspect_details": suspect_details_summary,
                "complainant_address": complainant_address,
                "assigned_officer_id": assigned_officer_id,
                "created_by": session["user_id"],
                "complainant_id": complainant_id,
                "created_at": now_iso,
            })
            sync_receipt(receipt_id, {
                "id": receipt_id,
                "receipt_code": reference_no,
                "email_sent": complainant_email,
                "case_id": case_id,
                "pdf_path": pdf_path,
                "qr_path": qr_path,
                "date_issued": now_iso,
            })

        _log_activity(
            session["user_id"],
            "Create Case",
            f"Created case {reference_no} assigned to officer ID {assigned_officer_id}",
        )

        return jsonify({
            "message": "Case created successfully",
            "reference_no": reference_no,
            "case_id": case_id,
            "assigned_officer_id": assigned_officer_id,
            "email_sent": email_ok,
            "email_message": email_msg if not email_ok else None,
        }), 201

    except Exception as e:
        print("API CREATE CASE ERROR:", e)
        return jsonify({"error": f"Error creating case: {e}"}), 500


@api.route("/cases/<reference_no>", methods=["PUT"])
@login_required
@role_required("admin", "officer")
def api_update_case(reference_no):
    """Update an existing case."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400

    try:
        cur = mysql.connection.cursor()

        # Fetch existing case
        cur.execute("SELECT id, status FROM cases WHERE reference_no=%s", (reference_no,))
        existing = cur.fetchone()
        if not existing:
            cur.close()
            return jsonify({"error": "Case not found"}), 404

        case_id = existing[0]
        old_status = existing[1]

        # Build update fields
        field_map = {
            "complainant_name": "complainant_name",
            "complainant_email": "complainant_email",
            "complainant_contact": "complainant_contact",
            "complainant_address": "complainant_address",
            "incident_date": "incident_date",
            "incident_location": "incident_location",
            "place_of_occurrence": "place_of_occurrence",
            "station_concern_id": "station_concern_id",
            "blotter_entry_no": "blotter_entry_no",
            "vehicle_type": "vehicle_type",
            "vehicle_details": "vehicle_details",
            "ioc": "ioc",
            "suspect_details": "suspect_details",
            "narrative": "narrative",
            "status": "status",
            "assigned_officer_id": "assigned_officer_id",
        }
        text_limits = {
            "complainant_name": 200,
            "complainant_email": 150,
            "complainant_contact": 30,
            "complainant_address": 255,
            "incident_location": 255,
            "place_of_occurrence": 255,
            "blotter_entry_no": 100,
            "vehicle_type": 50,
            "vehicle_details": 1000,
            "ioc": 150,
            "suspect_details": 2000,
            "narrative": 5000,
        }

        set_parts = []
        params = []
        for json_key, db_col in field_map.items():
            if json_key in data:
                value = data[json_key]
                if json_key == "incident_date":
                    value = _sanitize_string(value, 10)
                    valid_date, _ = _validate_date_range(value, value)
                    if not valid_date:
                        cur.close()
                        return jsonify({
                            "error": "Invalid incident_date format (use YYYY-MM-DD)"
                        }), 400
                elif json_key == "status":
                    value = _sanitize_string(value, 30)
                    if value not in ("Unsolved", "Solved", "Cleared"):
                        cur.close()
                        return jsonify({
                            "error": "status must be Unsolved, Solved, or Cleared"
                        }), 400
                elif json_key in ("station_concern_id", "assigned_officer_id"):
                    if value in (None, ""):
                        value = None
                    else:
                        try:
                            value = int(value)
                        except (TypeError, ValueError):
                            cur.close()
                            return jsonify({
                                "error": f"{json_key} must be a positive integer"
                            }), 400
                        if value < 1:
                            cur.close()
                            return jsonify({
                                "error": f"{json_key} must be a positive integer"
                            }), 400
                elif json_key in text_limits:
                    value = _sanitize_string(value, text_limits[json_key])
                    if json_key == "complainant_email" and value and not re.match(
                        r"^[^@]+@[^@]+\.[^@]+$", value
                    ):
                        cur.close()
                        return jsonify({"error": "Invalid complainant email address"}), 400
                set_parts.append(f"{db_col}=%s")
                params.append(value)

        if not set_parts:
            cur.close()
            return jsonify({"error": "No fields to update"}), 400

        set_parts.append("last_processed_at=CURRENT_TIMESTAMP")
        params.append(reference_no)

        cur.execute(
            f"UPDATE cases SET {', '.join(set_parts)} WHERE reference_no=%s",
            params,
        )
        mysql.connection.commit()

        new_status = data.get("status", old_status)

        # Status change email notification
        if new_status != old_status:
            try:
                from app.services.mailer import send_status_update_email

                complainant_email = data.get("complainant_email")
                if not complainant_email:
                    cur.execute(
                        "SELECT complainant_email FROM cases WHERE reference_no=%s",
                        (reference_no,),
                    )
                    ce = cur.fetchone()
                    complainant_email = ce[0] if ce else None

                if complainant_email:
                    track_url = f"{current_app.config.get('BASE_URL', 'http://127.0.0.1:5000')}/track/{reference_no}"
                    send_status_update_email(
                        recipient=complainant_email,
                        reference_no=reference_no,
                        track_url=track_url,
                        complainant_name=data.get("complainant_name", ""),
                        new_status=new_status,
                    )
            except Exception as email_err:
                print("STATUS EMAIL ERROR:", email_err)

        # Firebase sync
        if firebase_ready():
            cur.execute(
                """SELECT id, reference_no, complainant_name, complainant_email,
                   complainant_contact, complainant_address, incident_date,
                   incident_location, status, assigned_officer_id, station_concern_id
                   FROM cases WHERE reference_no=%s""",
                (reference_no,),
            )
            r = cur.fetchone()
            if r:
                sync_case(r[0], {
                    "id": r[0], "reference_no": r[1],
                    "complainant_name": r[2], "complainant_email": r[3],
                    "status": r[8],
                }, operation="update")

        cur.close()

        _log_activity(
            session["user_id"],
            "Update Case Status",
            f"Updated case {reference_no} — status: {new_status}",
        )

        return jsonify({"message": f"Case {reference_no} updated", "status": new_status})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# QUEUE
# ───────────────────────────────────────────
@api.route("/queue", methods=["GET"])
@login_required
@role_required("admin", "officer")
def api_queue():
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT
                c.id, c.reference_no, c.complainant_name,
                c.status, u.full_name, c.created_at
            FROM cases c
            LEFT JOIN users u ON c.assigned_officer_id = u.id
            ORDER BY
                CASE
                    WHEN c.status='Unsolved' THEN 0
                    WHEN c.status='Solved' THEN 1
                    WHEN c.status='Cleared' THEN 2
                    ELSE 3
                END,
                CASE WHEN c.last_processed_at IS NULL THEN 0 ELSE 1 END ASC,
                CASE WHEN c.last_processed_at IS NULL THEN c.created_at END DESC,
                c.last_processed_at ASC
        """)
        rows = [
            {
                "id": r[0],
                "reference_no": r[1],
                "complainant_name": r[2],
                "status": r[3],
                "officer_name": r[4],
                "created_at": _serialize_datetime(r[5]),
            }
            for r in cur.fetchall()
        ]
        cur.close()

        # Counts
        counts = {"unsolved": 0, "solved": 0, "cleared": 0}
        for r in rows:
            key = r["status"].lower()
            if key in counts:
                counts[key] += 1

        return jsonify({"queue": rows, "counts": counts})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# REPORTS
# ───────────────────────────────────────────
@api.route("/reports", methods=["GET"])
@login_required
@role_required("admin", "officer")
def api_reports():
    period = request.args.get("period", "monthly")
    if period not in ("weekly", "monthly", "annually"):
        return jsonify({"error": "period must be weekly, monthly, or annually"}), 400

    valid_range, parsed_range = _validate_date_range(
        request.args.get("start_date"), request.args.get("end_date")
    )
    if not valid_range:
        return jsonify({"error": parsed_range}), 400

    try:
        cur = mysql.connection.cursor()
        start, end = parsed_range
        date_conditions = []
        date_params = []
        if start:
            date_conditions.append("DATE(created_at) >= %s")
            date_params.append(start.isoformat())
        if end:
            date_conditions.append("DATE(created_at) <= %s")
            date_params.append(end.isoformat())
        where = (
            "WHERE " + " AND ".join(date_conditions)
            if date_conditions
            else ""
        )

        if period == "weekly":
            cur.execute(f"""
                SELECT YEARWEEK(created_at, 1) AS bucket, COUNT(*)
                FROM cases {where} GROUP BY YEARWEEK(created_at, 1)
                ORDER BY bucket DESC LIMIT 12
            """, date_params)
        elif period == "annually":
            cur.execute(f"""
                SELECT YEAR(created_at) AS bucket, COUNT(*)
                FROM cases {where} GROUP BY YEAR(created_at)
                ORDER BY bucket DESC LIMIT 10
            """, date_params)
        else:
            cur.execute(f"""
                SELECT DATE_FORMAT(created_at, '%%Y-%%m') AS bucket, COUNT(*)
                FROM cases {where} GROUP BY DATE_FORMAT(created_at, '%%Y-%%m')
                ORDER BY bucket DESC LIMIT 12
            """, date_params)

        raw = cur.fetchall()
        cur.close()

        # Human-readable labels
        report_data = []
        for bucket, count in raw:
            bucket_str = str(bucket)
            if period == "weekly":
                # YEARWEEK returns e.g. 202634 → "Week 34, 2026"
                year = bucket_str[:4]
                week = bucket_str[-2:]
                label = f"Week {int(week)}, {year}"
            elif period == "annually":
                label = str(bucket)
            else:
                # 2026-10 → "October 2026"
                try:
                    dt = datetime.strptime(bucket_str, "%Y-%m")
                    label = dt.strftime("%B %Y")
                except ValueError:
                    label = bucket_str
            report_data.append({
                "bucket": bucket_str,
                "label": label,
                "count": count,
            })

        return jsonify({"period": period, "data": report_data})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# ACTIVITY LOG
# ───────────────────────────────────────────
@api.route("/activity-log", methods=["GET"])
@login_required
@role_required("admin")
def api_activity_log():
    page, per_page = _parse_pagination(request.args, 50)
    if page is None:
        return jsonify({"error": "page and per_page must be positive integers"}), 400
    offset = (page - 1) * per_page

    try:
        cur = mysql.connection.cursor()

        cur.execute("SELECT COUNT(*) FROM activity_logs")
        total = cur.fetchone()[0]

        cur.execute(
            """
            SELECT a.id, a.created_at, u.username, a.action, a.description
            FROM activity_logs a
            JOIN users u ON a.user_id = u.id
            ORDER BY a.created_at DESC
            LIMIT %s OFFSET %s
            """,
            (per_page, offset),
        )
        logs = [
            {
                "id": r[0],
                "created_at": _serialize_datetime(r[1]),
                "username": r[2],
                "action": r[3],
                "description": r[4],
            }
            for r in cur.fetchall()
        ]
        cur.close()

        return jsonify({
            "logs": logs,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": max(1, (total + per_page - 1) // per_page),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# HOTSPOTS
# ───────────────────────────────────────────
@api.route("/hotspots", methods=["GET"])
@login_required
@role_required("admin")
def api_hotspots():
    from .services.hotspot_service import (
        get_location_hotspots_by_barangay,
        get_barangay_statistics,
        get_all_districts,
        save_hotspots_to_db,
    )

    cases_list = []
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT id, barangay_number, incident_date, incident_location, status
            FROM cases WHERE barangay_number IS NOT NULL
            ORDER BY incident_date DESC
        """)
        for row in cur.fetchall():
            cases_list.append({
                "id": row[0],
                "barangay_number": row[1] if row[1] else 0,
                "incident_date": str(row[2]),
                "incident_location": row[3],
                "status": row[4],
            })
        cur.close()
    except Exception:
        current_app.logger.exception("API hotspots case query failed")
        return jsonify({"error": "Unable to load hotspot case data"}), 500

    try:
        hotspots = get_location_hotspots_by_barangay(cases_list, minimum_incidents=2)
        if not isinstance(hotspots, dict):
            hotspots = {"hotspots": [], "status": "success", "total_hotspots": 0}

        if hotspots.get("hotspots"):
            save_hotspots_to_db(hotspots.get("hotspots"))

        statistics = get_barangay_statistics(cases_list)
        if not isinstance(statistics, dict):
            statistics = {"statistics": {}}

        districts = get_all_districts()
        if not isinstance(districts, dict):
            districts = {"districts": []}

        return jsonify({
            "hotspots": hotspots.get("hotspots", []),
            "statistics": statistics.get("statistics", {}),
            "districts": districts.get("districts", []),
        })
    except Exception:
        current_app.logger.exception("API hotspots calculation failed")
        return jsonify({"error": "Unable to calculate hotspots"}), 500


# ───────────────────────────────────────────
# DATABASE BACKUPS
# ───────────────────────────────────────────
@api.route("/backups", methods=["GET"])
@login_required
@role_required("admin")
def api_list_backups():
    from pathlib import Path

    backups = []
    try:
        backup_dir = Path(current_app.root_path) / "static" / "backups"
        if backup_dir.exists():
            for f in sorted(backup_dir.glob("*.sql"), reverse=True):
                size_mb = f.stat().st_size / (1024 * 1024)
                mtime = datetime.fromtimestamp(f.stat().st_mtime)
                backups.append({
                    "name": f.name,
                    "size_mb": round(size_mb, 2),
                    "created_at": mtime.isoformat(),
                })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    return jsonify({"backups": backups})


@api.route("/backups", methods=["POST"])
@login_required
@role_required("admin")
def api_create_backup():
    from pathlib import Path

    try:
        backup_dir = Path(current_app.root_path) / "static" / "backups"
        backup_dir.mkdir(parents=True, exist_ok=True)

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_filename = f"db_backup_{timestamp}.sql"
        backup_path = backup_dir / backup_filename

        cur = mysql.connection.cursor()
        lines = [
            "-- PNP Case System Database Backup",
            f"-- Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            f"-- Database: {current_app.config.get('MYSQL_DB', 'carnapping_db')}",
            "",
            "SET FOREIGN_KEY_CHECKS=0;",
            "",
        ]

        cur.execute("SHOW TABLES")
        tables = [row[0] for row in cur.fetchall()]

        for table in tables:
            cur.execute(f"SHOW CREATE TABLE `{table}`")
            create_row = cur.fetchone()
            lines.append(f"-- Table: {table}")
            lines.append(f"DROP TABLE IF EXISTS `{table}`;")
            lines.append(create_row[1] + ";")
            lines.append("")

            cur.execute(f"SELECT * FROM `{table}`")
            rows = cur.fetchall()
            if rows:
                col_names = ", ".join([f"`{desc[0]}`" for desc in cur.description])
                for row in rows:
                    values = []
                    for val in row:
                        if val is None:
                            values.append("NULL")
                        elif isinstance(val, (int, float)):
                            values.append(str(val))
                        else:
                            escaped = (
                                str(val)
                                .replace("\\", "\\\\")
                                .replace("'", "\\'")
                                .replace("\n", "\\n")
                                .replace("\r", "\\r")
                            )
                            values.append(f"'{escaped}'")
                    lines.append(
                        f"INSERT INTO `{table}` ({col_names}) VALUES ({', '.join(values)});"
                    )
            lines.append("")

        lines.append("SET FOREIGN_KEY_CHECKS=1;")
        cur.close()

        with open(backup_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))

        _log_activity(
            session["user_id"], "Database Backup", f"Created backup: {backup_filename}"
        )
        return jsonify({"message": "Backup created", "filename": backup_filename}), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/backups/<backup_name>/restore", methods=["POST"])
@login_required
@role_required("admin")
def api_restore_backup(backup_name):
    from pathlib import Path

    if not _is_valid_backup_name(backup_name):
        return jsonify({"error": "Invalid backup file"}), 400

    backup_path = Path(current_app.root_path) / "static" / "backups" / backup_name
    if not backup_path.exists():
        return jsonify({"error": "Backup file not found"}), 404

    try:
        with open(backup_path, "r", encoding="utf-8") as f:
            sql_content = f.read()

        statements = []
        current = []
        for line in sql_content.splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("--"):
                continue
            current.append(line)
            if stripped.endswith(";"):
                statements.append(" ".join(current))
                current = []

        cur = mysql.connection.cursor()
        executed = 0
        for stmt in statements:
            stmt = stmt.strip()
            if stmt:
                cur.execute(stmt)
                executed += 1
        mysql.connection.commit()
        cur.close()

        _log_activity(
            session["user_id"],
            "Database Restore",
            f"Restored from: {backup_name} ({executed} statements)",
        )
        return jsonify({
            "message": f"Database restored from {backup_name}",
            "statements_executed": executed,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/backups/<backup_name>", methods=["DELETE"])
@login_required
@role_required("admin")
def api_delete_backup(backup_name):
    from pathlib import Path

    if not _is_valid_backup_name(backup_name):
        return jsonify({"error": "Invalid backup file"}), 400

    backup_path = Path(current_app.root_path) / "static" / "backups" / backup_name
    if not backup_path.exists():
        return jsonify({"error": "Backup file not found"}), 404

    try:
        backup_path.unlink()
        _log_activity(
            session["user_id"], "Backup Deleted", f"Deleted backup: {backup_name}"
        )
        return jsonify({"message": f"Backup '{backup_name}' deleted"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@api.route("/backups/<backup_name>/download", methods=["GET"])
@login_required
@role_required("admin")
def api_download_backup(backup_name):
    from pathlib import Path

    if not _is_valid_backup_name(backup_name):
        return jsonify({"error": "Invalid backup file"}), 400

    backup_path = Path(current_app.root_path) / "static" / "backups" / backup_name
    if not backup_path.exists():
        return jsonify({"error": "Backup file not found"}), 404

    _log_activity(
        session["user_id"], "Backup Downloaded", f"Downloaded backup: {backup_name}"
    )
    return send_file(
        backup_path, as_attachment=True, download_name=backup_name, mimetype="text/plain"
    )


@api.route("/export/<format_type>", methods=["GET"])
@login_required
@role_required("admin")
def api_export_database(format_type):
    """Unified export: sql, pdf, excel, csv."""
    exporters = {
        "sql": export_database_sql,
        "pdf": export_database_pdf,
        "excel": export_database_excel,
        "csv": export_database_csv,
    }
    exporter = exporters.get(format_type.lower())
    if exporter is None:
        return jsonify({"error": f"Unknown format: {format_type}"}), 400

    try:
        buffer, filename, mimetype = exporter()
        _log_activity(
            session["user_id"],
            "Database Export",
            f"Exported database as {format_type.lower()}: {filename}",
        )
        return send_file(
            buffer,
            as_attachment=True,
            download_name=filename,
            mimetype=mimetype,
        )
    except Exception:
        current_app.logger.exception("Database export failed")
        return jsonify({"error": "Database export failed"}), 500


# ───────────────────────────────────────────
# REFERENCE / TRACKING
# ───────────────────────────────────────────
@api.route("/track/<reference_no>", methods=["GET"])
def api_track_case(reference_no):
    """Public endpoint — no auth required."""
    try:
        cur = mysql.connection.cursor()
        cur.execute(
            """
            SELECT reference_no, complainant_name, incident_location,
                   status, created_at, ioc
            FROM cases WHERE reference_no=%s
            """,
            (reference_no,),
        )
        row = cur.fetchone()
        cur.close()

        if not row:
            return jsonify({"error": "Case not found"}), 404

        return jsonify({
            "case": {
                "reference_no": row[0],
                "complainant_name": row[1],
                "incident_location": row[2],
                "status": row[3],
                "created_at": _serialize_datetime(row[4]),
                "ioc": row[5],
            }
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ───────────────────────────────────────────
# POLICE STATIONS (reference data)
# ───────────────────────────────────────────
@api.route("/police-stations", methods=["GET"])
@login_required
def api_police_stations():
    stations = _get_police_stations()
    return jsonify({"stations": stations})


# ───────────────────────────────────────────
# DISTRICTS (reference data for forms)
# ───────────────────────────────────────────
@api.route("/districts", methods=["GET"])
@login_required
def api_districts():
    from .services.hotspot_service import MANILA_DISTRICTS

    districts = []
    for district_id in sorted(MANILA_DISTRICTS.keys()):
        d = MANILA_DISTRICTS[district_id]
        districts.append({
            "id": district_id,
            "name": d["name"],
            "barangays": d["barangays"],
        })
    return jsonify({"districts": districts})


# ───────────────────────────────────────────
# OFFICERS (for dropdowns)
# ───────────────────────────────────────────
@api.route("/officers", methods=["GET"])
@login_required
def api_officers():
    try:
        cur = mysql.connection.cursor()
        cur.execute("""
            SELECT id, full_name FROM users
            WHERE role='officer' AND is_active=1
            ORDER BY full_name ASC
        """)
        officers = [{"id": r[0], "full_name": r[1]} for r in cur.fetchall()]
        cur.close()
        return jsonify({"officers": officers})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
