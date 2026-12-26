from app.rules.state import observe_user
from app.schemas.rules import RuleEngineResult
from app.schemas.transaction import Transaction

KNOWN_RECEIVER_TYPES = {"merchant", "user", "bank", "bank_account", "bank account", "new_receiver"}
UNUSUAL_RECEIVER_TYPES = {"new_merchant", "unverified_p2p", "new_receiver"}
EMULATOR_DEVICE_TYPES = {"android_emulator", "new_device"}
NIGHTTIME_HOURS = range(0, 5)
LOCATION_SHIFT_DEGREES = 1.0


def _clamp(score: float) -> float:
    return round(min(100.0, max(0.0, score)), 1)


def _velocity(recent_5m_count: int, recent_30m_count: int) -> tuple[float, list[str], list[str]]:
    """Score transaction bursts from persisted server-side rolling windows."""
    if recent_5m_count >= 5 or recent_30m_count >= 8:
        return 95.0, ["HIGH_TRANSACTION_VELOCITY"], ["Transaction burst exceeded the short-window activity threshold"]
    if recent_5m_count >= 3 or recent_30m_count >= 5:
        return 65.0, ["ELEVATED_TRANSACTION_FREQUENCY"], ["Transaction frequency is elevated within a rolling time window"]
    if recent_5m_count >= 2 or recent_30m_count >= 3:
        return 35.0, [], []
    return 10.0, [], []


def _receiver(transaction: Transaction, is_new_receiver: bool) -> tuple[float, list[str], list[str]]:
    score = 5.0
    rules: list[str] = []
    reasons: list[str] = []
    receiver_type = transaction.receiver_type.strip().lower()
    receiver_id = transaction.receiver_id.lower()
    unusual_receiver = is_new_receiver or transaction.user_context.previous_transaction_count == 0 or receiver_type in UNUSUAL_RECEIVER_TYPES or "crypto" in receiver_id or "shadow" in receiver_id
    if unusual_receiver:
        score += 60.0
        rules.append("NEW_RECEIVER")
        reasons.append("Receiver has limited transaction history")
    if receiver_type not in KNOWN_RECEIVER_TYPES:
        score += 40.0
        rules.append("UNKNOWN_RECEIVER_TYPE")
        reasons.append("Receiver type is not a recognized counterparty category")
    return _clamp(score), rules, reasons


def _amount_outside_usual_range(transaction: Transaction) -> bool:
    usual = transaction.user_context.usual_transaction_range
    return transaction.amount < usual.min or transaction.amount > usual.max


def _is_nighttime(transaction: Transaction) -> bool:
    return transaction.timestamp.hour in NIGHTTIME_HOURS


def _location_key(transaction: Transaction) -> tuple[float, float] | None:
    if transaction.location is None or transaction.location.latitude is None or transaction.location.longitude is None:
        return None
    return float(transaction.location.latitude), float(transaction.location.longitude)


def _is_new_location(history_locations: set[tuple[float, float]], current: tuple[float, float]) -> bool:
    return not any(abs(current[0]-latitude) < LOCATION_SHIFT_DEGREES and abs(current[1]-longitude) < LOCATION_SHIFT_DEGREES for latitude, longitude in history_locations)


def _behavioral(transaction: Transaction, is_new_device: bool, is_new_location: bool) -> tuple[float, list[str], list[str]]:
    score = 5.0
    rules: list[str] = []
    reasons: list[str] = []
    if _amount_outside_usual_range(transaction):
        score += 55.0
        rules.append("UNUSUAL_AMOUNT")
        reasons.append("Amount differs from the user's usual transaction range")
    device_type = transaction.device_type.strip().lower()
    device_id = transaction.device_id.lower()
    if is_new_device or device_type in EMULATOR_DEVICE_TYPES or "emu" in device_id or "bot" in device_id:
        score += 35.0
        rules.append("NEW_DEVICE")
        reasons.append("Transaction originated from a device not previously seen for this user")
    if is_new_location:
        score += 30.0
        rules.append("NEW_LOCATION")
        reasons.append("Transaction location differs from the user's observed locations")
    if _is_nighttime(transaction):
        score += 25.0
        rules.append("UNUSUAL_HOUR")
        reasons.append("Transaction occurred outside the user's typical daytime window")
    return _clamp(score), rules, reasons


def _history_flags(transaction: Transaction) -> tuple[bool, bool, bool]:
    history = observe_user(transaction)
    has_prior_history = transaction.user_context.previous_transaction_count > 0
    seen_user = bool(history.device_ids or history.receiver_ids)
    is_new_receiver = False
    is_new_device = False
    is_new_location = False
    current_location = _location_key(transaction)
    if not seen_user:
        # With no server-side observations, do not trust client-supplied lifetime
        # counts as proof that this specific receiver/device is familiar.
        receiver_type = transaction.receiver_type.strip().lower()
        device_type = transaction.device_type.strip().lower()
        receiver_is_unverified = receiver_type not in KNOWN_RECEIVER_TYPES
        device_is_unverified = (
            device_type in EMULATOR_DEVICE_TYPES
            or "new" in transaction.device_id.lower()
            or "emu" in transaction.device_id.lower()
        )
        is_new_receiver = receiver_is_unverified or not has_prior_history
        is_new_device = device_is_unverified or not has_prior_history
        history.device_ids.add(transaction.device_id)
        history.receiver_ids.add(transaction.receiver_id)
        if current_location is not None:
            history.locations.add(current_location)
        return is_new_receiver, is_new_device, is_new_location
    if transaction.receiver_id not in history.receiver_ids:
        is_new_receiver = True
        history.receiver_ids.add(transaction.receiver_id)
    if transaction.device_id not in history.device_ids:
        is_new_device = True
        history.device_ids.add(transaction.device_id)
    if current_location is not None:
        is_new_location = _is_new_location(history.locations, current_location)
        history.locations.add(current_location)
    return is_new_receiver, is_new_device, is_new_location


def evaluate_rules(transaction: Transaction, recent_5m_count: int = 0, recent_30m_count: int = 0) -> RuleEngineResult:
    is_new_receiver, is_new_device, is_new_location = _history_flags(transaction)
    velocity_score, velocity_rules, velocity_reasons = _velocity(recent_5m_count, recent_30m_count)
    receiver_score, receiver_rules, receiver_reasons = _receiver(transaction, is_new_receiver)
    behavioral_score, behavioral_rules, behavioral_reasons = _behavioral(transaction, is_new_device, is_new_location)
    return RuleEngineResult(
        velocity_score=velocity_score,
        receiver_score=receiver_score,
        behavioral_score=behavioral_score,
        rules_triggered=velocity_rules + receiver_rules + behavioral_rules,
        reason_codes=velocity_reasons + receiver_reasons + behavioral_reasons,
    )
