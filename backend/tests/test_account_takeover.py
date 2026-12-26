from copy import deepcopy


def test_account_takeover_is_hard_blocked_even_with_valid_transaction_shape(client):
    payload = {
        "transaction_id": "TXN_TAKEOVER_0308",
        "user_id": "USR_TAKEOVER_DEMO",
        "amount": 80000.0,
        "currency": "INR",
        "receiver_id": "xyz.receiver@upi",
        "receiver_name": "XYZ Receiver",
        "receiver_type": "unverified_p2p",
        "timestamp": "2026-10-09T03:08:00+05:30",
        "device_id": "DEV_APPL_IPHONE_15_PRO_ENCLAVE",
        "device_type": "ios",
        "device_name": "Apple iPhone 15 Pro",
        "location": {
            "latitude": 12.9716,
            "longitude": 77.5946,
            "city": "Bengaluru",
            "country": "IND",
        },
        "ip_address": "49.207.214.88",
        "user_context": {
            "account_age_days": 580,
            "previous_transaction_count": 312,
            "usual_transaction_range": {"min": 150.0, "max": 5000.0},
        },
        "note": "Night transfer",
    }

    response = client.post("/transactions/evaluate", json=deepcopy(payload))
    assert response.status_code == 200, response.text

    body = response.json()
    assert body["decision"] == "BLOCK"
    assert body["risk_level"] == "HIGH"
    assert body["policy_applied"] == "POLICY_ACCOUNT_TAKEOVER_HARD_BLOCK"
    assert "ACCOUNT_TAKEOVER_SUSPECTED" in body["reason_codes"]
    assert "UNUSUAL_HOUR" in body["reason_codes"]
    assert "UNUSUAL_AMOUNT" in body["reason_codes"]
    assert "NEW_RECEIVER" in body["reason_codes"]


def test_high_value_new_recipient_and_new_device_pattern_is_hard_blocked(client):
    payload = {
        "transaction_id": "TXN_HIGH_VALUE_DEVICE_RECIPIENT",
        "user_id": "USR_HIGH_VALUE_RISK_DEMO",
        "amount": 50000.0,
        "currency": "INR",
        "receiver_id": "shadow.crypto.p2p@airtel",
        "receiver_name": "P2P Instant Cashout",
        "receiver_type": "unverified_p2p",
        "timestamp": "2026-12-23T18:00:00+05:30",
        "device_id": "DEV_ROOTED_EMU_X86",
        "device_type": "android_emulator",
        "device_name": "Unrecognized device",
        "location": {
            "latitude": 12.9716,
            "longitude": 77.5946,
            "city": "Bengaluru",
            "country": "IND",
        },
        "ip_address": "49.207.214.88",
        "user_context": {
            "account_age_days": 580,
            "previous_transaction_count": 312,
            "usual_transaction_range": {"min": 150.0, "max": 5000.0},
        },
        "note": "Urgent transfer",
    }

    response = client.post("/transactions/evaluate", json=payload)
    assert response.status_code == 200, response.text

    body = response.json()
    assert body["decision"] == "BLOCK"
    assert body["risk_level"] == "HIGH"
    assert body["policy_applied"] == "POLICY_HIGH_CONFIDENCE_PAYMENT_BLOCK"
    assert "HIGH_CONFIDENCE_RISK_PATTERN" in body["reason_codes"]
    assert "NEW_RECEIVER" in body["reason_codes"]
    assert "NEW_DEVICE" in body["reason_codes"]
    assert "UNUSUAL_AMOUNT" in body["reason_codes"]



def test_new_receiver_high_value_and_unfamiliar_device_is_hard_blocked(client):
    payload = {
        "transaction_id": "TXN_NEW_RECEIVER_HIGH_CONFIDENCE",
        "user_id": "USR_NEW_RECEIVER_HIGH_CONFIDENCE",
        "amount": 90000.0,
        "currency": "INR",
        "receiver_id": "new.receiver.high@okaxis",
        "receiver_name": "Unverified New Recipient",
        "receiver_type": "new_receiver",
        "timestamp": "2026-12-27T18:00:00+05:30",
        "device_id": "DEV_ROOTED_EMU_X86",
        "device_type": "android_emulator",
        "device_name": "Unrecognized Android device",
        "location": {
            "latitude": 12.9716,
            "longitude": 77.5946,
            "city": "Bengaluru",
            "country": "IND",
        },
        "ip_address": "49.207.214.88",
        "user_context": {
            "account_age_days": 580,
            "previous_transaction_count": 312,
            "usual_transaction_range": {"min": 150.0, "max": 5000.0},
        },
        "note": "High-value transfer to a new UPI ID",
    }

    response = client.post("/transactions/evaluate", json=payload)
    assert response.status_code == 200, response.text

    body = response.json()
    assert body["decision"] == "BLOCK"
    assert body["risk_level"] == "HIGH"
    assert body["policy_applied"] == "POLICY_HIGH_CONFIDENCE_PAYMENT_BLOCK"
    assert "HIGH_CONFIDENCE_RISK_PATTERN" in body["reason_codes"]
    assert "NEW_RECEIVER" in body["reason_codes"]
    assert "NEW_DEVICE" in body["reason_codes"]
    assert "UNUSUAL_AMOUNT" in body["reason_codes"]
