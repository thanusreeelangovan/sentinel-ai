from pathlib import Path
import sys
BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path: sys.path.insert(0,str(BACKEND))
from app.rules.engine import _velocity

def test_no_recent_activity_is_low_velocity():
    score,codes,_ = _velocity(0,0)
    assert score == 10.0 and codes == []

def test_moderate_rolling_activity_is_elevated_not_high():
    score,codes,_ = _velocity(3,4)
    assert score == 65.0 and codes == ["ELEVATED_TRANSACTION_FREQUENCY"]

def test_five_transactions_in_five_minutes_is_high_velocity():
    score,codes,_ = _velocity(5,5)
    assert score == 95.0 and codes == ["HIGH_TRANSACTION_VELOCITY"]

def test_lifetime_count_is_not_an_input_to_velocity():
    assert _velocity(0,0)[0] == 10.0
