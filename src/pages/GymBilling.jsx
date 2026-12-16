import React, { useState, useEffect, useContext, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Dumbbell, Users, UserCheck, RefreshCw, Send, CheckCircle2,
  AlertCircle, DollarSign, Building2, Cloud, FileDown, Settings2, X, Search
} from 'lucide-react';
import { StoreContext } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';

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
  const { showToast, showNotification, smsConfig, sendDirectSMS } = useContext(StoreContext);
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
  const [invoiceGym, setInvoiceGym] = useState(null);
  const [invoiceMode, setInvoiceMode] = useState('monthly');
  const [invoiceStart, setInvoiceStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [invoiceEnd, setInvoiceEnd] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });

  const fetchGyms = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/gym-stats');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to fetch Railway gym stats');
      }
      setGyms(data.gyms || []);
    } catch (err) {
      setError(err.message || 'Could not load gym data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGyms();
  }, []);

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

  const getPaymentStatus = (gymId) => paymentStatuses[gymId] || 'unpaid';

  const getCycle = (gymId) => gymCycles[gymId] || globalCycle;
  const getRate = (gymId) => (gymRates[gymId] !== undefined ? Number(gymRates[gymId]) : ratePerUser);
  const getPhone = (gym) =>
    customPhones[gym.gymId] !== undefined ? customPhones[gym.gymId] : gym.phone || '';
  const getName = (gym) =>
    customNames[gym.gymId] !== undefined ? customNames[gym.gymId] : gym.name || '';
  const getAddress = (gym) =>
    customAddresses[gym.gymId] !== undefined ? customAddresses[gym.gymId] : gym.address || '';

  const calculateBill = (activeUsers, cycle, rate = ratePerUser) => {
    const base = activeUsers * rate;
    return cycle === 'annual' ? base * 12 : base;
  };

  const handleDownloadGymPdf = (gym) => {
    const cycle = getCycle(gym.gymId);
    const rate = getRate(gym.gymId);
    const cycleLabel = cycle === 'annual' ? 'Annual' : 'Monthly';
    const monthsCount = cycle === 'annual' ? 12 : 1;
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

    const now = new Date();
    const rows = Array.from({ length: monthsCount }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() + idx, 1);
      const monthName = d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      return [
        String(idx + 1),
        monthName,
        String(gym.activeMembers),
        String(gym.activeTrainers),
        String(gym.activeUsers),
        `${terminalCount}/${terminalCount}`,
        `Rs. ${rate.toLocaleString()}`,
        `Rs. ${monthlySubtotal.toLocaleString()}`,
      ];
    });

    autoTable(doc, {
      startY: 38,
      head: [['#', 'MONTH', 'ACTIVE MEMBERS', 'ACTIVE TRAINERS', 'TOTAL ACTIVE USERS', 'TERMINALS', 'MONTHLY RATE', 'SUBTOTAL (LKR)']],
      body: rows,
      foot: [[
        '',
        `${cycleLabel.toUpperCase()} TOTAL (${monthsCount} ${monthsCount === 1 ? 'Month' : 'Months'})`,
        '',
        '',
        `Avg: ${gym.activeUsers} / mo`,
        '—',
        '',
        `Rs. ${totalBill.toLocaleString()}`,
      ]],
      headStyles: { fillColor: [30, 35, 48], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8.5 },
      footStyles: { fillColor: [245, 247, 250], textColor: [30, 35, 48], fontStyle: 'bold', fontSize: 9 },
      columnStyles: {
        4: { textColor: [37, 99, 235], fontStyle: 'bold' },
        7: { fontStyle: 'bold', halign: 'right' },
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
    const invNo = `INV-GYM-${invoiceGym.gymId}-${Date.now().toString().slice(-5)}`;
    const companyName = smsConfig?.companyName || 'Seynex Enterprises';
    const ownerPhone = getPhone(invoiceGym) || 'N/A';
    const doc = new jsPDF();

    // Header Banner
    doc.setFillColor(30, 35, 48);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text(companyName, 14, 16);
    doc.setFontSize(10);
    doc.text('Gym Management System — Subscription Invoice', 14, 24);
    doc.setFontSize(18);
    doc.text('INVOICE', 196, 18, { align: 'right' });

    // Reset text color
    doc.setTextColor(30, 35, 48);
    doc.setFontSize(10);

    // Bill To (Left) & Invoice Meta (Right)
    doc.setFont(undefined, 'bold');
    doc.text('BILL TO:', 14, 46);
    doc.setFont(undefined, 'normal');
    doc.text(getName(invoiceGym), 14, 52);
    doc.text(`Gym ID: #${invoiceGym.gymId}`, 14, 58);
    doc.text(`Address: ${getAddress(invoiceGym) || 'N/A'}`, 14, 64);
    doc.text(`Phone: ${ownerPhone}`, 14, 70);

    doc.setFont(undefined, 'bold');
    doc.text(`Invoice #: ${invNo}`, 196, 46, { align: 'right' });
    doc.setFont(undefined, 'normal');
    doc.text(`Issue Date: ${new Date().toLocaleDateString()}`, 196, 52, { align: 'right' });
    doc.text(`Period: ${periodLabel}`, 196, 58, { align: 'right' });
    doc.text(`Active Users: ${activeUsers} (${activeMembers} Members + ${activeTrainers} Trainers)`, 196, 64, { align: 'right' });

    autoTable(doc, {
      startY: 74,
      head: [['Description', 'Count', 'Monthly Rate', 'Months', 'Amount (LKR)']],
      body: [
        [
          'Active Gym Members (Non-Expired)',
          String(activeMembers),
          `Rs. ${rate.toLocaleString()}`,
          String(monthsCount),
          `Rs. ${membersTotal.toLocaleString()}`,
        ],
        [
          'Active Gym Trainers (Non-Pending)',
          String(activeTrainers),
          `Rs. ${rate.toLocaleString()}`,
          String(monthsCount),
          `Rs. ${trainersTotal.toLocaleString()}`,
        ],
      ],
      foot: [[
        'TOTAL DUE',
        `${activeUsers} Users`,
        '',
        `${monthsCount} ${monthsCount === 1 ? 'Month' : 'Months'}`,
        `Rs. ${totalAmount.toLocaleString()}`,
      ]],
      headStyles: { fillColor: [30, 35, 48], textColor: [255, 255, 255], fontSize: 9 },
      bodyStyles: { fontSize: 9.5 },
      footStyles: { fillColor: [239, 246, 255], textColor: [30, 58, 138], fontStyle: 'bold', fontSize: 10 },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'right' },
        3: { halign: 'center' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const finalY = doc.lastAutoTable?.finalY || 120;
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Thank you for your business! Please settle this invoice by the due date.', 14, finalY + 14);

    doc.save(`${invNo}_${invoiceGym.subdomain || invoiceGym.name}.pdf`);
    setInvoiceGym(null);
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
          cycle === 'annual' ? 'Annual' : 'Monthly',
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
    const invNo = `INV-GYM-${gym.gymId}-${Date.now().toString().slice(-4)}`;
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
    const message = (smsTemplate || DEFAULT_SMS_TEMPLATE)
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
    <div style={{ padding: '24px 20px', maxWidth: '1400px', margin: '0 auto', width: '100%' }}>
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
                onClick={() => setSelectedGym(gym)}
                className="card"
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
                  <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--primary, #3b82f6)' }}>
                    LKR {bill.toLocaleString()}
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
              className="card"
              style={{ width: '100%', maxWidth: '540px', borderRadius: '16px', padding: '24px', maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>{getName(selectedGym)}</h2>
                  <div style={{ fontSize: '12px', opacity: 0.65 }}>ID: #{selectedGym.gymId}</div>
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
                  <div style={{ fontSize: '11px', opacity: 0.7 }}>{cycle === 'annual' ? 'Annual Bill' : 'Monthly Bill'}</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--primary, #3b82f6)' }}>LKR {bill.toLocaleString()}</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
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
                    <input
                      type="date"
                      className="form-input"
                      value={initiateDates[selectedGym.gymId] || ''}
                      onChange={(e) => handleInitiateDateChange(selectedGym.gymId, e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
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
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '14px', borderTop: '1px solid var(--border-color, #334155)' }}>
                <button
                  type="button"
                  onClick={() => {
                    showToast?.(`Saved details for ${getName(selectedGym)}`, 'success');
                    setSelectedGym(null);
                  }}
                  className="btn btn-primary"
                  style={{ padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                >
                  Save
                </button>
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
            className="card"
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
              <div style={{ borderTop: '1px solid var(--border-color, #334155)', paddingTop: '12px' }}>
                <div
                  onClick={() => handleAutoScheduleChange({ enabled: !autoSchedule.enabled })}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', cursor: 'pointer', userSelect: 'none' }}
                >
                  <span className="form-label" style={{ fontSize: '12px', fontWeight: 600, margin: 0 }}>
                    Monthly Auto-Send Schedule
                  </span>
                  <div
                    style={{
                      width: '40px',
                      height: '22px',
                      borderRadius: '999px',
                      background: autoSchedule.enabled ? '#22c55e' : '#475569',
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
                        left: autoSchedule.enabled ? '20px' : '2px',
                        transition: 'left 0.2s ease',
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '11px', opacity: 0.75, display: 'block', marginBottom: '4px' }}>Day of Month</label>
                    <input
                      type="number"
                      min="1"
                      max="28"
                      className="form-input"
                      value={autoSchedule.day}
                      onChange={(e) => handleAutoScheduleChange({ day: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '11px', opacity: 0.75, display: 'block', marginBottom: '4px' }}>Send Time</label>
                    <input
                      type="time"
                      className="form-input"
                      value={autoSchedule.time}
                      onChange={(e) => handleAutoScheduleChange({ time: e.target.value })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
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
            className="card"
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
                    <input
                      type="date"
                      className="form-input"
                      value={invoiceStart}
                      onChange={(e) => setInvoiceStart(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                      End Date
                    </label>
                    <input
                      type="date"
                      className="form-input"
                      value={invoiceEnd}
                      onChange={(e) => setInvoiceEnd(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit' }}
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
