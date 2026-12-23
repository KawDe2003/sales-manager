import React, { useState, useEffect, useContext, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Dumbbell, Users, UserCheck, RefreshCw, Send, CheckCircle2,
  AlertCircle, DollarSign, Building2, Cloud, FileDown, Settings2, X, Search, Trash2
} from 'lucide-react';
import { StoreContext, getNextSequentialInvoiceNumber } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import DatePicker from '../components/DatePicker';

const RATE_STORAGE_KEY = 'gym_billing_rate_per_user';
const GYM_RATES_STORAGE_KEY = 'gym_billing_gym_rates';
const CYCLE_STORAGE_KEY = 'gym_billing_cycles';
const PHONE_STORAGE_KEY = 'gym_billing_phones';
const NAME_STORAGE_KEY = 'gym_billing_names';
const ADDRESS_STORAGE_KEY = 'gym_billing_addresses';
const PAYMENT_STATUS_KEY = 'gym_billing_payment_status';
const SMS_TEMPLATE_KEY = 'gym_billing_sms_template';
const AUTO_SCHEDULE_KEY = 'gym_billing_auto_schedule';
const INITIATE_DATES_KEY = 'gym_billing_initiate_dates';
const SEND_TIMES_KEY = 'gym_billing_send_times';
const SMS_ENABLED_KEY = 'gym_billing_sms_enabled';
const CUSTOM_SMS_KEY = 'gym_billing_custom_sms';
const INVOICE_HISTORY_KEY = 'gym_billing_invoice_history';
const SMS_HISTORY_KEY = 'gym_billing_sms_history';
const DEFAULT_SMS_TEMPLATE =
  'Dear {gymName}, your {cycle} Gym System bill is LKR {amount} ({members} active members + {trainers} active trainers = {users} active users). View & pay: {link}';

function formatPhoneForSms(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('94') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '94' + digits.slice(1);
  if (digits.length === 9) return '94' + digits;
  return digits;
}

export default function GymBilling() {
  const navigate = useNavigate();
  const { showToast, showNotification, smsConfig, sendDirectSMS, addInvoice, invoices = [] } = useContext(StoreContext);
  const { session } = useAuth();

  const [gyms, setGyms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ratePerUser, setRatePerUser] = useState(() => {
    const saved = localStorage.getItem(RATE_STORAGE_KEY);
    return saved !== null ? Number(saved) : 100;
  });
  const [globalCycle, setGlobalCycle] = useState('annual');
  const [gymCycles, setGymCycles] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CYCLE_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [gymRates, setGymRates] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(GYM_RATES_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [customPhones, setCustomPhones] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PHONE_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [customNames, setCustomNames] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(NAME_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [customAddresses, setCustomAddresses] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(ADDRESS_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [sendingId, setSendingId] = useState(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [sentStatus, setSentStatus] = useState({});
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedGym, setSelectedGym] = useState(null);
  const [isEditingModal, setIsEditingModal] = useState(false);
  const [savedGyms, setSavedGyms] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gym_billing_saved_flags') || '{}');
    } catch {
      return {};
    }
  });
  const [exportingAudit, setExportingAudit] = useState(false);
  const [paymentStatuses, setPaymentStatuses] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PAYMENT_STATUS_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [smsTemplate, setSmsTemplate] = useState(() => {
    return localStorage.getItem(SMS_TEMPLATE_KEY) || DEFAULT_SMS_TEMPLATE;
  });
  const [autoSchedule, setAutoSchedule] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(AUTO_SCHEDULE_KEY) || '{"enabled":true,"day":1,"time":"08:30","startDate":""}');
    } catch {
      return { enabled: true, day: 1, time: '08:30', startDate: '' };
    }
  });
  const [initiateDates, setInitiateDates] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(INITIATE_DATES_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [sendTimes, setSendTimes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SEND_TIMES_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [smsEnabledMap, setSmsEnabledMap] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SMS_ENABLED_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [customSmsMap, setCustomSmsMap] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CUSTOM_SMS_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [invoiceHistory, setInvoiceHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(INVOICE_HISTORY_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [smsHistory, setSmsHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SMS_HISTORY_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [invoiceGym, setInvoiceGym] = useState(null);
  const [invoiceMode, setInvoiceMode] = useState('monthly');
  const [invoiceStart, setInvoiceStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [invoiceEnd, setInvoiceEnd] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });

  const fetchGyms = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/gym-stats');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to fetch Railway gym stats');
      }
      setGyms(data.gyms || []);
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load gym data');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchGyms(false);
    const syncTimer = setInterval(() => fetchGyms(true), 600000);
    return () => clearInterval(syncTimer);
  }, []);

  // Automatic SMS scheduler: checks every 30s if any gym's Initiate Date + Send Time has been reached
  useEffect(() => {
    if (!gyms.length) return;

    const checkAndSend = async () => {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      let sentLog = {};
      try {
        sentLog = JSON.parse(localStorage.getItem('gym_billing_auto_sent_log') || '{}');
      } catch {}

      for (const gym of gyms) {
        const initDate = initiateDates[gym.gymId];
        if (!initDate || initDate !== today) continue;
        if (!isSmsEnabled(gym.gymId) || (gym.activeUsers || 0) <= 0) continue;

        const targetTime = sendTimes[gym.gymId] || autoSchedule.time || '08:30';
        const logKey = `${gym.gymId}_${today}_${targetTime}`;
        if (sentLog[logKey]) continue;

        if (nowHHMM >= targetTime) {
          sentLog[logKey] = true;
          localStorage.setItem('gym_billing_auto_sent_log', JSON.stringify(sentLog));
          await handleSendSms(gym);
        }
      }
    };

    checkAndSend();
    const timer = setInterval(checkAndSend, 5000);
    return () => clearInterval(timer);
  }, [gyms, autoSchedule, initiateDates, sendTimes, smsEnabledMap]);

  const handleRateChange = (val) => {
    const num = Math.max(0, Number(val) || 0);
    setRatePerUser(num);
    localStorage.setItem(RATE_STORAGE_KEY, String(num));
  };

  const handleCycleChange = (gymId, cycle) => {
    const next = { ...gymCycles, [gymId]: cycle };
    setGymCycles(next);
    localStorage.setItem(CYCLE_STORAGE_KEY, JSON.stringify(next));
  };

  const handleGymRateChange = (gymId, val) => {
    const num = Math.max(0, Number(val) || 0);
    const next = { ...gymRates, [gymId]: num };
    setGymRates(next);
    localStorage.setItem(GYM_RATES_STORAGE_KEY, JSON.stringify(next));
  };

  const handlePhoneChange = (gymId, phone) => {
    const next = { ...customPhones, [gymId]: phone };
    setCustomPhones(next);
    localStorage.setItem(PHONE_STORAGE_KEY, JSON.stringify(next));
  };

  const handleNameChange = (gymId, name) => {
    const next = { ...customNames, [gymId]: name };
    setCustomNames(next);
    localStorage.setItem(NAME_STORAGE_KEY, JSON.stringify(next));
  };

  const handleAddressChange = (gymId, address) => {
    const next = { ...customAddresses, [gymId]: address };
    setCustomAddresses(next);
    localStorage.setItem(ADDRESS_STORAGE_KEY, JSON.stringify(next));
  };

  const handlePaymentStatusChange = (gymId, status) => {
    const next = { ...paymentStatuses, [gymId]: status };
    setPaymentStatuses(next);
    localStorage.setItem(PAYMENT_STATUS_KEY, JSON.stringify(next));
  };

  const handleSmsTemplateChange = (tpl) => {
    setSmsTemplate(tpl);
    localStorage.setItem(SMS_TEMPLATE_KEY, tpl);
  };

  const handleAutoScheduleChange = (patch) => {
    const next = { ...autoSchedule, ...patch };
    setAutoSchedule(next);
    localStorage.setItem(AUTO_SCHEDULE_KEY, JSON.stringify(next));
  };

  const handleInitiateDateChange = (gymId, date) => {
    const next = { ...initiateDates, [gymId]: date };
    setInitiateDates(next);
    localStorage.setItem(INITIATE_DATES_KEY, JSON.stringify(next));
  };

  const handleSendTimeChange = (gymId, time) => {
    const next = { ...sendTimes, [gymId]: time };
    setSendTimes(next);
    localStorage.setItem(SEND_TIMES_KEY, JSON.stringify(next));
  };

  const isSmsEnabled = (gymId) => smsEnabledMap[gymId] !== false;
  const handleSmsEnabledChange = (gymId, enabled) => {
    const next = { ...smsEnabledMap, [gymId]: enabled };
    setSmsEnabledMap(next);
    localStorage.setItem(SMS_ENABLED_KEY, JSON.stringify(next));
  };

  const handleCustomSmsChange = (gymId, text) => {
    const next = { ...customSmsMap, [gymId]: text };
    setCustomSmsMap(next);
    localStorage.setItem(CUSTOM_SMS_KEY, JSON.stringify(next));
  };

  const getNextGymInvoiceNumber = () => {
    const current = Number(localStorage.getItem('gym_billing_inv_seq') || 0) + 1;
    localStorage.setItem('gym_billing_inv_seq', String(current));
    return `INV-GYM-${String(current).padStart(3, '0')}`;
  };

  const recordGymInvoice = (gym, invNo, cycleLabel, monthsCount, amount) => {
    const entry = {
      id: `${invNo}_${Date.now()}`,
      invNo,
      gymId: gym.gymId,
      gymName: getName(gym),
      address: getAddress(gym) || 'N/A',
      phone: getPhone(gym) || '',
      activeMembers: gym.activeMembers || 0,
      activeTrainers: gym.activeTrainers || 0,
      activeUsers: gym.activeUsers || 0,
      rate: getRate(gym.gymId),
      months: monthsCount,
      cycleLabel,
      amount,
      createdAt: new Date().toISOString(),
      status: 'Pending',
      transferred: false,
    };
    setInvoiceHistory((prev) => {
      if (prev.some((item) => item.invNo === invNo)) return prev;
      const next = [entry, ...prev];
      localStorage.setItem(INVOICE_HISTORY_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleApproveAndTransfer = (entry) => {
    if (entry.transferred) return;
    const seq = getNextSequentialInvoiceNumber(invoices, smsConfig);
    const salesInvNo = typeof seq === 'string' ? seq : seq?.formattedNumber || 'INV-2002';
    if (typeof addInvoice === 'function') {
      addInvoice({
        invoiceNumber: salesInvNo,
        customerName: entry.gymName,
        customerPhone: entry.phone,
        customerAddress: entry.address,
        date: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        status: 'Unpaid',
        items: [
          {
            name: `Gym System (${entry.cycleLabel}) — ${entry.activeMembers} Members + ${entry.activeTrainers} Trainers`,
            quantity: entry.activeUsers,
            price: entry.rate * entry.months,
            total: entry.amount,
          },
        ],
        subtotal: entry.amount,
        total: entry.amount,
        notes: `Transferred from Gym System Billing (Ref: ${entry.invNo}, Gym ID: #${entry.gymId})`,
      });
    }
    setInvoiceHistory((prev) => {
      const next = prev.map((item) =>
        item.id === entry.id ? { ...item, status: 'Approved', transferred: true, salesInvNo } : item
      );
      localStorage.setItem(INVOICE_HISTORY_KEY, JSON.stringify(next));
      return next;
    });
    (showNotification || showToast)?.(`Approved & transferred as ${salesInvNo} to Sales Manager Invoices`, 'success');
  };

  const getPaymentStatus = (gymId) => paymentStatuses[gymId] || 'unpaid';

  const getNextBillingDate = (startDateStr, cycle) => {
    if (!startDateStr) return '';
    const d = new Date(startDateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return '';
    if (cycle === 'annual') d.setFullYear(d.getFullYear() + 1);
    else if (cycle === 'biannual') d.setMonth(d.getMonth() + 6);
    else d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  };

  const getCycle = (gymId) => gymCycles[gymId] || globalCycle;
  const getRate = (gymId) => (gymRates[gymId] !== undefined ? Number(gymRates[gymId]) : ratePerUser);
  const getPhone = (gym) => customPhones[gym.gymId] || '';
  const getName = (gym) =>
    customNames[gym.gymId] !== undefined ? customNames[gym.gymId] : gym.name || '';
  const getAddress = (gym) =>
    customAddresses[gym.gymId] !== undefined ? customAddresses[gym.gymId] : gym.address || '';

  const calculateBill = (activeUsers, cycle, rate = ratePerUser) => {
    const base = activeUsers * rate;
    if (cycle === 'annual') return base * 12;
    if (cycle === 'biannual') return base * 6;
    return base;
  };

  const handleDownloadGymPdf = (gym) => {
    const cycle = getCycle(gym.gymId);
    const rate = getRate(gym.gymId);
    const cycleLabel = cycle === 'annual' ? 'Annual' : cycle === 'biannual' ? 'Bi-Annual' : 'Monthly';
    const monthsCount = cycle === 'annual' ? 12 : cycle === 'biannual' ? 6 : 1;
    const monthlySubtotal = (gym.activeUsers || 0) * rate;
    const totalBill = monthlySubtotal * monthsCount;
    const terminalCount = Array.isArray(gym.terminals) && gym.terminals.length > 0 ? gym.terminals.length : 1;
    const gymName = getName(gym);
    const gymAddress = getAddress(gym);
    const doc = new jsPDF();

    doc.setFontSize(16);
    doc.text(`${gymName} — ${cycleLabel} Billing Statement`, 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Gym ID: #${gym.gymId} | Address: ${gymAddress || 'N/A'} | Active Members: ${gym.activeMembers} | Active Trainers: ${gym.activeTrainers}`,
      14,
      26
    );
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 32);

    autoTable(doc, {
      startY: 38,
      head: [['#', 'DESCRIPTION', 'ACTIVE COUNT', 'MONTHLY RATE', 'MONTHS', 'TOTAL (LKR)']],
      body: [
        [
          '1',
          'Active Gym Members (Non-Expired)',
          String(gym.activeMembers),
          `Rs. ${rate.toLocaleString()}`,
          String(monthsCount),
          `Rs. ${(gym.activeMembers * rate * monthsCount).toLocaleString()}`,
        ],
        [
          '2',
          'Active Gym Trainers (Non-Pending)',
          String(gym.activeTrainers),
          `Rs. ${rate.toLocaleString()}`,
          String(monthsCount),
          `Rs. ${(gym.activeTrainers * rate * monthsCount).toLocaleString()}`,
        ],
      ],
      foot: [[
        '',
        `${cycleLabel.toUpperCase()} TOTAL (${monthsCount} ${monthsCount === 1 ? 'Month' : 'Months'})`,
        `${gym.activeUsers} Users`,
        `Rs. ${rate.toLocaleString()}`,
        `${terminalCount}/${terminalCount} Terminals`,
        `Rs. ${totalBill.toLocaleString()}`,
      ]],
      headStyles: { fillColor: [30, 35, 48], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8.5 },
      footStyles: { fillColor: [245, 247, 250], textColor: [30, 35, 48], fontStyle: 'bold', fontSize: 9 },
      columnStyles: {
        2: { textColor: [37, 99, 235], fontStyle: 'bold' },
        5: { fontStyle: 'bold', halign: 'right' },
      },
    });

    doc.save(`${gym.subdomain || gym.name}_${cycleLabel}_Statement.pdf`);
  };

  const handleExportInvoicePdf = () => {
    if (!invoiceGym) return;
    const rate = getRate(invoiceGym.gymId);
    const activeMembers = invoiceGym.activeMembers || 0;
    const activeTrainers = invoiceGym.activeTrainers || 0;
    const activeUsers = activeMembers + activeTrainers;
    let monthsCount = 1;
    let periodLabel = 'Monthly (1 Month)';

    if (invoiceMode === 'annual') {
      monthsCount = 12;
      periodLabel = 'Annual (12 Months)';
    } else if (invoiceMode === 'biannual') {
      monthsCount = 6;
      periodLabel = 'Bi-Annual (6 Months)';
    } else if (invoiceMode === 'custom') {
      const start = new Date(invoiceStart);
      const end = new Date(invoiceEnd);
      const diffMonths = Math.max(
        1,
        (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1
      );
      monthsCount = diffMonths;
      periodLabel = `Custom (${invoiceStart} to ${invoiceEnd} — ${diffMonths} mo)`;
    }

    const membersTotal = activeMembers * rate * monthsCount;
    const trainersTotal = activeTrainers * rate * monthsCount;
    const totalAmount = membersTotal + trainersTotal;
    const todayStr = new Date().toISOString().slice(0, 10);
    const existingToday = invoiceHistory.find(
      (item) =>
        item.gymId === invoiceGym.gymId &&
        item.cycleLabel === periodLabel &&
        item.amount === totalAmount &&
        String(item.createdAt || '').slice(0, 10) === todayStr
    );
    const invNo = existingToday ? existingToday.invNo : getNextGymInvoiceNumber();
    try {
      let cfg = {};
    try {
      cfg = JSON.parse(localStorage.getItem('gym_sms_config') || '{}');
    } catch {}
    const companyName = cfg.companyName || smsConfig?.companyName || 'Seynex Technology';
    const companyAddress = cfg.companyAddress || 'No 680/1B, Sapugaskanda Road, Kelaniya';
    const companyEmail = cfg.companyEmail || 'seynextech@gmail.com';
    const companyPhone = cfg.companyPhone || '0728408880';
    const rawBank = cfg.bankDetails;
    const bankDetails =
      typeof rawBank === 'string' && rawBank.trim()
        ? rawBank
        : rawBank && typeof rawBank === 'object'
          ? `Bank: ${rawBank.bankName || 'Sampath Bank PLC'} | Branch: ${rawBank.branch || 'Ratmalana Branch'}\nA/C Name: ${rawBank.accountName || 'B M A P K DE SILVA'}\nAccount No: ${rawBank.accountNo || '1018 5281 9432'}`
          : 'Bank: Sampath Bank PLC | Branch: Ratmalana Branch\nA/C Name: B M A P K DE SILVA\nAccount No: 1018 5281 9432';
    const ownerPhone = getPhone(invoiceGym) || 'N/A';
    const issueDateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    const doc = new jsPDF();

    // Page 1: Brand Box & Header
    doc.setFillColor(15, 23, 42);
    doc.rect(14, 14, 24, 24, 'F');
    doc.setTextColor(250, 204, 21);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Seynex', 26, 28, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.text(companyName, 44, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(companyAddress, 44, 26);
    doc.text(`Email: ${companyEmail} | Phone: ${companyPhone}`, 44, 32);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('INVOICE', 196, 22, { align: 'right' });
    doc.setFontSize(9);
    doc.text(`Invoice #: ${invNo}`, 196, 29, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Date: ${issueDateStr}`, 196, 35, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(14, 43, 196, 43);

    // BILL TO Box
    doc.setFillColor(248, 250, 252);
    doc.rect(14, 49, 100, 27, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(14, 49, 100, 27, 'S');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('BILL TO:', 18, 55);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(getName(invoiceGym), 18, 61);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`ID: #${invoiceGym.gymId} • ${getAddress(invoiceGym) || 'N/A'}`, 18, 67);
    doc.text(`Tel: ${ownerPhone} • Period: ${periodLabel}`, 18, 72);

    const invHead = [['#', 'Item / Deliverable', 'Description', 'Unit Price', 'Qty', 'Line Total']];
    const invBody = [
      [
        '1',
        'Active Gym Members',
        `Non-Expired (Live DB) • ${periodLabel}`,
        `LKR ${(rate * monthsCount).toLocaleString()}`,
        String(activeMembers),
        `LKR ${membersTotal.toLocaleString()}`,
      ],
      [
        '2',
        'Active Gym Trainers',
        `Non-Pending (Live DB) • ${periodLabel}`,
        `LKR ${(rate * monthsCount).toLocaleString()}`,
        String(activeTrainers),
        `LKR ${trainersTotal.toLocaleString()}`,
      ],
    ];

    autoTable(doc, {
      startY: 84,
      head: invHead,
      body: invBody,
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'center' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const finalY = doc.lastAutoTable?.finalY || 130;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Invoice:', 148, finalY + 14, { align: 'right' });
    doc.text(`LKR ${totalAmount.toLocaleString()}`, 196, finalY + 14, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${companyName} • Invoice Issued: ${issueDateStr}`, 14, 285);
    doc.text('Page 1 of 2', 196, 285, { align: 'right' });

    // Page 2: Invoice Terms & Conditions
    doc.addPage();
    doc.setFillColor(15, 23, 42);
    doc.rect(14, 14, 182, 2.5, 'F');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('INVOICE TERMS & CONDITIONS', 14, 25);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Ref: #${invNo}`, 196, 25, { align: 'right' });

    const terms = [
      ['1. Payment Terms', 'All payments must be made as per the agreed quotation or contract. Initial Payment: 70% due before installation; remaining 30% within 7 days after installation (for new setups). Late payments may result in delays or suspension of services. All payments are final; no refunds will be issued.'],
      ['2. Payment Method & Bank Details', `Payments must be made via Bank Transfer. Customers are responsible for any applicable bank or transaction fees.\n${bankDetails.replace(/\n/g, ' | ')}`],
      ['3. Warranty Terms & Post-Warranty Support', 'Only ZKTeco biometric devices are covered under a 1-year warranty from the date of purchase for manufacturer defects only (excludes misuse, electrical surges, water exposure, or improper installation). No warranty applies to other accessories/installations. Proof of purchase is required. Post-warranty repairs/replacements are chargeable.'],
      ['4. Software Integration & Support', 'The software is compatible with ZKTeco Biometric devices for member check-in and attendance tracking. Seynex Technology provides integration support but is not responsible for third-party hardware malfunctions or non-compatible devices.'],
      ['5. Data Privacy', 'All user data is handled securely and encrypted. Customer data will not be shared with third parties without consent, except where required by law.'],
      ['6. Liability', 'Seynex Technology shall not be held liable for any direct or indirect losses arising from the use or failure of the software or hardware.'],
      ['7. Termination of Services', 'Non-compliance with payment terms or misuse of services may result in immediate suspension or termination without prior notice.'],
    ];

    let y = 36;
    for (const [title, body] of terms) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`• ${title}`, 14, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const lines = doc.splitTextToSize(body, 174);
      doc.text(lines, 18, y);
      y += lines.length * 4.2 + 5;
    }

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(15, 23, 42);
    doc.roundedRect(14, y + 4, 182, 20, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Thank you for choosing ${companyName}!`, 105, y + 12, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('We look forward to partnering with you and delivering excellence for your business.', 105, y + 18, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('PAYMENT BANK DETAILS:', 14, 250);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(bankDetails, 14, 256, { maxWidth: 182 });

    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${companyName} • Invoice Issued: ${issueDateStr}`, 14, 285);
    doc.text('Page 2 of 2', 196, 285, { align: 'right' });

    doc.save(`${invNo}_${invoiceGym.subdomain || invoiceGym.name}.pdf`);
    recordGymInvoice(invoiceGym, invNo, periodLabel, monthsCount, totalAmount);
    setInvoiceGym(null);
    } catch (err) {
      (showNotification || showToast)?.(`PDF export failed: ${err.message}`, 'error');
    }
  };

  const handleExportAuditList = async (gym, format) => {
    setExportingAudit(true);
    try {
      const res = await fetch(`/api/gym-users?subdomain=${encodeURIComponent(gym.subdomain)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to fetch active users list');
      }
      const members = data.members || [];
      const trainers = data.trainers || [];
      const gymName = getName(gym);

      if (format === 'csv') {
        const lines = ['Type,ID,Name,Phone,Extra'];
        members.forEach((m) => {
          const exp = m.expiresAt ? new Date(m.expiresAt).toISOString().slice(0, 10) : '';
          lines.push(`Member,${m.id},"${String(m.name || '').replace(/"/g, '""')}","${m.phone || ''}","Expires: ${exp}"`);
        });
        trainers.forEach((t) => {
          lines.push(`Trainer,${t.id},"${String(t.name || '').replace(/"/g, '""')}","${t.phone || ''}","${t.specialization || ''}"`);
        });
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${gym.subdomain}_Active_Users_Audit.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const doc = new jsPDF();
        doc.setFontSize(15);
        doc.text(`${gymName} — Active Users Audit List`, 14, 18);
        doc.setFontSize(10);
        doc.text(`Gym ID: #${gym.gymId} | Active Members: ${members.length} | Active Trainers: ${trainers.length}`, 14, 25);

        autoTable(doc, {
          startY: 32,
          head: [['Type', 'ID', 'Name', 'Phone', 'Details']],
          body: [
            ...members.map((m) => [
              'Member',
              String(m.id),
              m.name || '',
              m.phone || '-',
              m.expiresAt ? `Expires ${new Date(m.expiresAt).toLocaleDateString()}` : 'Active',
            ]),
            ...trainers.map((t) => [
              'Trainer',
              String(t.id),
              t.name || '',
              t.phone || '-',
              t.specialization || 'Trainer',
            ]),
          ],
          headStyles: { fillColor: [30, 35, 48], textColor: [255, 255, 255], fontSize: 8.5 },
          bodyStyles: { fontSize: 8.5 },
        });
        doc.save(`${gym.subdomain}_Active_Users_Audit.pdf`);
      }
      showToast?.(`Exported ${format.toUpperCase()} audit list for ${gymName}`, 'success');
    } catch (err) {
      showToast?.(`Audit export failed: ${err.message}`, 'error');
    } finally {
      setExportingAudit(false);
    }
  };

  const totals = useMemo(() => {
    return gyms.reduce(
      (acc, g) => {
        const cycle = getCycle(g.gymId);
        const rate = getRate(g.gymId);
        const bill = calculateBill(g.activeUsers || 0, cycle, rate);
        const isPaid = getPaymentStatus(g.gymId) === 'paid';
        acc.activeMembers += g.activeMembers || 0;
        acc.activeTrainers += g.activeTrainers || 0;
        acc.activeUsers += g.activeUsers || 0;
        acc.totalBill += bill;
        if (isPaid) acc.collected += bill;
        else acc.pending += bill;
        return acc;
      },
      { activeMembers: 0, activeTrainers: 0, activeUsers: 0, totalBill: 0, collected: 0, pending: 0 }
    );
  }, [gyms, ratePerUser, globalCycle, gymCycles, gymRates, paymentStatuses]);

  const handleDownloadAllPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Gym System Billing Summary Statement', 14, 18);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 26);

    autoTable(doc, {
      startY: 32,
      head: [['Gym', 'Basis', 'Active Members', 'Active Trainers', 'Active Users', 'Bill (LKR)']],
      body: gyms.map((g) => {
        const cycle = getCycle(g.gymId);
        const rate = getRate(g.gymId);
        const bill = calculateBill(g.activeUsers || 0, cycle, rate);
        return [
          g.name,
          cycle === 'annual' ? 'Annual' : cycle === 'biannual' ? 'Bi-Annual' : 'Monthly',
          String(g.activeMembers),
          String(g.activeTrainers),
          String(g.activeUsers),
          `LKR ${bill.toLocaleString()}`,
        ];
      }),
      foot: [[
        'TOTAL',
        '',
        String(totals.activeMembers),
        String(totals.activeTrainers),
        String(totals.activeUsers),
        `LKR ${totals.totalBill.toLocaleString()}`,
      ]],
    });

    doc.save(`Gym_Billing_Statements_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleSendSms = async (gym) => {
    if (!isSmsEnabled(gym.gymId)) {
      (showNotification || showToast)?.(`SMS sending is disabled for ${getName(gym)}.`, 'error');
      return;
    }
    if (!gym.activeUsers || gym.activeUsers <= 0) {
      (showNotification || showToast)?.(`Cannot send SMS to ${getName(gym)}: active user count is 0.`, 'error');
      return;
    }
    const rawPhone = getPhone(gym);
    if (!rawPhone || String(rawPhone).replace(/\D/g, '').length < 9) {
      (showNotification || showToast)?.('Please enter a valid 10-digit mobile number (07XXXXXXXX) for this gym.', 'error');
      return;
    }

    const cycle = getCycle(gym.gymId);
    const rate = getRate(gym.gymId);
    const amount = calculateBill(gym.activeUsers || 0, cycle, rate);
    const cycleLabel = cycle === 'annual' ? 'Annual' : 'Monthly';
    const gymName = getName(gym);
    const digits = String(rawPhone).replace(/\D/g, '');
    const linkPhone = digits.startsWith('94') && digits.length === 11 ? '0' + digits.slice(2) : digits;
    const invNo = getNextGymInvoiceNumber();
    const shortCode = Math.random().toString(36).substring(2, 8);
    try {
      const existing = JSON.parse(localStorage.getItem('gym_short_invoices') || '{}');
      existing[shortCode] = {
        gym: gymName,
        id: String(gym.gymId),
        addr: getAddress(gym) || 'N/A',
        phone: linkPhone,
        members: gym.activeMembers || 0,
        trainers: gym.activeTrainers || 0,
        rate,
        cycle,
        inv: invNo,
      };
      localStorage.setItem('gym_short_invoices', JSON.stringify(existing));
    } catch {}
    const billLink = `${window.location.origin}/i/${shortCode}`;
    const templateToUse = customSmsMap[gym.gymId] || smsTemplate || DEFAULT_SMS_TEMPLATE;
    const message = templateToUse
      .replace(/\{gymName\}/g, gymName)
      .replace(/\{amount\}/g, amount.toLocaleString())
      .replace(/\{members\}/g, String(gym.activeMembers || 0))
      .replace(/\{trainers\}/g, String(gym.activeTrainers || 0))
      .replace(/\{users\}/g, String(gym.activeUsers || 0))
      .replace(/\{cycle\}/g, cycleLabel)
      .replace(/\{link\}/g, billLink);

    setSendingId(gym.gymId);
    try {
      const result = await sendDirectSMS(rawPhone, message);
      if (result && result.success === false) {
        throw new Error(result.error || 'SMS gateway returned an error');
      }

      setSentStatus((prev) => ({
        ...prev,
        [gym.gymId]: { ok: true, time: new Date().toLocaleTimeString() },
      }));
      const monthsCount = cycle === 'annual' ? 12 : cycle === 'biannual' ? 6 : 1;
      recordGymInvoice(gym, invNo, cycleLabel, monthsCount, amount);
      const smsEntry = {
        id: `sms_${gym.gymId}_${Date.now()}`,
        gymId: gym.gymId,
        gymName,
        phone: rawPhone,
        amount,
        cycleLabel,
        monthKey: new Date().toISOString().slice(0, 7),
        sentAt: new Date().toISOString(),
      };
      setSmsHistory((prev) => {
        const next = [smsEntry, ...prev];
        localStorage.setItem(SMS_HISTORY_KEY, JSON.stringify(next));
        return next;
      });
      (showNotification || showToast)?.(`SMS sent to ${gymName}`, 'success');
    } catch (err) {
      setSentStatus((prev) => ({
        ...prev,
        [gym.gymId]: { ok: false, error: err.message },
      }));
      (showNotification || showToast)?.(`Failed to send SMS: ${err.message}`, 'error');
    } finally {
      setSendingId(null);
    }
  };

  const handleSendAllSms = async () => {
    const eligible = gyms.filter(
      (g) => isSmsEnabled(g.gymId) && (g.activeUsers || 0) > 0 && String(getPhone(g) || '').replace(/\D/g, '').length >= 9
    );
    if (eligible.length === 0) {
      (showNotification || showToast)?.('No gyms with active users and valid phone numbers found.', 'error');
      return;
    }
    setSendingAll(true);
    let sentCount = 0;
    for (const gym of eligible) {
      await handleSendSms(gym);
      sentCount += 1;
    }
    setSendingAll(false);
    (showNotification || showToast)?.(`Auto-sent SMS to ${sentCount} gym(s).`, 'success');
  };

  return (
    <div className="gym-billing-root" style={{ padding: '24px 16px', maxWidth: '1400px', margin: '0 auto', width: '100%' }}>
      <style>{`
        @keyframes gymFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes gymSlideUp { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        .gym-billing-root { animation: gymFadeIn 0.25s ease-out; }
        .gym-widget-card { transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease; }
        .gym-widget-card:hover { transform: translateY(-2px); border-color: var(--primary, #3b82f6) !important; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14); }
        .gym-modal-backdrop { animation: gymFadeIn 0.18s ease-out; backdrop-filter: blur(4px); }
        .gym-modal-panel { animation: gymSlideUp 0.2s ease-out; }
        .gym-billing-root button { transition: transform 0.14s ease, opacity 0.14s ease, background-color 0.14s ease; }
        .gym-billing-root button:active:not(:disabled) { transform: scale(0.97); }
      `}</style>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Dumbbell size={24} />
            Gym System Billing (Railway DB)
          </h1>
          <p style={{ margin: '4px 0 0', opacity: 0.7, fontSize: '14px' }}>
            Live active members &amp; trainers per gym, with monthly/annual billing and customer SMS dispatch
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleSendAllSms}
            disabled={loading || sendingAll || gyms.length === 0}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', cursor: 'pointer' }}
          >
            <Send size={16} />
            {sendingAll ? 'Sending All...' : 'Send All SMS'}
          </button>
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
          >
            <Settings2 size={16} />
            General Settings
          </button>
          <button
            type="button"
            onClick={handleDownloadAllPdf}
            disabled={loading || gyms.length === 0}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
          >
            <FileDown size={16} />
            Export All PDF
          </button>
          <button
            onClick={fetchGyms}
            disabled={loading}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', cursor: 'pointer' }}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            {loading ? 'Syncing...' : 'Refresh Railway DB'}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="card" style={{ padding: '18px', borderRadius: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.7, fontSize: '13px', marginBottom: '6px' }}>
            <Building2 size={16} /> Total Gyms
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700 }}>{gyms.length}</div>
        </div>
        <div className="card" style={{ padding: '18px', borderRadius: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.7, fontSize: '13px', marginBottom: '6px' }}>
            <Users size={16} /> Active Members
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700 }}>{totals.activeMembers.toLocaleString()}</div>
        </div>
        <div className="card" style={{ padding: '18px', borderRadius: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.7, fontSize: '13px', marginBottom: '6px' }}>
            <UserCheck size={16} /> Active Trainers
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700 }}>{totals.activeTrainers.toLocaleString()}</div>
        </div>
        <div className="card" style={{ padding: '18px', borderRadius: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.7, fontSize: '13px', marginBottom: '6px' }}>
            <DollarSign size={16} /> Collected / Pending
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#22c55e' }}>
            LKR {totals.collected.toLocaleString()}
          </div>
          <div style={{ fontSize: '12px', opacity: 0.75, marginTop: '2px' }}>
            Pending: LKR {totals.pending.toLocaleString()}
          </div>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px 18px', borderRadius: '12px', background: 'rgba(239,68,68,0.12)', color: '#ef4444', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Status Filter Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '420px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search gyms by name, ID, address, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '9px 12px 9px 36px', borderRadius: '10px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit', fontSize: '13.5px' }}
          />
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {['all', 'paid', 'unpaid'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                textTransform: 'capitalize',
                border: '1px solid var(--border-color, #334155)',
                background: statusFilter === st ? 'var(--primary, #3b82f6)' : 'transparent',
                color: statusFilter === st ? '#fff' : 'inherit',
              }}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Gym Widgets Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '14px' }}>
        {gyms
          .filter((g) => {
            if (statusFilter !== 'all' && getPaymentStatus(g.gymId) !== statusFilter) return false;
            const q = searchQuery.trim().toLowerCase();
            if (!q) return true;
            return (
              String(getName(g)).toLowerCase().includes(q) ||
              String(getAddress(g)).toLowerCase().includes(q) ||
              String(getPhone(g)).toLowerCase().includes(q) ||
              String(g.gymId || '').includes(q)
            );
          })
          .map((gym) => {
            const cycle = getCycle(gym.gymId);
            const rate = getRate(gym.gymId);
            const bill = calculateBill(gym.activeUsers || 0, cycle, rate);
            const status = sentStatus[gym.gymId];

            return (
              <div
                key={gym.gymId}
                onClick={() => {
                  setSelectedGym(gym);
                  setIsEditingModal(false);
                }}
                className="card gym-widget-card"
                style={{
                  borderRadius: '14px',
                  padding: '16px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  border: '1px solid var(--border-color, rgba(148,163,184,0.22))',
                  transition: 'transform 0.15s ease, border-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: 700, lineHeight: 1.3 }}>{getName(gym)}</div>
                    <div style={{ fontSize: '12px', opacity: 0.65 }}>ID: #{gym.gymId}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: '999px',
                        textTransform: 'uppercase',
                        background: getPaymentStatus(gym.gymId) === 'paid' ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)',
                        color: getPaymentStatus(gym.gymId) === 'paid' ? '#22c55e' : '#f59e0b',
                      }}
                    >
                      {getPaymentStatus(gym.gymId)}
                    </span>
                    {status?.ok && (
                      <span title={`SMS Sent at ${status.time}`} style={{ color: '#22c55e' }}>
                        <CheckCircle2 size={16} />
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: '6px', borderTop: '1px solid var(--border-color, rgba(148,163,184,0.15))' }}>
                  <div style={{ fontSize: '12px', opacity: 0.75 }}>
                    <strong>{gym.activeUsers}</strong> active ({gym.activeMembers}M + {gym.activeTrainers}T)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--primary, #3b82f6)' }}>
                      LKR {bill.toLocaleString()}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedGym(gym);
                        setIsEditingModal(true);
                      }}
                      style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {!loading && gyms.length === 0 && (
        <div className="card" style={{ padding: '32px', textAlign: 'center', opacity: 0.7, borderRadius: '14px' }}>
          No gyms found in Railway database.
        </div>
      )}

      {/* Gym Full Details & Edit Modal (on widget click) */}
      {selectedGym && (() => {
        const cycle = getCycle(selectedGym.gymId);
        const rate = getRate(selectedGym.gymId);
        const bill = calculateBill(selectedGym.activeUsers || 0, cycle, rate);
        return (
          <div
            className="gym-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.65)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000,
              padding: '16px',
            }}
            onClick={() => setSelectedGym(null)}
          >
            <div
              className="card gym-modal-panel"
              style={{ width: '100%', maxWidth: '540px', borderRadius: '16px', padding: '24px', maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>{getName(selectedGym)}</h2>
                    <div style={{ fontSize: '12px', opacity: 0.65 }}>ID: #{selectedGym.gymId}</div>
                  </div>
                  {savedGyms[selectedGym.gymId] && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: 'rgba(34,197,94,0.15)', color: '#22c55e' }}>
                      <CheckCircle2 size={12} /> Saved
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGym(null)}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', padding: '12px', borderRadius: '12px', background: 'rgba(148,163,184,0.08)', marginBottom: '16px' }}>
                <div>
                  <div style={{ fontSize: '11px', opacity: 0.7 }}>Active Members</div>
                  <div style={{ fontSize: '18px', fontWeight: 700 }}>{selectedGym.activeMembers}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', opacity: 0.7 }}>Active Trainers</div>
                  <div style={{ fontSize: '18px', fontWeight: 700 }}>{selectedGym.activeTrainers}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', opacity: 0.7 }}>{cycle === 'annual' ? 'Annual Bill' : cycle === 'biannual' ? 'Bi-Annual Bill' : 'Monthly Bill'}</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--primary, #3b82f6)' }}>LKR {bill.toLocaleString()}</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px', opacity: isEditingModal ? 1 : 0.85, pointerEvents: isEditingModal ? 'auto' : 'none' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Gym Name</label>
                  <input
                    type="text"
                    className="form-input"
                    value={getName(selectedGym)}
                    onChange={(e) => handleNameChange(selectedGym.gymId, e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Address</label>
                  <input
                    type="text"
                    className="form-input"
                    value={getAddress(selectedGym)}
                    onChange={(e) => handleAddressChange(selectedGym.gymId, e.target.value)}
                    placeholder="Gym Address"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Owner Mobile (SMS)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={getPhone(selectedGym)}
                      onChange={(e) => handlePhoneChange(selectedGym.gymId, e.target.value)}
                      placeholder="07XXXXXXXX"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Billing Basis</label>
                    <select
                      className="form-input"
                      value={cycle}
                      onChange={(e) => handleCycleChange(selectedGym.gymId, e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    >
                      <option value="monthly">Monthly</option>
                      <option value="biannual">Bi-Annual (6 Mo)</option>
                      <option value="annual">Annual</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Payment Status</label>
                    <select
                      className="form-input"
                      value={getPaymentStatus(selectedGym.gymId)}
                      onChange={(e) => handlePaymentStatusChange(selectedGym.gymId, e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    >
                      <option value="unpaid">Unpaid</option>
                      <option value="paid">Paid</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', alignItems: 'end' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>SMS Initiate Date</label>
                    <DatePicker
                      value={initiateDates[selectedGym.gymId] || ''}
                      onChange={(val) => handleInitiateDateChange(selectedGym.gymId, val)}
                      placeholder="Select initiate date"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                      Next {cycle === 'annual' ? 'Annual' : cycle === 'biannual' ? 'Bi-Annual' : 'Monthly'} Date
                    </label>
                    <DatePicker
                      value={getNextBillingDate(initiateDates[selectedGym.gymId], cycle)}
                      onChange={() => {}}
                      disabled
                      placeholder="Set Initiate Date"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>SMS Send Time</label>
                    <input
                      type="time"
                      className="form-input"
                      value={sendTimes[selectedGym.gymId] || autoSchedule.time || '08:30'}
                      onChange={(e) => handleSendTimeChange(selectedGym.gymId, e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
                  <div
                    onClick={() => handleSmsEnabledChange(selectedGym.gymId, !isSmsEnabled(selectedGym.gymId))}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', cursor: 'pointer', fontSize: '13px', fontWeight: 600, userSelect: 'none' }}
                  >
                    <span>SMS Sending</span>
                    <div
                      style={{
                        width: '40px',
                        height: '22px',
                        borderRadius: '999px',
                        background: isSmsEnabled(selectedGym.gymId) ? '#22c55e' : '#475569',
                        position: 'relative',
                        transition: 'background 0.2s ease',
                      }}
                    >
                      <div
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: '#fff',
                          position: 'absolute',
                          top: '2px',
                          left: isSmsEnabled(selectedGym.gymId) ? '20px' : '2px',
                          transition: 'left 0.2s ease',
                        }}
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                    Custom SMS Message (for {getName(selectedGym)})
                  </label>
                  <textarea
                    rows={3}
                    className="form-input"
                    value={customSmsMap[selectedGym.gymId] ?? smsTemplate}
                    onChange={(e) => handleCustomSmsChange(selectedGym.gymId, e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit', fontSize: '12.5px' }}
                  />
                </div>
              </div>

              {/* Customer Invoice History & Approve/Transfer */}
              {(() => {
                const gymInvoices = invoiceHistory.filter((inv) => inv.gymId === selectedGym.gymId);
                return (
                  <div style={{ marginBottom: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color, rgba(148,163,184,0.2))' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, opacity: 0.85 }}>
                        Invoice History ({gymInvoices.length})
                      </div>
                      {gymInvoices.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setInvoiceHistory((prev) => {
                              const next = prev.filter((item) => item.gymId !== selectedGym.gymId);
                              localStorage.setItem(INVOICE_HISTORY_KEY, JSON.stringify(next));
                              return next;
                            });
                            (showNotification || showToast)?.('Cleared invoice history for this gym.', 'success');
                          }}
                          style={{ fontSize: '11px', color: '#ef4444', background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 6px' }}
                        >
                          Clear All
                        </button>
                      )}
                    </div>
                    {gymInvoices.length === 0 ? (
                      <div style={{ fontSize: '12px', opacity: 0.6 }}>No invoices generated yet.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                        {gymInvoices.map((inv) => (
                          <div
                            key={inv.id}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '8px', background: 'rgba(148,163,184,0.08)', fontSize: '12px' }}
                          >
                            <div>
                              <div style={{ fontWeight: 700 }}>{inv.invNo} — LKR {inv.amount.toLocaleString()}</div>
                              <div style={{ opacity: 0.7, fontSize: '11px' }}>
                                {inv.cycleLabel} • {new Date(inv.createdAt).toLocaleDateString()}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {inv.transferred ? (
                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#22c55e' }}>Transferred ✓</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleApproveAndTransfer(inv)}
                                  className="btn btn-primary"
                                  style={{ padding: '5px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}
                                >
                                  Approve &amp; Transfer
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setInvoiceHistory((prev) => {
                                    const next = prev.filter((item) => item.id !== inv.id);
                                    localStorage.setItem(INVOICE_HISTORY_KEY, JSON.stringify(next));
                                    return next;
                                  });
                                }}
                                title="Remove invoice"
                                style={{ padding: '5px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.35)', background: 'transparent', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Monthly SMS Sent History */}
              {(() => {
                const gymSms = smsHistory.filter((s) => s.gymId === selectedGym.gymId);
                return (
                  <div style={{ marginBottom: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color, rgba(148,163,184,0.2))' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', opacity: 0.85 }}>
                      SMS Sent History ({gymSms.length})
                    </div>
                    {gymSms.length === 0 ? (
                      <div style={{ fontSize: '12px', opacity: 0.6 }}>No SMS sent yet.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '140px', overflowY: 'auto' }}>
                        {gymSms.map((s) => (
                          <div
                            key={s.id}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '8px', background: 'rgba(148,163,184,0.08)', fontSize: '12px' }}
                          >
                            <div>
                              <div style={{ fontWeight: 600 }}>{s.monthKey} • {s.phone}</div>
                              <div style={{ opacity: 0.7, fontSize: '11px' }}>
                                {s.cycleLabel} • {new Date(s.sentAt).toLocaleString()}
                              </div>
                            </div>
                            <div style={{ fontWeight: 700, color: '#22c55e' }}>
                              LKR {Number(s.amount || 0).toLocaleString()}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '14px', borderTop: '1px solid var(--border-color, #334155)' }}>
                {isEditingModal ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...savedGyms, [selectedGym.gymId]: true };
                      setSavedGyms(next);
                      localStorage.setItem('gym_billing_saved_flags', JSON.stringify(next));
                      setIsEditingModal(false);
                      (showNotification || showToast)?.(`Saved details for ${getName(selectedGym)}`, 'success');
                    }}
                    className="btn btn-primary"
                    style={{ padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                  >
                    Save
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsEditingModal(true)}
                    className="btn btn-primary"
                    style={{ padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                  >
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSendSms(selectedGym)}
                  disabled={sendingId === selectedGym.gymId}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <Send size={14} />
                  {sendingId === selectedGym.gymId ? 'Sending...' : 'Send SMS'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceMode(cycle);
                    setInvoiceGym(selectedGym);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <FileDown size={14} />
                  Invoice
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadGymPdf(selectedGym)}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <FileDown size={14} />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAuditList(selectedGym, 'pdf')}
                  disabled={exportingAudit}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <FileDown size={14} />
                  Audit PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAuditList(selectedGym, 'csv')}
                  disabled={exportingAudit}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <FileDown size={14} />
                  Audit CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate('/cloud-push', {
                      state: {
                        gymName: getName(selectedGym),
                        serialNo: selectedGym.terminalSerial || '',
                        apiKey: selectedGym.smsApiKey || '',
                        activeUsers: selectedGym.activeUsers,
                        billingCycle: cycle,
                        cloudFee: bill,
                      },
                    })
                  }
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <Cloud size={14} />
                  Cloud Fee
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* General Settings Modal (Section-wide) */}
      {showSettingsModal && (
        <div
          className="gym-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className="card gym-modal-panel"
            style={{ width: '100%', maxWidth: '460px', borderRadius: '16px', padding: '24px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Settings2 size={18} />
                General Settings
              </h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Monthly Rate per Active User (LKR)
                </label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={ratePerUser}
                  onChange={(e) => handleRateChange(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Default Billing Basis
                </label>
                <select
                  className="form-input"
                  value={globalCycle}
                  onChange={(e) => setGlobalCycle(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <option value="monthly">Monthly (×1)</option>
                  <option value="biannual">Bi-Annual (×6)</option>
                  <option value="annual">Annual (×12)</option>
                </select>
              </div>
              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Custom SMS Template
                </label>
                <textarea
                  rows={3}
                  className="form-input"
                  value={smsTemplate}
                  onChange={(e) => handleSmsTemplateChange(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit', fontSize: '12.5px' }}
                />
                <div style={{ fontSize: '11px', opacity: 0.65, marginTop: '4px' }}>
                  Placeholders: {'{gymName}'}, {'{amount}'}, {'{members}'}, {'{trainers}'}, {'{users}'}, {'{cycle}'}, {'{link}'}
                </div>
              </div>
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="btn btn-primary"
                style={{ padding: '8px 16px', borderRadius: '8px', cursor: 'pointer' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Invoice Modal (Monthly / Annual / Custom Date Range) */}
      {invoiceGym && (
        <div
          className="gym-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={() => setInvoiceGym(null)}
        >
          <div
            className="card gym-modal-panel"
            style={{ width: '100%', maxWidth: '460px', borderRadius: '16px', padding: '24px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                Export Invoice — {invoiceGym.name}
              </h2>
              <button
                type="button"
                onClick={() => setInvoiceGym(null)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Invoice Period
                </label>
                <select
                  className="form-input"
                  value={invoiceMode}
                  onChange={(e) => setInvoiceMode(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                >
                  <option value="monthly">Monthly (1 Month)</option>
                  <option value="biannual">Bi-Annual (6 Months)</option>
                  <option value="annual">Annual (12 Months)</option>
                  <option value="custom">Custom Date Range</option>
                </select>
              </div>

              {invoiceMode === 'custom' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                      Start Date
                    </label>
                    <DatePicker
                      value={invoiceStart}
                      onChange={(val) => setInvoiceStart(val)}
                      placeholder="Start date"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                      End Date
                    </label>
                    <DatePicker
                      value={invoiceEnd}
                      onChange={(val) => setInvoiceEnd(val)}
                      placeholder="End date"
                    />
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setInvoiceGym(null)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExportInvoicePdf}
                className="btn btn-primary"
                style={{ padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <FileDown size={15} />
                Download Invoice PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
