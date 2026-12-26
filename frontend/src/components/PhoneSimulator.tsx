import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  Ban,
  Battery,
  Camera,
  CheckCircle2,
  ChevronRight,
  Delete,
  Eye,
  EyeOff,
  Flag,
  Landmark,
  Loader2,
  Phone,
  PlayCircle,
  QrCode,
  ReceiptText,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Upload,
  Users,
  WalletCards,
  Wifi,
} from 'lucide-react';
import {
  DemoScenario,
  PaymentMethod,
  PaymentRecord,
  RiskAssessment,
  SharedTransaction,
  UpiContact,
} from '../types/sentinel';
import {
  DEFAULT_ACCOUNT,
  DEMO_SCENARIOS,
  INITIAL_RECENT_ACTIVITY,
  UPI_CONTACTS,
} from '../data/mockData';
import { blockReceiver, fetchBlockedReceivers, reportReceiver, unblockReceiver as unblockReceiverApi } from '../services/apiClient';

interface PhoneSimulatorProps {
  transactionPin: string;
  transaction: SharedTransaction;
  setTransaction: React.Dispatch<React.SetStateAction<SharedTransaction>>;
  assessment: RiskAssessment | null;
  evaluationError?: string | null;
  onExecuteTransaction: (tx: SharedTransaction) => void;
  onReset: () => void;
  isProcessing: boolean;
  pipelineStep: number;
  onLogEvent?: (eventType: string, details: Record<string, unknown> | string) => void;
}

type ScreenType =
  | 'home'
  | 'balance_pin'
  | 'balance'
  | 'contacts'
  | 'phone'
  | 'upi_id'
  | 'qr'
  | 'bank_transfer'
  | 'amount'
  | 'review'
  | 'payment_pin'
  | 'pipeline'
  | 'risk_interstitial'
  | 'takeover_block'
  | 'account_recovery'
  | 'account_secured'
  | 'stepup_pin'
  | 'payment_cancelled'
  | 'result'
  | 'activity'
  | 'activity_pin'
  | 'activity_detail'
  | 'overnight_alert';

const DEMO_MFA_CODE = '731904';
const HISTORY_STORAGE_KEY = 'sentinel_recent_activity';
const BLOCKED_STORAGE_KEY = 'sentinel_blocked_receivers';
const BALANCE_STORAGE_KEY = 'sentinel_account_balance';

const loadAccountBalance = (): number => {
  const raw = localStorage.getItem(BALANCE_STORAGE_KEY);
  if (raw === null) return DEFAULT_ACCOUNT.balance;
  const stored = Number(raw);
  return Number.isFinite(stored) && stored >= 0 ? stored : DEFAULT_ACCOUNT.balance;
};

const randomDigits = (length: number): string => {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => String(value % 10)).join('');
};

const newTransactionId = (): string =>
  `TXN-UPI-${randomDigits(6)}-${randomDigits(4)}`;

const formatAmount = (amount: number): string =>
  amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const loadHistory = (): PaymentRecord[] => {
  try {
    const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (saved) return JSON.parse(saved) as PaymentRecord[];
  } catch {
    // fall through to fixtures
  }
  return INITIAL_RECENT_ACTIVITY;
};

const loadBlocked = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(BLOCKED_STORAGE_KEY) || '[]') as string[];
  } catch {
    return [];
  }
};

const consumerReason = (code: string): string => {
  const labels: Record<string, string> = {
    HIGH_ANOMALY: 'This payment pattern is unusual for your account.',
    HIGH_CONFIDENCE_RISK_PATTERN: 'A much larger than usual amount is being sent to a new or unverified recipient from an unfamiliar device.',
    HIGH_TRANSACTION_VELOCITY: 'Several payment signals indicate unusually high activity.',
    NEW_RECEIVER: 'You have little or no payment history with this receiver.',
    UNKNOWN_RECEIVER_TYPE: 'The receiver category could not be fully verified.',
    UNUSUAL_AMOUNT: 'This amount is outside your usual payment range.',
    NEW_DEVICE: 'This payment is coming from an unfamiliar device.',
    NEW_LOCATION: 'The payment location differs from your recent activity.',
    UNUSUAL_HOUR: 'This payment is being made at an unusual time.',
    SUSPICIOUS_RECEIVER: 'The receiver has elevated risk signals.',
    BEHAVIORAL_DEVIATION: 'The payment differs from your recent usage pattern.',
    UNUSUAL_AMOUNT_SURGE: 'This amount is much higher than your usual payments.',
    EMULATOR_DEVICE_DETECTED: 'The device environment could not be trusted.',
  };
  return labels[code] || code.replace(/_/g, ' ').toLowerCase();
};

const buildReceiptBlob = async (record: PaymentRecord): Promise<Blob> => {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1250;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Receipt rendering is unavailable');

  ctx.fillStyle = '#0b0b0f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 46px system-ui';
  ctx.fillText('BharatPay', 70, 100);

  ctx.fillStyle = '#22c55e';
  ctx.font = '700 38px system-ui';
  ctx.fillText('Payment processed', 70, 185);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px system-ui';
  ctx.fillText(`₹${formatAmount(record.amount)}`, 70, 295);

  ctx.font = '700 34px system-ui';
  ctx.fillText(record.recipientName, 70, 375);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 25px system-ui';
  ctx.fillText(record.recipientId, 70, 420);

  const rows: Array<[string, string]> = [
    ['Date & time', formatTime(record.timestamp)],
    ['Paid from', `${record.bankName} ${record.accountMask}`],
    ['UPI transaction ID', record.upiTransactionId],
    ['Reference number', record.referenceNumber],
    ['Status', record.status],
  ];

  let y = 540;
  rows.forEach(([label, value]) => {
    ctx.fillStyle = '#71717a';
    ctx.font = '500 22px system-ui';
    ctx.fillText(label, 70, y);
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '600 27px system-ui';
    ctx.fillText(value, 70, y + 42);
    y += 125;
  });

  ctx.fillStyle = '#52525b';
  ctx.font = '500 20px system-ui';
  ctx.fillText('Protected by SentinelAI pre-authorization risk checks', 70, 1170);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Could not create receipt image'));
    }, 'image/png');
  });
};

export const PhoneSimulator: React.FC<PhoneSimulatorProps> = ({
  transactionPin,
  transaction,
  setTransaction,
  assessment,
  evaluationError,
  onExecuteTransaction,
  onReset,
  isProcessing,
  pipelineStep,
  onLogEvent,
}) => {
  const [screen, setScreen] = useState<ScreenType>('home');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CONTACT');
  const [selectedContact, setSelectedContact] = useState<UpiContact | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [upiInput, setUpiInput] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountConfirm, setBankAccountConfirm] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [accountBalance, setAccountBalance] = useState<number>(loadAccountBalance);
  const [balanceVisible, setBalanceVisible] = useState(false);
  const [history, setHistory] = useState<PaymentRecord[]>(loadHistory);
  const [selectedRecord, setSelectedRecord] = useState<PaymentRecord | null>(null);
  const [lastReceipt, setLastReceipt] = useState<PaymentRecord | null>(null);
  const [blockedReceivers, setBlockedReceivers] = useState<string[]>(loadBlocked);
  const [reportReason, setReportReason] = useState('Suspected scam');
  const [reportState, setReportState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [reportMessage, setReportMessage] = useState('');
  const [qrMessage, setQrMessage] = useState('Point the camera at a UPI QR or upload one from your gallery.');
  const [cameraActive, setCameraActive] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [takeoverDemo, setTakeoverDemo] = useState(false);
  const [accountFrozen, setAccountFrozen] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const recordedRiskTransactionRef = useRef<string | null>(null);
  // A payment can be finalized only after a matching PIN was entered for this exact transaction.
  const pinAuthorizedTransactionRef = useRef<string | null>(null);
  // Prevent a second confirmation click from replaying the same PIN attempt.
  const pinAttemptInProgressRef = useRef(false);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return UPI_CONTACTS;
    return UPI_CONTACTS.filter(contact =>
      [contact.name, contact.vpa, contact.phone, contact.category]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [searchQuery]);

  const recentPayees = useMemo(() => {
    const seen = new Set<string>();
    const contactsFromHistory = history
      .map(record => UPI_CONTACTS.find(contact => contact.vpa === record.recipientId))
      .filter((contact): contact is UpiContact => Boolean(contact))
      .filter(contact => {
        if (seen.has(contact.vpa)) return false;
        seen.add(contact.vpa);
        return true;
      });

    return {
      people: contactsFromHistory
        .filter(contact => contact.receiver_type === 'user')
        .slice(0, 5),
      businesses: contactsFromHistory
        .filter(contact => contact.receiver_type !== 'user')
        .slice(0, 5),
    };
  }, [history]);

  const persistHistory = (records: PaymentRecord[]) => {
    setHistory(records);
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
    window.dispatchEvent(new Event('sentinel-activity-updated'));
  };

  const persistBlocked = (blocked: string[]) => {
    setBlockedReceivers(blocked);
    localStorage.setItem(BLOCKED_STORAGE_KEY, JSON.stringify(blocked));
  };

  const resetSensitiveState = () => {
    setPin('');
    setPinError(null);
    setBalanceVisible(false);
  };

  const goHome = () => {
    stopCamera();
    pinAttemptInProgressRef.current = false;
    pinAuthorizedTransactionRef.current = null;
    resetSensitiveState();
    setScreen('home');
    setSelectedRecord(null);
    setSearchQuery('');
    setQrMessage('Point the camera at a UPI QR or upload one from your gallery.');
    setShareMessage('');
  };

  const stopCamera = () => {
    if (scanTimerRef.current) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    let cancelled = false;
    fetchBlockedReceivers(transaction.user_id)
      .then(records => {
        if (!cancelled) {
          const ids = records.map(record => record.receiver_id);
          persistBlocked(Array.from(new Set([...blockedReceivers, ...ids])));
        }
      })
      .catch(() => {
        // Local blocked-receiver state remains available when the API is offline.
      });
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction.user_id]);

  const applyRecipient = (
    name: string,
    id: string,
    receiverType: string,
    method: PaymentMethod,
    presetAmount?: number,
    presetNote?: string,
    riskyDevice = false,
  ) => {
    if (accountFrozen) {
      setPinError('Payments are temporarily frozen after account recovery. Reset the simulator to start a new demo session.');
      return;
    }

    setTakeoverDemo(false);
    pinAttemptInProgressRef.current = false;
    pinAuthorizedTransactionRef.current = null;

    if (blockedReceivers.includes(id)) {
      setPinError('This receiver is blocked. Unblock them before starting another payment.');
      return;
    }

    setPaymentMethod(method);
    setSelectedContact(
      UPI_CONTACTS.find(item => item.vpa === id) || {
        id,
        name,
        vpa: id,
        phone: '',
        category: method === 'BANK_TRANSFER' ? 'Bank beneficiary' : 'UPI recipient',
        initials: name
          .split(' ')
          .map(part => part[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
        verified: receiverType !== 'unverified_p2p',
        receiver_type: receiverType,
      },
    );
    setAmountInput(presetAmount ? String(presetAmount) : '');
    setNote(presetNote || '');
    setTransaction(prev => ({
      ...prev,
      transaction_id: newTransactionId(),
      amount: presetAmount || 0,
      receiver_id: id,
      receiver_name: name,
      receiver_type: receiverType,
      timestamp: new Date().toISOString(),
      note: presetNote || '',
      device_type: riskyDevice ? 'android_emulator' : 'ios',
      device_id: riskyDevice ? 'DEV_ROOTED_EMU_X86' : 'DEV_APPL_IPHONE_15_PRO_ENCLAVE',
    }));
    setPinError(null);
    setScreen(presetAmount ? 'review' : 'amount');
  };

  const handleContact = (contact: UpiContact) => {
    applyRecipient(contact.name, contact.vpa, contact.receiver_type, 'CONTACT');
  };

  const resolvePhone = () => {
    const normalized = phoneInput.replace(/\D/g, '').slice(-10);
    const contact = UPI_CONTACTS.find(item => item.phone === normalized);
    if (!contact) {
      setPinError('No UPI account was found for this demo phone number.');
      return;
    }
    applyRecipient(contact.name, contact.vpa, contact.receiver_type, 'PHONE');
  };

  const resolveUpi = () => {
    const value = upiInput.trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,}@[a-z0-9._-]{2,}$/i.test(value)) {
      setPinError('Enter a valid UPI ID, for example neha.sharma@oksbi.');
      return;
    }
    const contact = UPI_CONTACTS.find(item => item.vpa.toLowerCase() === value);
    const fallbackName = value.split('@')[0].replace(/[._-]+/g, ' ');
    applyRecipient(
      contact?.name || fallbackName.replace(/\b\w/g, char => char.toUpperCase()),
      value,
      contact?.receiver_type || 'new_merchant',
      'UPI_ID',
    );
  };

  const resolveBankTransfer = () => {
    if (!/^\d{8,18}$/.test(bankAccountNumber)) {
      setPinError('Enter a valid 8-18 digit account number.');
      return;
    }
    if (bankAccountNumber !== bankAccountConfirm) {
      setPinError('Account numbers do not match.');
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankIfsc)) {
      setPinError('Enter a valid IFSC code.');
      return;
    }

    const suffix = bankAccountNumber.slice(-4);
    applyRecipient(
      `Bank beneficiary •••• ${suffix}`,
      `bank:${bankAccountNumber}`,
      'bank_account',
      'BANK_TRANSFER',
    );
  };

  const parseUpiUri = (raw: string) => {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'upi:' || url.hostname !== 'pay') {
        throw new Error('This QR is not a UPI payment QR.');
      }
      const vpa = url.searchParams.get('pa');
      if (!vpa) throw new Error('UPI QR is missing the payee address.');
      const name = url.searchParams.get('pn') || vpa.split('@')[0];
      const amountParam = url.searchParams.get('am');
      const amount = amountParam ? Number(amountParam) : undefined;
      const qrNote = url.searchParams.get('tn') || '';

      const contact = UPI_CONTACTS.find(item => item.vpa.toLowerCase() === vpa.toLowerCase());
      applyRecipient(
        contact?.name || name,
        vpa,
        contact?.receiver_type || 'new_merchant',
        'QR',
        amount && Number.isFinite(amount) && amount > 0 ? amount : undefined,
        qrNote,
      );
      stopCamera();
    } catch (err: unknown) {
      setQrMessage(err instanceof Error ? err.message : 'Could not read this QR.');
    }
  };

  const decodeQrSource = async (source: ImageBitmap | HTMLVideoElement) => {
    const BarcodeDetectorCtor = (window as unknown as {
      BarcodeDetector?: new (options: { formats: string[] }) => {
        detect: (input: ImageBitmap | HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
    }).BarcodeDetector;

    if (!BarcodeDetectorCtor) {
      throw new Error('QR decoding is not supported by this browser. Use a recent Chromium-based browser.');
    }

    const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
    const results = await detector.detect(source);
    const raw = results[0]?.rawValue;
    if (!raw) throw new Error('No QR code was detected.');
    parseUpiUri(raw);
  };

  const handleQrUpload = async (file?: File) => {
    if (!file) return;
    try {
      setQrMessage('Reading QR…');
      const bitmap = await createImageBitmap(file);
      await decodeQrSource(bitmap);
      bitmap.close();
    } catch (err: unknown) {
      setQrMessage(err instanceof Error ? err.message : 'Unable to decode this QR.');
    }
  };

  const scanVideoFrame = async () => {
    if (!videoRef.current || !cameraStreamRef.current) return;
    try {
      await decodeQrSource(videoRef.current);
      return;
    } catch {
      scanTimerRef.current = window.setTimeout(scanVideoFrame, 550);
    }
  };

  const startCamera = async () => {
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraActive(true);
      setQrMessage('Align a UPI QR inside the frame.');
      window.setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          scanVideoFrame();
        }
      }, 50);
    } catch (err: unknown) {
      setQrMessage(err instanceof Error ? err.message : 'Camera permission was not granted.');
      setCameraActive(false);
    }
  };

  const confirmAmount = () => {
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPinError('Enter a valid payment amount.');
      return;
    }
    if (amount > 100000) {
      setPinError('Prototype UPI limit is ₹1,00,000 per transaction.');
      return;
    }
    if (amount > accountBalance) {
      setPinError('Insufficient balance for this payment.');
      return;
    }

    setTransaction(prev => ({
      ...prev,
      amount,
      timestamp: takeoverDemo ? prev.timestamp : new Date().toISOString(),
      note,
    }));
    setPinError(null);
    setScreen('review');
  };

  const completePinAttempt = (
    enteredPin: string,
    purpose: 'balance' | 'payment' | 'stepup' | 'activity',
  ) => {
    if (pinAttemptInProgressRef.current) return;
    if (enteredPin.length !== 4) {
      setPinError('Enter all 4 digits before confirming.');
      return;
    }

    // Confirmation is deliberately synchronous. The fourth digit only fills the
    // field; this function runs only when the user presses Confirm PIN.
    pinAttemptInProgressRef.current = true;

    if (enteredPin !== transactionPin) {
      pinAttemptInProgressRef.current = false;
      pinAuthorizedTransactionRef.current = null;
      setPin('');
      if (purpose === 'payment' || purpose === 'stepup') {
        setPinError('Incorrect demo UPI PIN. Enter 4092 to authorize this payment.');
        setScreen('payment_cancelled');
        onReset();
        onLogEvent?.(
          purpose === 'stepup' ? 'MEDIUM_RISK_STEPUP_PIN_MISMATCH' : 'PAYMENT_PIN_MISMATCH',
          {
            transaction_id: transaction.transaction_id,
            amount: transaction.amount,
            outcome: 'PAYMENT_CANCELLED',
          },
        );
        return;
      }
      setPinError('Incorrect demo UPI PIN. Please try again.');
      window.setTimeout(() => pinInputRef.current?.focus(), 0);
      return;
    }

    setPin('');
    setPinError(null);

    if (purpose === 'balance') {
      pinAttemptInProgressRef.current = false;
      setBalanceVisible(true);
      setScreen('balance');
    } else if (purpose === 'activity') {
      pinAttemptInProgressRef.current = false;
      setScreen('activity_detail');
    } else if (purpose === 'payment' || purpose === 'stepup') {
      // Risk approval is not payment authorization. A correct, explicit PIN
      // confirmation is required for this exact transaction.
      pinAuthorizedTransactionRef.current = transaction.transaction_id;
      completePayment(enteredPin);
    }
  };

  const updatePin = (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '').slice(0, 4);
    setPin(digits);
    setPinError(null);
    // Do not submit here. The user must press Confirm PIN.
  };

  const addPinDigit = (digit: string) => {
    if (pin.length >= 4) return;
    updatePin(pin + digit);
    window.setTimeout(() => pinInputRef.current?.focus(), 0);
  };

  const completePayment = (authorizedPin: string) => {
    // Defense in depth: never process a payment unless this payment flow
    // supplied the exact 4-digit PIN again after risk assessment.
    if (
      authorizedPin.length !== 4 ||
      authorizedPin !== transactionPin ||
      pinAuthorizedTransactionRef.current !== transaction.transaction_id ||
      (screen !== 'payment_pin' && screen !== 'stepup_pin')
    ) {
      pinAuthorizedTransactionRef.current = null;
      pinAttemptInProgressRef.current = false;
      setPin('');
      setPinError('Enter your demo UPI PIN to authorize this payment.');
      setScreen('payment_pin');
      return;
    }

    // Consume authorization immediately so it cannot be replayed or reused.
    pinAuthorizedTransactionRef.current = null;
    const amount = transaction.amount;
    if (amount > accountBalance) {
      pinAttemptInProgressRef.current = false;
      setPinError(`Insufficient balance. Available: ₹${formatAmount(accountBalance)}.`);
      setScreen('review');
      return;
    }
    const nextBalance = accountBalance - amount;
    setAccountBalance(nextBalance);
    localStorage.setItem(BALANCE_STORAGE_KEY, String(nextBalance));
    window.dispatchEvent(new Event('sentinel-balance-updated'));

    const record: PaymentRecord = {
      id: crypto.randomUUID(),
      transactionId: transaction.transaction_id,
      upiTransactionId: randomDigits(12),
      referenceNumber: randomDigits(12),
      recipientName: transaction.receiver_name || transaction.receiver_id,
      recipientId: transaction.receiver_id,
      amount,
      currency: transaction.currency,
      timestamp: new Date().toISOString(),
      status: 'Payment processed',
      method: paymentMethod,
      bankName: DEFAULT_ACCOUNT.bankName,
      accountMask: DEFAULT_ACCOUNT.accountMask,
      note: transaction.note,
      decision: assessment?.decision,
      riskScore: assessment?.composite_score,
      riskReasons: assessment?.reason_codes,
      riskExplanation: assessment?.explanation,
      riskPolicy: assessment?.policy_applied,
      riskContributions: assessment?.feature_contributions,
      direction: 'DEBIT',
    };

    const updated = [record, ...history].slice(0, 20);
    persistHistory(updated);
    setLastReceipt(record);
    setScreen('result');
    onLogEvent?.('PAYMENT_PROCESSED', {
      transaction_id: record.transactionId,
      upi_transaction_id: record.upiTransactionId,
      decision: assessment?.decision,
    });
  };

  const recordBlockedTransaction = () => {
    if (!assessment || assessment.decision !== 'BLOCK') return;
    if (recordedRiskTransactionRef.current === transaction.transaction_id) return;
    recordedRiskTransactionRef.current = transaction.transaction_id;
    const record: PaymentRecord = {
      id: crypto.randomUUID(),
      transactionId: transaction.transaction_id,
      upiTransactionId: 'NOT_PROCESSED',
      referenceNumber: transaction.transaction_id,
      recipientName: transaction.receiver_name || transaction.receiver_id,
      recipientId: transaction.receiver_id,
      amount: transaction.amount,
      currency: transaction.currency,
      timestamp: transaction.timestamp,
      status: 'Blocked',
      method: paymentMethod,
      bankName: DEFAULT_ACCOUNT.bankName,
      accountMask: DEFAULT_ACCOUNT.accountMask,
      note: transaction.note,
      decision: 'BLOCK',
      riskScore: assessment.composite_score,
      riskReasons: assessment.reason_codes,
      riskExplanation: `SentinelAI blocked this ₹${formatAmount(transaction.amount)} payment to ${transaction.receiver_name || transaction.receiver_id}. ${assessment.reason_codes.map(consumerReason).join(' ')} No funds were deducted in this simulation.`,
      riskPolicy: assessment.policy_applied,
      riskContributions: assessment.feature_contributions,
      direction: 'DEBIT',
    };
    persistHistory([record, ...history].slice(0, 20));
    onLogEvent?.('HIGH_RISK_TRANSACTION_BLOCKED', {
      transaction_id: transaction.transaction_id,
      score: assessment.composite_score,
      reason_codes: assessment.reason_codes,
    });
  };

  useEffect(() => {
    if (isProcessing) {
      setScreen('pipeline');
      return;
    }
    if (!assessment || screen !== 'pipeline') return;

    if (assessment.decision === 'BLOCK') recordBlockedTransaction();

    if (assessment.risk_level === 'LOW') {
      // Low-risk transactions still require normal UPI PIN authorization.
      setPin('');
      setPinError(null);
      setScreen('payment_pin');
    } else if (
      assessment.policy_applied === 'POLICY_ACCOUNT_TAKEOVER_HARD_BLOCK' ||
      assessment.reason_codes.includes('ACCOUNT_TAKEOVER_SUSPECTED')
    ) {
      setScreen('takeover_block');
      onLogEvent?.('ACCOUNT_TAKEOVER_HARD_BLOCK', {
        transaction_id: transaction.transaction_id,
        amount: transaction.amount,
        receiver_id: transaction.receiver_id,
        policy: assessment.policy_applied,
      });
    } else {
      setScreen('risk_interstitial');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProcessing, assessment]);

  const cancelRiskPayment = () => {
    pinAttemptInProgressRef.current = false;
    pinAuthorizedTransactionRef.current = null;
    setLastReceipt(null);
    setScreen('home');
    onReset();
  };

  const blockCurrentReceiver = async () => {
    if (!blockedReceivers.includes(transaction.receiver_id)) {
      persistBlocked([...blockedReceivers, transaction.receiver_id]);
    }
    try {
      await blockReceiver(
        transaction.user_id,
        transaction.receiver_id,
        transaction.receiver_name,
      );
      setReportMessage(`${transaction.receiver_name || transaction.receiver_id} is blocked on this account.`);
    } catch {
      setReportMessage(
        `${transaction.receiver_name || transaction.receiver_id} is blocked locally; backend sync will retry when available.`,
      );
    }
  };

  const unblockReceiver = async (receiverId: string) => {
    persistBlocked(blockedReceivers.filter(item => item !== receiverId));
    try {
      await unblockReceiverApi(transaction.user_id, receiverId);
    } catch {
      // Local state is still updated for an offline prototype session.
    }
  };

  const submitHighRiskReport = async (reasonOverride?: string) => {
    setReportState('loading');
    setReportMessage('');
    const response = await reportReceiver({
      sender_id: transaction.user_id,
      receiver_id: transaction.receiver_id,
      risk_score: assessment?.composite_score || 0,
      reason: reasonOverride || reportReason,
      transaction_context: {
        transaction_id: transaction.transaction_id,
        amount: transaction.amount,
        currency: transaction.currency,
        receiver_name: transaction.receiver_name,
        device_id: transaction.device_id,
        note: transaction.note,
      },
    });
    if (response.ok) {
      setReportState('success');
      setReportMessage(response.reportId ? `Report reference: ${response.reportId}` : response.message);
    } else {
      setReportState('error');
      setReportMessage(response.message);
    }
  };

  const simulateOvernightDebit = () => {
    const amount = 25000;
    if (accountBalance < amount) {
      setPinError(`Insufficient demo balance to stage this alert. Available: ₹${formatAmount(accountBalance)}.`);
      return;
    }
    const occurredAt = new Date();
    occurredAt.setHours(3, 8, 0, 0);
    if (occurredAt.getTime() > Date.now()) occurredAt.setDate(occurredAt.getDate() - 1);
    const record: PaymentRecord = {
      id: crypto.randomUUID(),
      transactionId: newTransactionId(),
      upiTransactionId: 'EXTERNAL-DEBIT-SIM',
      referenceNumber: `ALERT-${randomDigits(8)}`,
      recipientName: 'Unrecognized Cashout Account',
      recipientId: 'overnight.cashout@airtel',
      amount,
      currency: 'INR',
      timestamp: occurredAt.toISOString(),
      status: 'Flagged for review',
      method: 'DEMO',
      bankName: DEFAULT_ACCOUNT.bankName,
      accountMask: DEFAULT_ACCOUNT.accountMask,
      note: 'Unrecognized external debit detected during overnight hours',
      decision: 'ALERT',
      riskScore: 92.4,
      riskReasons: ['UNUSUAL_HOUR', 'NEW_RECEIVER', 'NEW_DEVICE', 'UNUSUAL_AMOUNT'],
      riskExplanation: 'An externally initiated debit appeared at 3:08 AM, outside the usual activity window. The beneficiary and device context are unfamiliar, and the amount is materially above the usual transaction range. This is a simulated post-transaction alert.',
      direction: 'DEBIT',
    };
    const nextBalance = accountBalance - amount;
    setAccountBalance(nextBalance);
    localStorage.setItem(BALANCE_STORAGE_KEY, String(nextBalance));
    window.dispatchEvent(new Event('sentinel-balance-updated'));
    persistHistory([record, ...history].slice(0, 20));
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('SentinelAI security alert', {
          body: '₹25,000 unrecognized debit detected at 3:08 AM. Review the flagged activity.',
          tag: record.transactionId,
        });
      } catch {
        // The in-app alert remains available if the browser suppresses desktop notifications.
      }
    }
    setLastReceipt(record);
    setPinError(null);
    setScreen('overnight_alert');
    onLogEvent?.('OVERNIGHT_EXTERNAL_DEBIT_ALERT', {
      transaction_id: record.transactionId,
      amount,
      occurred_at: record.timestamp,
      risk_signals: record.riskReasons,
      source: 'SIMULATED_EXTERNAL_ACCOUNT_ACTIVITY',
    });
  };

  const runDemo = (scenario: DemoScenario) => {
    if (accountFrozen) {
      setPinError('Payments are temporarily frozen after account recovery. Reset the simulator to start a new demo session.');
      return;
    }
    if (scenario.id === 'demo-overnight') {
      simulateOvernightDebit();
      return;
    }

    const payee = scenario.payee;

    if (blockedReceivers.includes(payee.vpa)) {
      setPinError('This receiver is blocked. Unblock them before starting another payment.');
      return;
    }

    const contact =
      UPI_CONTACTS.find(item => item.vpa === payee.vpa) || {
        id: payee.id,
        name: payee.name,
        vpa: payee.vpa,
        phone: '',
        category: payee.category,
        initials: payee.initials,
        verified: payee.verified,
        receiver_type: payee.receiver_type,
      };

    pinAttemptInProgressRef.current = false;
    pinAuthorizedTransactionRef.current = null;
    setTakeoverDemo(Boolean(scenario.takeover));
    setPaymentMethod('DEMO');
    setSelectedContact(contact);
    setAmountInput(String(payee.defaultAmount));
    setNote(payee.defaultNote);
    setTransaction(prev => ({
      ...prev,
      transaction_id: newTransactionId(),
      user_id: scenario.id === 'demo-overnight'
        ? `USR_OVERNIGHT_DEMO_${randomDigits(6)}`
        : prev.user_id,
      amount: payee.defaultAmount,
      receiver_id: payee.vpa,
      receiver_name: payee.name,
      receiver_type: payee.receiver_type,
      timestamp: scenario.demoTimestamp || new Date().toISOString(),
      note: payee.defaultNote,
      // The takeover demo intentionally assumes the attacker has the registered
      // phone and correct UPI PIN. Context, not credential failure, stops it.
      device_type: scenario.id === 'demo-overnight'
        ? 'new_device'
        : scenario.takeover
          ? 'ios'
          : payee.presetRisk === 'high'
            ? 'android_emulator'
            : 'ios',
      device_id: scenario.id === 'demo-overnight'
        ? 'DEV_NEW_UNRECOGNIZED_ANDROID'
        : scenario.takeover
          ? 'DEV_APPL_IPHONE_15_PRO_ENCLAVE'
          : payee.presetRisk === 'high'
            ? 'DEV_ROOTED_EMU_X86'
            : 'DEV_APPL_IPHONE_15_PRO_ENCLAVE',
    }));
    setPinError(null);
    setScreen('amount');
  };

  const verifyRecoveryMfa = async () => {
    if (mfaCode !== DEMO_MFA_CODE) {
      setMfaError('MFA verification failed. The UPI PIN cannot be used for account recovery.');
      return;
    }

    setMfaError(null);
    setAccountFrozen(true);
    await blockCurrentReceiver();
    onLogEvent?.('ACCOUNT_RECOVERY_MFA_SUCCESS', {
      transaction_id: transaction.transaction_id,
      receiver_id: transaction.receiver_id,
      recovery_factor: 'DEMO_TRUSTED_DEVICE_MFA',
    });
    setScreen('account_secured');
  };

  const openRecentRecord = (record: PaymentRecord) => {
    setSelectedRecord(record);
    setPin('');
    setPinError(null);
    setScreen('activity_pin');
  };

  const shareReceipt = async (record: PaymentRecord) => {
    try {
      const blob = await buildReceiptBlob(record);
      const file = new File([blob], `BharatPay-${record.upiTransactionId}.png`, {
        type: 'image/png',
      });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (navigator.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await navigator.share({
          title: 'UPI payment receipt',
          text: `Payment processed · UPI transaction ID ${record.upiTransactionId}`,
          files: [file],
        });
        setShareMessage('Receipt shared.');
        return;
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      URL.revokeObjectURL(url);
      setShareMessage('Receipt image saved.');
    } catch (err: unknown) {
      setShareMessage(err instanceof Error ? err.message : 'Unable to share receipt.');
    }
  };

  const paymentActions: Array<{
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    screen: ScreenType;
  }> = [
    { label: 'Scan QR', icon: QrCode, screen: 'qr' },
    { label: 'Contacts', icon: Users, screen: 'contacts' },
    { label: 'Phone No.', icon: Phone, screen: 'phone' },
    { label: 'UPI ID', icon: AtSign, screen: 'upi_id' },
  ];

  const renderPinPad = (
    title: string,
    subtitle: string,
    purpose: 'balance' | 'payment' | 'stepup' | 'activity',
  ) => (
    <div className="flex-1 p-5 flex flex-col">
      <button
        onClick={() => {
          setPin('');
          setPinError(null);
          setScreen(purpose === 'activity' ? 'activity' : purpose === 'balance' ? 'home' : purpose === 'stepup' ? 'risk_interstitial' : 'review');
        }}
        className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      <div className="text-center mt-8">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 border border-zinc-700 flex items-center justify-center mb-4">
          <ShieldCheck className="w-6 h-6 text-rose-400" />
        </div>
        <h3 className="text-lg font-bold text-white">{title}</h3>
        <p className="text-xs text-zinc-500 mt-2">{subtitle}</p>

        <input
          ref={pinInputRef}
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={4}
          value={pin}
          onChange={event => updatePin(event.target.value)}
          aria-label="Enter 4-digit demo UPI PIN"
          placeholder="Enter 4-digit PIN"
          className="mt-6 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-center text-lg font-semibold tracking-[0.45em] text-white outline-none placeholder:text-xs placeholder:tracking-normal placeholder:text-zinc-600 focus:border-rose-500"
        />
        <div className="flex justify-center gap-2 mt-3">
          <span className="text-[9px] text-zinc-600">Enter the PIN, then press Confirm PIN. Typing alone will not submit it.</span>
        </div>

        {pinError && <p className="text-xs text-red-400 mt-4">{pinError}</p>}
      </div>

      <div className="grid grid-cols-3 gap-3 mt-auto">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(number => (
          <button
            key={number}
            onClick={() => addPinDigit(String(number))}
            className="h-14 rounded-2xl border border-zinc-700 bg-zinc-900 text-white text-lg font-semibold hover:border-rose-500 transition"
          >
            {number}
          </button>
        ))}
        <div />
        <button
          onClick={() => addPinDigit('0')}
          className="h-14 rounded-2xl border border-zinc-700 bg-zinc-900 text-white text-lg font-semibold hover:border-rose-500 transition"
        >
          0
        </button>
        <button
          onClick={() => setPin(current => current.slice(0, -1))}
          className="h-14 rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-300 flex items-center justify-center"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => completePinAttempt(pin, purpose)}
        disabled={pin.length !== 4}
        className="w-full mt-4 py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
      >
        Confirm PIN
      </button>
    </div>
  );

  const riskTone =
    assessment?.risk_level === 'HIGH'
      ? 'phone-glow-crimson'
      : assessment?.risk_level === 'MEDIUM'
        ? 'phone-glow-amber'
        : assessment?.risk_level === 'LOW'
          ? 'phone-glow-green'
          : 'phone-glow-default';

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative w-[360px] sm:w-[380px] h-[720px] rounded-[48px] bg-[var(--phone-bg)] border-[6px] overflow-hidden flex flex-col shadow-2xl ${riskTone}`}
      >
        <div className="w-full px-6 pt-3.5 pb-2 flex items-center justify-between text-xs border-b border-zinc-800 bg-[var(--phone-header)]">
          <span className="font-bold text-[13px] text-white">9:41</span>
          <div className="w-24 h-4 rounded-full bg-black flex items-center justify-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
          </div>
          <div className="flex items-center gap-1.5 text-zinc-400">
            <Wifi className="w-3.5 h-3.5" />
            <Battery className="w-4 h-4" />
          </div>
        </div>

        {screen === 'home' && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">BharatPay</p>
                <h2 className="text-lg font-black text-white mt-1">Payments</h2>
              </div>
            </div>

            {accountFrozen && (
              <div className="mt-4 rounded-2xl border border-emerald-800/60 bg-emerald-950/20 p-3">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5" />
                  <div>
                    <p className="text-[10px] font-bold text-emerald-300">Account secured</p>
                    <p className="text-[9px] text-zinc-500 mt-1">
                      UPI payments are frozen for this demo session after independent MFA recovery.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 rounded-3xl border border-zinc-700 bg-zinc-900/80 p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-950 border border-rose-800 flex items-center justify-center">
                  <Landmark className="w-5 h-5 text-rose-300" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">{DEFAULT_ACCOUNT.bankName}</p>
                  <p className="text-[10px] text-zinc-500">{DEFAULT_ACCOUNT.accountMask}</p>
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] text-zinc-500 uppercase">Available balance</p>
                  <p className="text-xl font-black text-white mt-1">
                    {balanceVisible ? `₹${formatAmount(accountBalance)}` : '₹ ••••••'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setBalanceVisible(false);
                    setPin('');
                    setPinError(null);
                    setScreen('balance_pin');
                  }}
                  className="px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-zinc-200 flex items-center gap-1.5"
                >
                  {balanceVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  Check balance
                </button>
              </div>
            </div>

            <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mt-5 mb-3">Pay</p>
            <div className="grid grid-cols-4 gap-2">
              {paymentActions.map(action => (
                <button
                  key={action.label}
                  disabled={accountFrozen}
                  onClick={() => {
                    setPinError(null);
                    setScreen(action.screen);
                  }}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 hover:border-rose-600 transition disabled:opacity-40"
                >
                  <action.icon className="w-5 h-5 text-rose-400" />
                  <span className="text-[9px] text-zinc-300 text-center">{action.label}</span>
                </button>
              ))}
            </div>

            <button
              disabled={accountFrozen}
              onClick={() => {
                setPinError(null);
                setScreen('bank_transfer');
              }}
              className="w-full mt-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 flex items-center justify-between text-left disabled:opacity-40"
            >
              <div className="flex items-center gap-3">
                <Landmark className="w-5 h-5 text-rose-400" />
                <div>
                  <p className="text-xs font-bold text-white">Bank Transfer</p>
                  <p className="text-[10px] text-zinc-500">Account number + IFSC</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-600" />
            </button>

            {(recentPayees.people.length > 0 || recentPayees.businesses.length > 0) && (
              <div className="mt-5 space-y-4">
                {recentPayees.people.length > 0 && (
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-3">Recent people</p>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {recentPayees.people.map(contact => (
                        <button
                          key={contact.vpa}
                          onClick={() => handleContact(contact)}
                          className="w-[58px] flex-shrink-0 text-center"
                        >
                          <div className="w-11 h-11 mx-auto rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-white">
                            {contact.initials}
                          </div>
                          <p className="text-[9px] text-zinc-300 mt-1.5 truncate">{contact.name.split(' ')[0]}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {recentPayees.businesses.length > 0 && (
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-3">Businesses</p>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {recentPayees.businesses.map(contact => (
                        <button
                          key={contact.vpa}
                          onClick={() => handleContact(contact)}
                          className="w-[68px] flex-shrink-0 text-center"
                        >
                          <div className="w-11 h-11 mx-auto rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-white">
                            {contact.initials}
                          </div>
                          <p className="text-[9px] text-zinc-300 mt-1.5 truncate">{contact.name}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between mt-5 mb-3">
              <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">Recent activity</p>
              <button onClick={() => setScreen('activity')} className="text-[10px] text-rose-400">View all</button>
            </div>

            <div className="space-y-2">
              {history.slice(0, 3).map(record => (
                <button
                  key={record.id}
                  onClick={() => openRecentRecord(record)}
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 flex items-center justify-between text-left"
                >
                  <div>
                    <p className="text-xs font-semibold text-white">{record.recipientName}</p>
                    <p className="text-[9px] text-zinc-500 mt-1">{formatTime(record.timestamp)} · {record.status}</p>
                  </div>
                  <p className="text-xs font-bold text-zinc-400">₹ ••••</p>
                </button>
              ))}
            </div>

            {blockedReceivers.length > 0 && (
              <div className="mt-4 rounded-2xl border border-red-900/60 bg-red-950/20 p-3">
                <p className="text-[10px] uppercase tracking-wider text-red-400">Blocked receivers</p>
                {blockedReceivers.slice(0, 2).map(receiver => (
                  <div key={receiver} className="flex items-center justify-between mt-2">
                    <span className="text-[10px] text-zinc-400 truncate mr-2">{receiver}</span>
                    <button onClick={() => unblockReceiver(receiver)} className="text-[10px] text-red-300 underline">Unblock</button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5 mt-5 text-[9px] text-zinc-600">
              <ShieldCheck className="w-3.5 h-3.5" />
              Protected by SentinelAI
            </div>
          </div>
        )}

        {screen === 'balance_pin' && renderPinPad(
          'Enter UPI PIN',
          'Required to view the balance for State Bank of India •••• 4821.',
          'balance',
        )}

        {screen === 'balance' && (
          <div className="flex-1 p-5 flex flex-col">
            <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <WalletCards className="w-10 h-10 text-emerald-400 mb-4" />
              <p className="text-[10px] text-zinc-500 uppercase tracking-wider">Available balance</p>
              <p className="text-3xl font-black text-white mt-2">₹{formatAmount(accountBalance)}</p>
              <p className="text-xs text-zinc-500 mt-2">{DEFAULT_ACCOUNT.bankName} {DEFAULT_ACCOUNT.accountMask}</p>
            </div>
          </div>
        )}

        {screen === 'contacts' && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className="flex items-center gap-3">
              <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h3 className="text-sm font-bold text-white">Pay a contact</h3>
                <p className="text-[10px] text-zinc-500">Choose from your UPI contacts</p>
              </div>
            </div>
            <div className="relative mt-4">
              <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-500" />
              <input
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Search name, phone or UPI ID"
                className="w-full rounded-2xl border border-zinc-700 bg-zinc-900 text-xs text-white pl-9 pr-3 py-3 outline-none focus:border-rose-500"
              />
            </div>
            {!searchQuery.trim() && (
              <div className="mt-5">
                <div className="flex items-center gap-2 mb-3">
                  <PlayCircle className="w-3.5 h-3.5 text-rose-400" />
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">Demo payments</p>
                    <p className="text-[9px] text-zinc-600">Preset amounts are editable before payment</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DEMO_SCENARIOS.map(scenario => {
                    const riskLabel =
                      scenario.accent === 'red'
                        ? 'HIGH'
                        : scenario.accent === 'amber'
                          ? 'MEDIUM'
                          : 'LOW';
                    const riskTone =
                      scenario.accent === 'red'
                        ? 'text-red-300 border-red-900/70'
                        : scenario.accent === 'amber'
                          ? 'text-amber-300 border-amber-900/70'
                          : 'text-emerald-300 border-emerald-900/70';

                    return (
                      <button
                        key={scenario.id}
                        onClick={() => runDemo(scenario)}
                        className={`rounded-2xl border bg-zinc-900/70 p-3 text-left ${riskTone}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="w-8 h-8 rounded-xl bg-zinc-800 flex items-center justify-center text-[10px] font-black text-white">
                            {scenario.payee.initials}
                          </div>
                          <span className="text-[8px] font-bold tracking-wider">{riskLabel}</span>
                        </div>
                        <p className="text-[10px] font-semibold text-white mt-2 truncate">{scenario.title}</p><p className="text-[9px] text-zinc-500 mt-1 leading-relaxed">{scenario.subtitle}</p><p className="text-[9px] text-zinc-400 mt-1 truncate">{scenario.payee.name}</p>
                        <p className="text-sm font-black text-zinc-100 mt-1">
                          ₹{scenario.payee.defaultAmount.toLocaleString('en-IN')}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mt-5 mb-2">All contacts</p>
            <div className="space-y-2">
              {filteredContacts.map(contact => {
                const blocked = blockedReceivers.includes(contact.vpa);
                return (
                  <button
                    key={contact.id}
                    disabled={blocked}
                    onClick={() => handleContact(contact)}
                    className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 flex items-center gap-3 text-left disabled:opacity-50"
                  >
                    <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-white">
                      {contact.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-semibold text-white truncate">{contact.name}</p>
                        {contact.verified && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                      </div>
                      <p className="text-[9px] text-zinc-500 truncate">{contact.vpa}</p>
                    </div>
                    {blocked ? <Ban className="w-4 h-4 text-red-400" /> : <ChevronRight className="w-4 h-4 text-zinc-600" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {screen === 'phone' && (
          <div className="flex-1 p-5">
            <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold text-white mt-6">Pay by mobile number</h3>
            <p className="text-xs text-zinc-500 mt-2">Enter a registered 10-digit mobile number.</p>
            <div className="flex items-center gap-2 mt-6">
              <div className="px-3 py-3 rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-zinc-400">+91</div>
              <input
                value={phoneInput}
                onChange={event => setPhoneInput(event.target.value.replace(/\D/g, '').slice(0, 10))}
                inputMode="numeric"
                placeholder="9876543210"
                className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 text-sm text-white px-3 py-3 outline-none focus:border-rose-500"
              />
            </div>
            {pinError && <p className="text-xs text-red-400 mt-3">{pinError}</p>}
            <button onClick={resolvePhone} className="w-full mt-6 py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold">Continue</button>
          </div>
        )}

        {screen === 'upi_id' && (
          <div className="flex-1 p-5">
            <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold text-white mt-6">Pay by UPI ID</h3>
            <p className="text-xs text-zinc-500 mt-2">Enter the recipient's UPI ID.</p>
            <input
              value={upiInput}
              onChange={event => setUpiInput(event.target.value)}
              placeholder="name@bank"
              className="w-full mt-6 rounded-xl border border-zinc-700 bg-zinc-900 text-sm text-white px-3 py-3 outline-none focus:border-rose-500"
            />
            {pinError && <p className="text-xs text-red-400 mt-3">{pinError}</p>}
            <button onClick={resolveUpi} className="w-full mt-6 py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold">Verify & continue</button>
          </div>
        )}

        {screen === 'bank_transfer' && (
          <div className="flex-1 p-5 overflow-y-auto">
            <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold text-white mt-5">Bank Transfer</h3>
            <p className="text-xs text-zinc-500 mt-1">Prototype beneficiary lookup</p>
            <div className="space-y-3 mt-5">
              <input value={bankAccountNumber} onChange={e => setBankAccountNumber(e.target.value.replace(/\D/g, ''))} placeholder="Account number" className="w-full rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-white px-3 py-3 outline-none focus:border-rose-500" />
              <input value={bankAccountConfirm} onChange={e => setBankAccountConfirm(e.target.value.replace(/\D/g, ''))} placeholder="Re-enter account number" className="w-full rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-white px-3 py-3 outline-none focus:border-rose-500" />
              <input value={bankIfsc} onChange={e => setBankIfsc(e.target.value.toUpperCase())} placeholder="IFSC (e.g. SBIN0001234)" className="w-full rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-white px-3 py-3 outline-none focus:border-rose-500" />
            </div>
            {pinError && <p className="text-xs text-red-400 mt-3">{pinError}</p>}
            <button onClick={resolveBankTransfer} className="w-full mt-5 py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold">Continue</button>
          </div>
        )}

        {screen === 'qr' && (
          <div className="flex-1 p-5 flex flex-col">
            <div className="flex items-center gap-3">
              <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h3 className="text-sm font-bold text-white">Scan UPI QR</h3>
                <p className="text-[10px] text-zinc-500">Camera or gallery</p>
              </div>
            </div>

            <div className="relative mt-5 flex-1 min-h-[300px] rounded-3xl border border-zinc-700 bg-black overflow-hidden flex items-center justify-center">
              {cameraActive ? (
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              ) : (
                <div className="text-center px-8">
                  <QrCode className="w-16 h-16 text-zinc-700 mx-auto" />
                  <p className="text-xs text-zinc-500 mt-3">Camera is off</p>
                </div>
              )}
              <div className="absolute inset-10 border-2 border-rose-500/80 rounded-3xl pointer-events-none" />
            </div>

            <p className="text-[10px] text-zinc-500 text-center mt-3 min-h-[28px]">{qrMessage}</p>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={cameraActive ? stopCamera : startCamera} className="py-3 rounded-2xl border border-zinc-700 bg-zinc-900 text-xs text-white flex items-center justify-center gap-2">
                <Camera className="w-4 h-4" />
                {cameraActive ? 'Stop camera' : 'Open camera'}
              </button>
              <label className="py-3 rounded-2xl border border-zinc-700 bg-zinc-900 text-xs text-white flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                Upload QR
                <input type="file" accept="image/*" className="hidden" onChange={event => handleQrUpload(event.target.files?.[0])} />
              </label>
            </div>
          </div>
        )}

        {screen === 'amount' && selectedContact && (
          <div className="flex-1 p-5 flex flex-col">
            <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="text-center mt-5">
              <div className="w-14 h-14 rounded-full bg-zinc-800 mx-auto flex items-center justify-center text-sm font-black text-white">
                {selectedContact.initials}
              </div>
              <h3 className="text-sm font-bold text-white mt-3">{selectedContact.name}</h3>
              <p className="text-[10px] text-zinc-500 mt-1">{selectedContact.vpa}</p>
              {paymentMethod === 'DEMO' && (
                <p className="text-[9px] text-rose-300 mt-2">Demo amount loaded below. You can edit it.</p>
              )}
            </div>
            <div className="mt-8 text-center">
              <div className="flex items-center justify-center text-white">
                <span className="text-2xl font-bold">₹</span>
                <input
                  autoFocus
                  value={amountInput}
                  onChange={event => setAmountInput(event.target.value.replace(/[^0-9.]/g, ''))}
                  inputMode="decimal"
                  placeholder="0"
                  className="w-44 bg-transparent text-center text-4xl font-black outline-none"
                />
              </div>
              <input
                value={note}
                onChange={event => setNote(event.target.value)}
                placeholder="Add a note (optional)"
                className="w-full mt-5 rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-white px-3 py-3 outline-none focus:border-rose-500"
              />
              {pinError && <p className="text-xs text-red-400 mt-3">{pinError}</p>}
            </div>
            <button onClick={confirmAmount} className="w-full mt-auto py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold">Continue</button>
          </div>
        )}

        {screen === 'review' && (
          <div className="flex-1 p-5 flex flex-col">
            <button onClick={() => setScreen('amount')} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold text-white mt-5">Review payment</h3>
            <div className="mt-5 rounded-3xl border border-zinc-700 bg-zinc-900/70 p-4">
              <p className="text-[10px] text-zinc-500 uppercase">Paying</p>
              <p className="text-sm font-bold text-white mt-1">{transaction.receiver_name || transaction.receiver_id}</p>
              <p className="text-[10px] text-zinc-500 mt-1">{transaction.receiver_id}</p>
              <p className="text-3xl font-black text-white mt-5">₹{formatAmount(transaction.amount)}</p>
              <div className="border-t border-zinc-800 mt-5 pt-4">
                <p className="text-[10px] text-zinc-500">From</p>
                <p className="text-xs text-zinc-300 mt-1">{DEFAULT_ACCOUNT.bankName} {DEFAULT_ACCOUNT.accountMask}</p>
                {transaction.note && (
                  <>
                    <p className="text-[10px] text-zinc-500 mt-4">Note</p>
                    <p className="text-xs text-zinc-300 mt-1">{transaction.note}</p>
                  </>
                )}
              </div>
            </div>
            <button
              onClick={() => {
                setPin('');
                setPinError(null);
                onExecuteTransaction({
                  ...transaction,
                  timestamp: takeoverDemo ? transaction.timestamp : new Date().toISOString(),
                });
              }}
              className="w-full mt-auto py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold"
            >
              Check risk & continue
            </button>
          </div>
        )}

        {screen === 'payment_pin' && renderPinPad(
          'Enter UPI PIN',
          `Authorize ₹${formatAmount(transaction.amount)} to ${transaction.receiver_name || transaction.receiver_id}.`,
          'payment',
        )}

        {screen === 'pipeline' && (
          <div className="flex-1 p-5 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-9 h-9 text-rose-400 animate-spin" />
            <h3 className="text-base font-bold text-white mt-5">Assessing transaction risk</h3>
            <p className="text-xs text-zinc-500 mt-2">
              SentinelAI evaluates the recipient, amount, timing and behavioural signals first. No payment is processed until you manually enter the demo PIN 4092.
            </p>
            <div className="mt-6 w-full max-w-[250px] space-y-2">
              {['Transaction context', 'Risk signals', 'Risk decision'].map((label, index) => (
                <div key={label} className="flex items-center gap-2 text-[10px]">
                  <span className={`w-2 h-2 rounded-full ${pipelineStep > index ? 'bg-emerald-400' : 'bg-zinc-700'}`} />
                  <span className="text-zinc-500">{label}</span>
                </div>
              ))}
            </div>
            {evaluationError && <p className="text-[9px] text-amber-400 mt-5">Backend unavailable; clearly labelled local demo scoring is being used.</p>}
          </div>
        )}

        {screen === 'takeover_block' && assessment && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-red-950 border border-red-800 flex items-center justify-center">
              <Ban className="w-7 h-7 text-red-400" />
            </div>

            <p className="text-[9px] uppercase tracking-[0.2em] text-red-400 mt-5">Account takeover protection</p>
            <h3 className="text-xl font-black text-white mt-2">Payment blocked for your protection</h3>

            <div className="mt-4 rounded-2xl border border-red-900 bg-red-950/20 p-4">
              <p className="text-3xl font-black text-white">₹{formatAmount(transaction.amount)}</p>
              <p className="text-sm font-bold text-zinc-200 mt-2">{transaction.receiver_name || transaction.receiver_id}</p>
              <p className="text-[10px] text-zinc-500 mt-1">{transaction.receiver_id}</p>
            </div>

            <div className="mt-4 rounded-xl border border-red-900/70 bg-red-950/30 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-red-300">Outgoing debit attempt · 3:08 AM</p>
              <p className="text-[10px] text-zinc-300 mt-1 leading-relaxed">An unauthorized transfer was initiated from the customer's account while they were likely unavailable to respond. The beneficiary shown above is where the attacker attempted to send the funds.</p>
            </div>
            <p className="text-xs text-zinc-400 mt-4 leading-relaxed">
              This payment strongly differs from your normal account activity.
            </p>

            <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-500 mt-5 mb-2">Detected</p>
            <div className="space-y-2">
              {[
                'Unusual payment time (3:08 AM)',
                'Unusually large amount',
                'New recipient',
                'Abnormal account behaviour',
              ].map(item => (
                <div key={item} className="flex items-start gap-2 text-[11px] text-zinc-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <p className="text-[10px] font-bold text-white">Why the correct PIN did not authorize it</p>
              <p className="text-[9px] text-zinc-500 mt-1 leading-relaxed">
                SentinelAI treats valid credentials as insufficient when transaction context matches an account-takeover pattern. This hard block cannot be overridden with the same UPI PIN.
              </p>
            </div>

            <p className="text-xs text-zinc-400 mt-4">We temporarily stopped this payment.</p>

            {reportMessage && (
              <p className={`text-[10px] mt-3 ${reportState === 'error' ? 'text-red-400' : 'text-zinc-400'}`}>
                {reportMessage}
              </p>
            )}

            <div className="space-y-2 mt-6">
              <button
                onClick={() => {
                  setMfaCode('');
                  setMfaError(null);
                  setScreen('account_recovery');
                }}
                className="w-full py-3 rounded-2xl bg-white text-black text-xs font-bold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                Secure my account
              </button>
              <button
                onClick={() => submitHighRiskReport('Account takeover suspected')}
                disabled={reportState === 'loading'}
                className="w-full py-3 rounded-2xl border border-red-800 text-red-300 text-xs font-bold flex items-center justify-center gap-2"
              >
                {reportState === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}
                Report activity
              </button>
            </div>
          </div>
        )}

        {screen === 'account_recovery' && (
          <div className="flex-1 p-5 flex flex-col">
            <button
              onClick={() => setScreen('takeover_block')}
              className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="text-center mt-7">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-950 border border-emerald-800 flex items-center justify-center">
                <ShieldCheck className="w-7 h-7 text-emerald-400" />
              </div>
              <h3 className="text-lg font-black text-white mt-4">Independent MFA required</h3>
              <p className="text-xs text-zinc-500 mt-2 leading-relaxed">
                Your UPI PIN may be compromised, so it cannot be used to recover the account.
              </p>
            </div>

            <div className="mt-5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
              <p className="text-[10px] font-bold text-zinc-200">Trusted-device recovery</p>
              <p className="text-[9px] text-zinc-500 mt-1 leading-relaxed">
                Prototype simulation. A production integration would use a bank-controlled passkey, trusted-device approval, or equivalent independent factor.
              </p>
              <div className="mt-3 rounded-xl border border-amber-800/50 bg-amber-950/20 p-2.5">
                <p className="text-[9px] text-amber-300">Demo MFA code: <span className="font-mono font-bold">731904</span></p>
              </div>
            </div>

            <input
              autoFocus
              value={mfaCode}
              onChange={event => {
                setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                setMfaError(null);
              }}
              onKeyDown={event => {
                if (event.key === 'Enter' && mfaCode.length === 6) {
                  void verifyRecoveryMfa();
                }
              }}
              inputMode="numeric"
              type="password"
              maxLength={6}
              placeholder="Enter 6-digit MFA code"
              className="w-full mt-5 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-center text-lg tracking-[0.35em] text-white outline-none focus:border-emerald-600"
            />

            {mfaError && <p className="text-[10px] text-red-400 text-center mt-3">{mfaError}</p>}

            <button
              disabled={mfaCode.length !== 6}
              onClick={() => void verifyRecoveryMfa()}
              className="w-full mt-auto py-3 rounded-2xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40"
            >
              Verify & secure account
            </button>
          </div>
        )}

        {screen === 'account_secured' && (
          <div className="flex-1 p-5 flex flex-col">
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-950 border border-emerald-800 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-xl font-black text-white mt-4">Account secured</h3>
              <p className="text-xs text-zinc-400 mt-2 max-w-[280px]">
                Independent MFA succeeded. The suspicious payment remains blocked.
              </p>

              <div className="w-full mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-left space-y-3">
                {[
                  'Suspicious receiver blocked',
                  'UPI payments frozen for this demo session',
                  'Account recovery event added to the audit trail',
                  'Production flow would revoke active sessions and require bank-side credential reset',
                ].map(item => (
                  <div key={item} className="flex items-start gap-2 text-[10px] text-zinc-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 flex-shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={goHome}
              className="w-full py-3 rounded-2xl bg-white text-black text-xs font-bold"
            >
              Return home
            </button>
          </div>
        )}

        {screen === 'risk_interstitial' && assessment && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
              assessment.risk_level === 'HIGH' ? 'bg-red-950 text-red-400' : 'bg-amber-950 text-amber-400'
            }`}>
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-lg font-black text-white mt-4">
              {assessment.risk_level === 'HIGH' ? 'This payment appears high risk' : 'Payment needs verification'}
            </h3>
            <p className="text-xs text-zinc-400 mt-2">
              {assessment.risk_level === 'HIGH'
                ? 'SentinelAI recommends stopping this payment before it is processed.'
                : 'We noticed activity that differs from your usual payment pattern.'}
            </p>

            <div className={`mt-4 rounded-2xl border p-4 ${
              assessment.risk_level === 'HIGH'
                ? 'border-red-900 bg-red-950/20'
                : 'border-amber-900 bg-amber-950/20'
            }`}>
              <p className="text-2xl font-black text-white">₹{formatAmount(transaction.amount)}</p>
              <p className="text-xs text-zinc-300 mt-1">{transaction.receiver_name || transaction.receiver_id}</p>
              <p className="text-[10px] text-zinc-500">{transaction.receiver_id}</p>
            </div>

            <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">Exploratory risk explanation</p>
              <p className="text-[10px] leading-relaxed text-zinc-400 mt-2">{assessment.explanation}</p>
            </div>
            <div className="mt-4 space-y-2">
              {assessment.reason_codes.map(code => (
                <div key={code} className="flex items-start gap-2 text-[10px] text-zinc-400">
                  <span className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${assessment.risk_level === 'HIGH' ? 'bg-red-400' : 'bg-amber-400'}`} />
                  <span>{consumerReason(code)}</span>
                </div>
              ))}
            </div>

            {assessment.risk_level === 'HIGH' && (
              <div className="mt-5 space-y-2">
                <select
                  value={reportReason}
                  onChange={event => setReportReason(event.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-900 text-xs text-zinc-300 px-3 py-2.5"
                >
                  <option>Suspected scam</option>
                  <option>Impersonation</option>
                  <option>Fraudulent payment request</option>
                  <option>Other</option>
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => submitHighRiskReport()}
                    disabled={reportState === 'loading'}
                    className="py-2.5 rounded-xl border border-red-800 bg-red-950/20 text-[10px] font-bold text-red-300 flex items-center justify-center gap-1.5"
                  >
                    {reportState === 'loading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                    Report receiver
                  </button>
                  <button
                    onClick={blockCurrentReceiver}
                    className="py-2.5 rounded-xl border border-red-800 bg-red-950/20 text-[10px] font-bold text-red-300 flex items-center justify-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Block receiver
                  </button>
                </div>

                {reportMessage && (
                  <p className={`text-[10px] ${reportState === 'error' ? 'text-red-400' : 'text-zinc-400'}`}>{reportMessage}</p>
                )}

                <p className="mt-3 rounded-xl border border-red-900/70 bg-red-950/30 p-3 text-[10px] leading-relaxed text-red-200">
                  This transaction is blocked by SentinelAI policy. Re-entering the UPI PIN cannot override a high-risk decision.
                </p>
              </div>
            )}

            <div className="space-y-2 mt-6">
              {assessment.risk_level === 'HIGH' ? (
                <div className="rounded-xl border border-red-900 bg-red-950/30 p-3 text-center text-xs font-bold text-red-200">
                  Payment blocked · No override available
                </div>
              ) : (
                <button
                  onClick={() => {
                    pinAuthorizedTransactionRef.current = null;
                    setPin('');
                    setPinError(null);
                    setScreen('stepup_pin');
                  }}
                  className="w-full py-3 rounded-2xl border border-amber-700 text-amber-300 text-xs font-bold"
                >
                  Verify and continue
                </button>
              )}
              <button onClick={cancelRiskPayment} className="w-full py-3 rounded-2xl bg-white text-black text-xs font-bold">Return to payments</button>
            </div>
          </div>
        )}

        {screen === 'payment_cancelled' && (
          <div className="flex-1 p-5 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-full bg-red-950 border border-red-800 flex items-center justify-center">
              <Ban className="w-8 h-8 text-red-400" />
            </div>
            <p className="text-[9px] uppercase tracking-[0.2em] text-red-400 mt-5">Verification failed</p>
            <h3 className="text-xl font-black text-white mt-2">Payment cancelled</h3>
            <p className="text-3xl font-black text-white mt-5">₹{formatAmount(transaction.amount)}</p>
            <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
              The PIN entered did not match the demo UPI PIN. SentinelAI cancelled the payment and no funds were deducted.
            </p>
            <div className="w-full mt-5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-left">
              <p className="text-[10px] font-bold text-zinc-200">What happened?</p>
              <p className="text-[10px] text-zinc-500 mt-1">Use the demo PIN 4092 to authorize each payment. Medium-risk payments ask you to enter the same PIN again for step-up verification. A mismatch cancels the payment, and the simulated balance remains unchanged.</p>
            </div>
            <button
              onClick={() => {
                setPinError(null);
                setLastReceipt(null);
                setScreen('home');
              }}
              className="w-full mt-auto py-3 rounded-2xl bg-white text-black text-xs font-bold"
            >
              Return to payments
            </button>
          </div>
        )}

        {screen === 'stepup_pin' && renderPinPad(
          'Verify UPI PIN again',
          assessment?.risk_level === 'HIGH'
            ? 'Required because you chose to continue a payment SentinelAI recommends stopping.'
            : 'Required before this unusual payment can continue.',
          'stepup',
        )}

        {screen === 'overnight_alert' && lastReceipt && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-red-950 border border-red-800 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7 text-red-400" />
            </div>
            <p className="text-[9px] uppercase tracking-[0.2em] text-red-400 mt-5">Overnight account activity alert</p>
            <h3 className="text-xl font-black text-white mt-2">Unrecognized debit detected</h3>
            <div className="mt-4 rounded-2xl border border-red-900 bg-red-950/20 p-4">
              <p className="text-3xl font-black text-white">₹{formatAmount(lastReceipt.amount)}</p>
              <p className="text-sm font-bold text-zinc-200 mt-2">{lastReceipt.recipientName}</p>
              <p className="text-[10px] text-zinc-500 mt-1">{lastReceipt.recipientId}</p>
              <p className="text-[10px] text-red-300 mt-3">Debit timestamp · {formatTime(lastReceipt.timestamp)}</p>
            </div>
            <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">Why SentinelAI raised this alert</p>
              <div className="mt-3 space-y-2">
                {[
                  'The debit occurred at 3:08 AM, outside the usual activity window.',
                  'The beneficiary has no established transaction history.',
                  'The device context is unfamiliar.',
                  'The amount is materially above the usual transaction range.',
                ].map(reason => <p key={reason} className="flex gap-2 text-[10px] leading-relaxed text-zinc-400"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-red-300"/>{reason}</p>)}
              </div>
              <p className="mt-3 text-[10px] text-zinc-500">Illustrative risk score: 92.4/100. This scenario simulates an alert after an external debit appears in account activity. It is not a live bank notification.</p>
            </div>
            <div className="mt-4 rounded-xl border border-amber-900/70 bg-amber-950/20 p-3">
              <p className="text-[10px] font-bold text-amber-300">Important distinction</p>
              <p className="text-[10px] leading-relaxed text-zinc-300 mt-1">This debit is shown as already posted before the alert reached the monitoring layer. SentinelAI can flag it and guide the customer to contact their bank, but this simulation cannot reverse funds or freeze a real account.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-5">
              <button onClick={() => setScreen('activity')} className="py-3 rounded-xl border border-zinc-700 text-xs font-bold text-zinc-200">View activity</button>
              <button onClick={goHome} className="py-3 rounded-xl bg-rose-600 text-xs font-bold text-white">Return to payments</button>
            </div>
          </div>
        )}

        {screen === 'result' && lastReceipt && (
          <div className="flex-1 p-5 flex flex-col overflow-y-auto">
            <div className="flex-1 flex flex-col items-center text-center pt-8">
              <div className="w-16 h-16 rounded-full bg-emerald-950 border border-emerald-800 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-xl font-black text-white mt-4">Payment processed</h3>
              <p className="text-3xl font-black text-white mt-5">₹{formatAmount(lastReceipt.amount)}</p>
              <p className="text-sm font-semibold text-zinc-300 mt-2">{lastReceipt.recipientName}</p>
              <p className="text-[10px] text-zinc-500 mt-1">{lastReceipt.recipientId}</p>

              <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 mt-6 text-left space-y-3">
                <div>
                  <p className="text-[9px] text-zinc-500">UPI transaction ID</p>
                  <p className="text-[11px] font-mono text-zinc-200 mt-0.5">{lastReceipt.upiTransactionId}</p>
                </div>
                <div>
                  <p className="text-[9px] text-zinc-500">Reference number</p>
                  <p className="text-[11px] font-mono text-zinc-200 mt-0.5">{lastReceipt.referenceNumber}</p>
                </div>
                <div>
                  <p className="text-[9px] text-zinc-500">Date & time</p>
                  <p className="text-[11px] text-zinc-200 mt-0.5">{formatTime(lastReceipt.timestamp)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-zinc-500">Paid from</p>
                  <p className="text-[11px] text-zinc-200 mt-0.5">{lastReceipt.bankName} {lastReceipt.accountMask}</p>
                </div>
              </div>
            </div>

            {shareMessage && <p className="text-[10px] text-zinc-500 text-center mt-3">{shareMessage}</p>}
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button onClick={() => shareReceipt(lastReceipt)} className="py-3 rounded-2xl border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5">
                <Share2 className="w-4 h-4" />
                Share receipt
              </button>
              <button
                onClick={() => {
                  onReset();
                  setLastReceipt(null);
                  goHome();
                }}
                className="py-3 rounded-2xl bg-rose-600 text-xs font-bold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {screen === 'activity' && (
          <div className="flex-1 p-5 overflow-y-auto">
            <div className="flex items-center gap-3">
              <button onClick={goHome} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h3 className="text-sm font-bold text-white">Recent activity</h3>
                <p className="text-[10px] text-zinc-500">Amounts are protected by UPI PIN</p>
              </div>
            </div>
            <div className="space-y-2 mt-5">
              {history.map(record => (
                <button key={record.id} onClick={() => openRecentRecord(record)} className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 flex items-center justify-between text-left">
                  <div>
                    <p className="text-xs font-semibold text-white">{record.recipientName}</p>
                    <p className="text-[9px] text-zinc-500 mt-1">{formatTime(record.timestamp)} · {record.status}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-zinc-400">₹ ••••</p>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 ml-auto mt-1" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {screen === 'activity_pin' && renderPinPad(
          'Enter UPI PIN',
          'Transaction amounts and payment references are protected.',
          'activity',
        )}

        {screen === 'activity_detail' && selectedRecord && (
          <div className="flex-1 p-5 overflow-y-auto">
            <button onClick={() => setScreen('activity')} className="w-9 h-9 rounded-xl border border-zinc-700 flex items-center justify-center text-zinc-300">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="text-center mt-5">
              <ReceiptText className="w-9 h-9 text-emerald-400 mx-auto" />
              <p className="text-2xl font-black text-white mt-3">₹{formatAmount(selectedRecord.amount)}</p>
              <p className="text-sm font-semibold text-zinc-300 mt-2">{selectedRecord.recipientName}</p>
              <p className="text-[10px] text-zinc-500">{selectedRecord.recipientId}</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 mt-5 space-y-3">
              <div><p className="text-[9px] text-zinc-500">Status</p><p className="text-xs text-zinc-200">{selectedRecord.status}</p></div>
              <div><p className="text-[9px] text-zinc-500">UPI transaction ID</p><p className="text-xs font-mono text-zinc-200">{selectedRecord.upiTransactionId}</p></div>
              <div><p className="text-[9px] text-zinc-500">Reference number</p><p className="text-xs font-mono text-zinc-200">{selectedRecord.referenceNumber}</p></div>
              <div><p className="text-[9px] text-zinc-500">Date & time</p><p className="text-xs text-zinc-200">{formatTime(selectedRecord.timestamp)}</p></div>
              <div><p className="text-[9px] text-zinc-500">Paid from</p><p className="text-xs text-zinc-200">{selectedRecord.bankName} {selectedRecord.accountMask}</p></div>
              {selectedRecord.note && <div><p className="text-[9px] text-zinc-500">Note</p><p className="text-xs text-zinc-200">{selectedRecord.note}</p></div>}
            </div>
            <button onClick={() => shareReceipt(selectedRecord)} className="w-full mt-4 py-3 rounded-2xl border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5">
              <Share2 className="w-4 h-4" />
              Share receipt
            </button>
          </div>
        )}

      </div>

      <button
        onClick={() => {
          onReset();
          setLastReceipt(null);
          setSelectedContact(null);
          setAmountInput('');
          setNote('');
          setReportState('idle');
          setReportMessage('');
          setAccountBalance(DEFAULT_ACCOUNT.balance);
          localStorage.setItem(BALANCE_STORAGE_KEY, String(DEFAULT_ACCOUNT.balance));
          window.dispatchEvent(new Event('sentinel-balance-updated'));
          persistHistory(INITIAL_RECENT_ACTIVITY);
          setAccountFrozen(false);
          setTakeoverDemo(false);
          setMfaCode('');
          setMfaError(null);
          goHome();
        }}
        className="mt-4 text-[10px] text-zinc-500 hover:text-zinc-300 flex items-center gap-1.5"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        Reset simulator
      </button>
    </div>
  );
};
