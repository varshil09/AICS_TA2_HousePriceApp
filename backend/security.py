"""Cybersecurity utilities for the Ames House Price Prediction & Active Learning API.

Provides:
1. Cryptographic SHA-256 manifest generation and verification for ML artifacts
   (mitigates CWE-502 untrusted pickle/joblib deserialization & model tampering).
2. Strict server-side input validation, injection pattern detection, and domain bounds.
3. AI-based Out-of-Distribution (OOD) / adversarial input scoring via IsolationForest + Z-score.
4. Active-learning feedback poisoning guard (detects manipulated actual_price submissions).
5. Thread-safe sliding-window rate limiting to deter Model Extraction and DoS attacks.
6. In-memory Security Audit Log for live monitoring.
"""

from collections import deque
from datetime import datetime, timezone
import base64
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import threading
import time
import numpy as np


MANIFEST_FILENAME = "model_hashes.json"

REQUIRED_MODEL_FILES = [
    "ridge_model.pkl",
    "scaler.pkl",
    "label_encoders.pkl",
    "imputation_values.pkl",
    "feature_info.pkl",
    "anomaly_detector.pkl",
]

NUMERIC_BOUNDS = {
    "GrLivArea": (300, 10000),
    "TotalBsmtSF": (0, 10000),
    "LotArea": (1000, 200000),
    "1stFlrSF": (300, 10000),
    "2ndFlrSF": (0, 10000),
    "OverallQual": (1, 10),
    "OverallCond": (1, 10),
    "YearBuilt": (1800, 2026),
    "YearRemodAdd": (1800, 2026),
    "BedroomAbvGr": (0, 10),
    "KitchenAbvGr": (0, 5),
    "TotRmsAbvGrd": (1, 20),
    "FullBath": (0, 6),
    "HalfBath": (0, 5),
    "GarageCars": (0, 6),
    "GarageArea": (0, 2500),
    "Fireplaces": (0, 5),
    "WoodDeckSF": (0, 2000),
    "OpenPorchSF": (0, 1500),
    "LotFrontage": (0, 500),
}

INJECTION_PATTERN = re.compile(
    r"(<script|</script|javascript:|onerror=|onload=|\bunion\s+select\b|\bdrop\s+table\b|\bor\s+1\s*=\s*1\b|--|;|`|\$\{)",
    re.IGNORECASE,
)


def compute_sha256(filepath: str) -> str:
    sha = hashlib.sha256()
    with open(filepath, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            sha.update(chunk)
    return sha.hexdigest()


def generate_manifest(model_dir: str, filenames=None) -> str:
    filenames = filenames or REQUIRED_MODEL_FILES
    hashes = {}
    for name in filenames:
        path = os.path.join(model_dir, name)
        if not os.path.isfile(path):
            raise FileNotFoundError(f"Cannot hash missing artifact: {path}")
        hashes[name] = compute_sha256(path)

    manifest = {
        "algorithm": "sha256",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "files": hashes,
    }
    manifest_path = os.path.join(model_dir, MANIFEST_FILENAME)
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    return manifest_path


def verify_manifest(model_dir: str, filenames=None) -> dict:
    filenames = filenames or REQUIRED_MODEL_FILES
    manifest_path = os.path.join(model_dir, MANIFEST_FILENAME)

    if not os.path.isfile(manifest_path):
        return {
            "verified": False,
            "error": "Model integrity manifest missing.",
            "files": {},
        }

    try:
        with open(manifest_path, "r", encoding="utf-8") as f:
            manifest = json.load(f)
    except Exception:
        return {
            "verified": False,
            "error": "Model integrity manifest is unreadable or corrupted.",
            "files": {},
        }

    expected_files = manifest.get("files", {})
    file_results = {}
    all_ok = True

    for name in filenames:
        path = os.path.join(model_dir, name)
        expected_hash = expected_files.get(name)
        if not expected_hash:
            file_results[name] = {"status": "MISSING_IN_MANIFEST"}
            all_ok = False
            continue
        if not os.path.isfile(path):
            file_results[name] = {"status": "MISSING_FILE"}
            all_ok = False
            continue

        actual_hash = compute_sha256(path)
        if actual_hash == expected_hash:
            file_results[name] = {
                "status": "VERIFIED",
                "sha256_prefix": actual_hash[:12],
            }
        else:
            file_results[name] = {
                "status": "TAMPERED",
                "expected_prefix": expected_hash[:12],
                "actual_prefix": actual_hash[:12],
            }
            all_ok = False

    return {
        "verified": all_ok,
        "algorithm": manifest.get("algorithm", "sha256"),
        "generated_at": manifest.get("generated_at"),
        "files": file_results,
        "error": None if all_ok else "Model artifact integrity verification failed.",
    }


def _contains_injection(value) -> bool:
    if isinstance(value, str):
        return bool(INJECTION_PATTERN.search(value))
    return False


def validate_and_sanitize_input(data, feature_info: dict, label_encoders: dict):
    if not isinstance(data, dict) or not data:
        return None, "Request body must be a non-empty JSON object.", "INPUT_VALIDATION_BLOCKED"

    allowed_features = set(feature_info["features"])
    numeric_cols = set(feature_info["numeric_cols"])
    categorical_cols = set(feature_info["categorical_cols"])

    unknown_keys = [k for k in data.keys() if k not in allowed_features]
    if unknown_keys:
        return (
            None,
            f"Unexpected input field(s): {', '.join(str(k) for k in unknown_keys[:5])}.",
            "INPUT_VALIDATION_BLOCKED",
        )

    cleaned = {}

    for col in feature_info["features"]:
        if col not in data or data[col] is None or data[col] == "":
            continue

        raw_val = data[col]

        if _contains_injection(raw_val) or _contains_injection(col):
            return (
                None,
                f"Potentially malicious payload detected in field '{col}'.",
                "INJECTION_ATTEMPT_BLOCKED",
            )

        if col in numeric_cols:
            if isinstance(raw_val, bool):
                return None, f"Field '{col}' must be a valid number.", "INPUT_VALIDATION_BLOCKED"

            try:
                num_val = float(raw_val)
            except (TypeError, ValueError):
                return None, f"Field '{col}' must be a valid number.", "INPUT_VALIDATION_BLOCKED"

            if not math.isfinite(num_val):
                return None, f"Field '{col}' must be a finite number.", "INPUT_VALIDATION_BLOCKED"

            if col in NUMERIC_BOUNDS:
                low, high = NUMERIC_BOUNDS[col]
                if num_val < low or num_val > high:
                    return (
                        None,
                        f"Field '{col}' ({num_val:g}) is outside allowed bounds [{low}, {high}].",
                        "INPUT_VALIDATION_BLOCKED",
                    )

            cleaned[col] = num_val

        elif col in categorical_cols:
            if not isinstance(raw_val, str):
                return None, f"Field '{col}' must be a text category.", "INPUT_VALIDATION_BLOCKED"

            val_str = raw_val.strip()
            allowed_classes = set(label_encoders[col].classes_.tolist())
            if val_str not in allowed_classes:
                return (
                    None,
                    f"Unsupported category value for '{col}'.",
                    "INPUT_VALIDATION_BLOCKED",
                )
            cleaned[col] = val_str

    if not cleaned:
        return None, "At least one valid house feature is required.", "INPUT_VALIDATION_BLOCKED"

    if "YearBuilt" in cleaned and "YearRemodAdd" in cleaned:
        if cleaned["YearRemodAdd"] < cleaned["YearBuilt"]:
            return (
                None,
                "YearRemodAdd cannot be earlier than YearBuilt.",
                "INPUT_VALIDATION_BLOCKED",
            )

    if "GrLivArea" in cleaned and "1stFlrSF" in cleaned:
        second_flr = cleaned.get("2ndFlrSF", 0)
        if cleaned["1stFlrSF"] + second_flr > cleaned["GrLivArea"] * 1.5 + 200:
            return (
                None,
                "Floor areas exceed declared GrLivArea beyond plausible limits.",
                "INPUT_VALIDATION_BLOCKED",
            )

    return cleaned, None, None


def validate_feedback_submission(actual_price, user_rating, predicted_price: float):
    """Guard active-learning feedback against label poisoning attacks."""
    if isinstance(actual_price, bool):
        return None, None, "Actual price must be numeric."
    try:
        price_val = float(actual_price)
    except (TypeError, ValueError):
        return None, None, "Actual price must be numeric."

    if not math.isfinite(price_val) or price_val < 10000 or price_val > 2000000:
        return (
            None,
            None,
            "Feedback rejected: actual_price must be within realistic Ames bounds [$10,000, $2,000,000].",
        )

    if predicted_price and predicted_price > 0:
        ratio = price_val / predicted_price
        if ratio > 3.0 or ratio < 0.3:
            return (
                None,
                None,
                f"Feedback quarantined as potential active-learning poisoning "
                f"(submitted ${price_val:,.0f} vs predicted ${predicted_price:,.0f}).",
            )

    try:
        rating_val = int(user_rating)
    except (TypeError, ValueError):
        rating_val = 3
    rating_val = max(1, min(5, rating_val))
    return price_val, rating_val, None


def assess_input_anomaly(X_scaled: np.ndarray, feature_names: list, anomaly_detector) -> dict:
    z_vec = np.asarray(X_scaled[0], dtype=float)
    abs_z = np.abs(z_vec)
    max_z = float(np.max(abs_z))
    mean_abs_z = float(np.mean(abs_z))

    top_indices = np.argsort(abs_z)[::-1][:3]
    top_features = [
        {"feature": feature_names[idx], "z_score": round(float(z_vec[idx]), 2)}
        for idx in top_indices
        if abs_z[idx] >= 2.0
    ]

    iso_pred = int(anomaly_detector.predict(X_scaled)[0])
    iso_score = float(anomaly_detector.decision_function(X_scaled)[0])

    z_component = min(60.0, (max_z / 5.0) * 45.0 + (mean_abs_z / 2.5) * 15.0)
    iso_component = 40.0 if iso_pred == -1 else max(0.0, (0.12 - iso_score) * 120.0)
    risk_score = int(min(100, max(0, round(z_component + iso_component))))

    if risk_score >= 70 or max_z >= 5.0:
        risk_level = "HIGH"
    elif risk_score >= 40 or iso_pred == -1 or max_z >= 3.0:
        risk_level = "MEDIUM"
    else:
        risk_level = "LOW"

    return {
        "risk_score": risk_score,
        "risk_level": risk_level,
        "anomaly_detected": risk_level in ("MEDIUM", "HIGH"),
        "isolation_forest_flag": iso_pred == -1,
        "max_z_score": round(max_z, 2),
        "top_anomalous_features": top_features,
    }


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 12, window_seconds: int = 30):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets = {}
        self._lock = threading.Lock()

    def check(self, client_key: str) -> tuple:
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._buckets.setdefault(client_key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(math.ceil(bucket[0] + self.window_seconds - now)))
                return False, 0, retry_after

            bucket.append(now)
            remaining = self.max_requests - len(bucket)
            return True, remaining, 0

    def remaining(self, client_key: str) -> int:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets.get(client_key)
            if not bucket:
                return self.max_requests
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            return max(0, self.max_requests - len(bucket))


class AdminTokenManager:
    """Token-based authentication for privileged admin actions (history delete/clear, retrain).

    - Loads ADMIN_TOKEN env var or generates a persistent random token in .admin_token.
    - Verifies admin token with hmac.compare_digest (constant-time).
    - Issues HMAC-SHA256 signed Bearer session tokens with expiration (TTL).
    """

    def __init__(self, secret_file: str, ttl_seconds: int = 3600):
        self.secret_file = secret_file
        self.ttl_seconds = ttl_seconds
        self.admin_token = self._load_or_create_admin_token()
        # Separate ephemeral signing key derived from admin_token for Bearer JWT-like tokens
        self._signing_key = hashlib.sha256(
            f"ames-session::{self.admin_token}".encode("utf-8")
        ).digest()

    def _load_or_create_admin_token(self) -> str:
        env_tok = os.environ.get("ADMIN_TOKEN", "").strip()
        if env_tok:
            return env_tok
        if os.path.isfile(self.secret_file):
            with open(self.secret_file, "r", encoding="utf-8") as f:
                existing = f.read().strip()
                if existing:
                    return existing
        generated = secrets.token_urlsafe(24)
        with open(self.secret_file, "w", encoding="utf-8") as f:
            f.write(generated)
        return generated

    def verify_passkey(self, candidate: str) -> bool:
        if not isinstance(candidate, str) or not candidate:
            return False
        return hmac.compare_digest(candidate.strip(), self.admin_token)

    def issue_bearer_token(self) -> dict:
        exp = int(time.time()) + self.ttl_seconds
        payload = json.dumps({"role": "admin", "exp": exp, "nonce": secrets.token_hex(8)}, separators=(",", ":"))
        payload_b64 = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii").rstrip("=")
        sig = hmac.new(self._signing_key, payload_b64.encode("ascii"), hashlib.sha256).digest()
        sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
        return {"token": f"{payload_b64}.{sig_b64}", "expires_in": self.ttl_seconds}

    def verify_bearer_token(self, token: str) -> bool:
        if not isinstance(token, str) or "." not in token:
            return False
        try:
            payload_b64, sig_b64 = token.strip().split(".", 1)
            expected_sig = hmac.new(
                self._signing_key, payload_b64.encode("ascii"), hashlib.sha256
            ).digest()
            expected_sig_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
            if not hmac.compare_digest(sig_b64, expected_sig_b64):
                return False
            padding = "=" * (-len(payload_b64) % 4)
            payload = json.loads(base64.urlsafe_b64decode(payload_b64 + padding).decode("utf-8"))
            if payload.get("role") != "admin":
                return False
            if int(payload.get("exp", 0)) < int(time.time()):
                return False
            return True
        except Exception:
            return False


class SecurityAuditLog:
    def __init__(self, max_events: int = 40):
        self._events = deque(maxlen=max_events)
        self._lock = threading.Lock()
        self.total_requests = 0
        self.blocked_requests = 0
        self.anomalies_flagged = 0
        self.poisoned_feedback_blocked = 0

    def record(self, event_type: str, severity: str, detail: str, client_ip: str = "127.0.0.1"):
        entry = {
            "timestamp": datetime.now(timezone.utc).strftime("%H:%M:%S UTC"),
            "event_type": event_type,
            "severity": severity,
            "client": client_ip,
            "detail": detail,
        }
        with self._lock:
            self._events.appendleft(entry)
            if event_type in ("PREDICTION_ALLOWED", "ANOMALY_WARN"):
                self.total_requests += 1
            if event_type in ("ANOMALY_WARN", "ANOMALY_BLOCKED"):
                self.anomalies_flagged += 1
            if event_type == "FEEDBACK_POISONING_BLOCKED":
                self.poisoned_feedback_blocked += 1
            if (
                severity == "CRITICAL"
                or event_type.endswith("_BLOCKED")
                or event_type == "RATE_LIMIT_EXCEEDED"
            ):
                if event_type != "MODEL_TAMPER_DETECTED":
                    self.total_requests += 1
                self.blocked_requests += 1

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "total_requests": self.total_requests,
                "blocked_requests": self.blocked_requests,
                "anomalies_flagged": self.anomalies_flagged,
                "poisoned_feedback_blocked": self.poisoned_feedback_blocked,
                "events": list(self._events),
            }
