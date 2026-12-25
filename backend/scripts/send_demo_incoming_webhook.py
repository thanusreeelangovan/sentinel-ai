"""Send a signed fictional incoming transaction event to a local SentinelAI API.

Run from the backend directory after setting SENTINELAI_WEBHOOK_SECRET:
    python -m scripts.send_demo_incoming_webhook
"""

import json
import os
import time
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.core.webhook_security import build_webhook_signature


API_BASE_URL = os.getenv("SENTINELAI_API_URL", "http://127.0.0.1:8000")
SECRET = os.getenv("SENTINELAI_WEBHOOK_SECRET", "")


def main() -> None:
    if not SECRET:
        raise SystemExit("Set SENTINELAI_WEBHOOK_SECRET in the backend environment first.")

    timestamp = str(int(time.time()))
    india_now = datetime.now(ZoneInfo("Asia/Kolkata"))
    event_time = india_now.replace(hour=3, minute=8, second=0, microsecond=0)
    if event_time > india_now:
        event_time -= timedelta(days=1)
    event = {
        "transaction_id": "DEMO-INCOMING-" + str(uuid.uuid4()),
        "user_id": "USR_DEMO_WEBHOOK",
        "amount": 25000,
        "currency": "INR",
        "receiver_id": "unknown.sender@unverified",
        "receiver_name": "Unverified incoming sender",
        "receiver_type": "unverified_p2p",
        "timestamp": event_time.isoformat(),
        "device_id": "DEV_NEW_UNRECOGNIZED_ANDROID",
        "device_type": "new_device",
        "device_name": "Unrecognised device context",
        "location": {
            "latitude": 19.0760,
            "longitude": 72.8777,
            "city": "Mumbai",
            "country": "IND",
        },
        "ip_address": "0.0.0.0",
        "user_context": {
            "account_age_days": 580,
            "previous_transaction_count": 312,
            "usual_transaction_range": {"min": 150, "max": 5000},
        },
        "note": "Fictional unattended incoming credit webhook test",
    }
    body = json.dumps(event, separators=(",", ":")).encode("utf-8")
    signature = build_webhook_signature(body, SECRET, timestamp)
    response = httpx.post(
        f"{API_BASE_URL.rstrip('/')}/webhooks/transactions/incoming",
        content=body,
        headers={
            "Content-Type": "application/json",
            "X-Sentinel-Timestamp": timestamp,
            "X-Sentinel-Signature": signature,
        },
        timeout=15.0,
    )
    print(f"HTTP {response.status_code}")
    print(response.text)
    response.raise_for_status()


if __name__ == "__main__":
    main()
