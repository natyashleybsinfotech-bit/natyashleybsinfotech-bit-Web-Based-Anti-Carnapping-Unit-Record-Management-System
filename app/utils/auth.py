from functools import wraps

from flask import jsonify, request, session


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Authentication required"}), 401
        if (
            session.get("force_password_change")
            and request.path not in ("/api/auth/change-password", "/api/auth/logout")
        ):
            return (
                jsonify(
                    {
                        "error": "You must change your temporary password before continuing",
                        "code": "password_change_required",
                    }
                ),
                403,
            )
        return view(*args, **kwargs)

    return wrapped


def role_required(*roles):
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if "user_id" not in session:
                return jsonify({"error": "Authentication required"}), 401
            if session.get("role") not in roles:
                return jsonify({"error": "Unauthorized — insufficient role"}), 403
            return view(*args, **kwargs)

        return wrapped

    return decorator
