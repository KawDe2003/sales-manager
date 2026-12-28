import React, { useContext, useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { StoreContext } from '../context/StoreContext';
import { 
  BadgeDollarSign, Search, User, FileText, CheckCircle2, AlertCircle, 
  Send, CalendarDays, Download, MessageCircle, Clock, Check, X, ShieldCheck,
  Copy, ExternalLink, Share2, Smartphone, Printer, History, Trash2
} from 'lucide-react';
import { generatePaymentReceiptPDF } from '../utils/pdfGenerator';
import { openWhatsApp } from '../utils/notificationService';
import { computeInstallmentStatus, getInstallmentStatusColor } from '../utils/installments';
import { supabase } from '../lib/supabase';
import CustomSelect from '../components/CustomSelect';
import DatePicker from '../components/DatePicker';

const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Card', 'Online Payment', 'Other'];

const Payments = () => {
  const { 
    customers = [], invoices = [], quotes = [], payments = [], 
    recordEnhancedPayment, smsConfig = {}, showNotification, sendDirectSMS, triggerSMS,
    fetchCloudData, confirmAction, generateInstallmentSchedule, updateInvoiceInstallmentPlan
  } = useContext(StoreContext) || {};
  
  const [searchParams] = useSearchParams();
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedDoc, setSelectedDoc] = useState(null); // { id, type, amount, remaining, number, rawInv }
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [showInstallmentModal, setShowInstallmentModal] = useState(false);
  const [instCount, setInstCount] = useState(3);
  const [instDown, setInstDown] = useState('0');
  const [instFreq, setInstFreq] = useState('Monthly');
  const [instStart, setInstStart] = useState(() => new Date().toISOString().split('T')[0]);
  const [customSchedule, setCustomSchedule] = useState([]);

  const regenerateSchedule = (countVal = instCount, downVal = instDown, startVal = instStart, freqVal = instFreq) => {
    if (!selectedDoc || !generateInstallmentSchedule) return;
    const remainingToPay = Math.max(0, Number(selectedDoc.remaining ?? selectedDoc.amount) || 0);
    const down = Math.max(0, Math.min(remainingToPay, Number(downVal) || 0));
    const cnt = Math.max(2, Math.min(24, Number(countVal) || 3));
    const raw = generateInstallmentSchedule(remainingToPay, cnt, down, startVal, freqVal);
    const rows = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.installments)
        ? raw.installments
        : Array.isArray(raw?.schedule)
          ? raw.schedule
          : [];
    setCustomSchedule(rows.map((r, i) => ({
      ...r,
      installmentNo: i + 1,
      dueDate: r.dueDate || r.date || startVal,
      amount: Number(r.amount) || 0
    })));
  };

  useEffect(() => {
    if (showInstallmentModal && selectedDoc) {
      const existing = selectedDoc.rawInv?.installmentPlan;
      const existingRows = Array.isArray(existing?.installments)
        ? existing.installments
        : Array.isArray(existing?.schedule)
          ? existing.schedule
          : Array.isArray(existing?.schedule?.installments)
            ? existing.schedule.installments
            : [];
      if (existing?.enabled && existingRows.length > 0) {
        setInstCount(existing.count || existingRows.length);
        setInstDown(String(existing.downPayment || 0));
        setInstFreq(existing.frequency || 'Monthly');
        setInstStart(existing.startDate || new Date().toISOString().split('T')[0]);
        setCustomSchedule(existingRows.map((r, i) => ({
          ...r,
          installmentNo: i + 1,
          dueDate: r.dueDate || r.date || '',
          amount: Number(r.amount) || 0
        })));
      } else {
        regenerateSchedule(instCount, instDown, instStart, instFreq);
      }
    }
  }, [showInstallmentModal]);

  const scheduleSum = useMemo(
    () => customSchedule.reduce((s, r) => s + (Number(r.amount) || 0), 0),
    [customSchedule]
  );

  const activeInstStatus = useMemo(() => {
    if (!selectedDoc?.rawInv) return { rows: [], paidCount: 0, totalCount: 0, nextDue: null };
    return computeInstallmentStatus(selectedDoc.rawInv, payments);
  }, [selectedDoc, payments]);

  const handleSaveInstallmentPlan = (e) => {
    e.preventDefault();
    if (!selectedDoc || !updateInvoiceInstallmentPlan) return;
    const remainingToPay = Math.max(0, Number(selectedDoc.remaining ?? selectedDoc.amount) || 0);
    const down = Math.max(0, Math.min(remainingToPay, Number(instDown) || 0));
    const cnt = customSchedule.length || Math.max(2, Math.min(24, Number(instCount) || 3));
    const rawGen = generateInstallmentSchedule ? generateInstallmentSchedule(remainingToPay, cnt, down, instStart, instFreq) : [];
    const genSchedule = Array.isArray(rawGen)
      ? rawGen
      : Array.isArray(rawGen?.installments)
        ? rawGen.installments
        : Array.isArray(rawGen?.schedule)
          ? rawGen.schedule
          : [];
    const schedule = customSchedule.length > 0
      ? customSchedule.map((r, i) => ({
          installmentNo: i + 1,
          dueDate: r.dueDate || instStart,
          date: r.dueDate || instStart,
          amount: Number(r.amount) || 0,
          status: r.status || 'Pending'
        }))
      : genSchedule;
    const plan = {
      enabled: true,
      count: cnt,
      downPayment: down,
      remainingBase: remainingToPay,
      frequency: instFreq,
      startDate: instStart,
      schedule,
      installments: schedule
    };
    updateInvoiceInstallmentPlan(selectedDoc.id, plan);
    setSelectedDoc(prev => prev ? { ...prev, rawInv: { ...(prev.rawInv || {}), installmentPlan: plan } } : prev);
    showNotification(`Installment plan (${cnt} payments) saved for #${selectedDoc.number}!`, 'success');
    setShowInstallmentModal(false);
  };

  const [payTime, setPayTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [sendReceiptSms, setSendReceiptSms] = useState(true);
  const [renewalFrequency, setRenewalFrequency] = useState('Annual');
  const [showRenewalPrompt, setShowRenewalPrompt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('record'); // 'record' | 'history'
  const [historySearch, setHistorySearch] = useState('');

  const fullTransactionHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...(payments || [])]
      .sort((a, b) => new Date(b.timestamp || b.payment_timestamp || 0) - new Date(a.timestamp || a.payment_timestamp || 0))
      .filter((p) => {
        if (!q) return true;
        const cust = customers.find((c) => String(c.id) === String(p.customerId));
        const inv = invoices.find((i) => String(i.id) === String(p.documentId));
        return (
          String(p.receiptNumber || '').toLowerCase().includes(q) ||
          String(inv?.invoiceNumber || p.invoiceNumber || '').toLowerCase().includes(q) ||
          String(cust?.gymName || cust?.name || '').toLowerCase().includes(q) ||
          String(p.method || p.payment_type || '').toLowerCase().includes(q) ||
          String(p.reference || '').toLowerCase().includes(q)
        );
      });
  }, [payments, customers, invoices, historySearch]);

  const handleExportHistoryPDF = () => {
    const doc = new jsPDF();
    const company = smsConfig?.companyName || 'Seynex Technology';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${company} — Transaction History`, 14, 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const totalPaid = fullTransactionHistory.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    doc.text(`Generated: ${new Date().toLocaleString()} | Entries: ${fullTransactionHistory.length} | Total: LKR ${totalPaid.toLocaleString()}`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [['Date & Time', 'Receipt #', 'Invoice #', 'Customer', 'Method', 'Ref', 'Amount (LKR)']],
      body: fullTransactionHistory.map((p) => {
        const cust = customers.find((c) => String(c.id) === String(p.customerId));
        const inv = invoices.find((i) => String(i.id) === String(p.documentId));
        return [
          p.timestamp ? new Date(p.timestamp).toLocaleString() : '-',
          p.receiptNumber || '-',
          inv?.invoiceNumber || p.invoiceNumber || '-',
          cust?.gymName || cust?.name || 'Customer',
          p.method || p.payment_type || 'Cash',
          p.reference || '-',
          `LKR ${(Number(p.amount) || 0).toLocaleString()}`,
        ];
      }),
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
      columnStyles: { 6: { halign: 'right', fontStyle: 'bold' } },
    });
    doc.save(`Transaction_History_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleExportHistoryCSV = () => {
    const header = 'Date & Time,Receipt #,Invoice #,Customer,Method,Reference,Amount (LKR)';
    const rows = fullTransactionHistory.map((p) => {
      const cust = customers.find((c) => String(c.id) === String(p.customerId));
      const inv = invoices.find((i) => String(i.id) === String(p.documentId));
      const dt = p.timestamp ? new Date(p.timestamp).toLocaleString() : '';
      const name = String(cust?.gymName || cust?.name || 'Customer').replace(/"/g, '""');
      const ref = String(p.reference || '').replace(/"/g, '""');
      return `"${dt}","${p.receiptNumber || ''}","${inv?.invoiceNumber || p.invoiceNumber || ''}","${name}","${p.method || p.payment_type || 'Cash'}","${ref}",${Number(p.amount) || 0}`;
    });
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Transaction_History_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle URL Deep-Linking from Invoices (?invoiceId=...&customerId=...)
  useEffect(() => {
    const invoiceIdParam = searchParams.get('invoiceId');
    const customerIdParam = searchParams.get('customerId');

    if (invoiceIdParam || customerIdParam) {
      let targetInv = null;
      if (invoiceIdParam) {
        targetInv = invoices.find(inv => String(inv.id) === String(invoiceIdParam) || String(inv.invoiceNumber) === String(invoiceIdParam));
      }

      let targetCust = null;
      if (customerIdParam) {
        targetCust = customers.find(c => String(c.id) === String(customerIdParam));
      } else if (targetInv) {
        targetCust = customers.find(c => c.id === targetInv.customerId || (c.gymName && c.gymName === targetInv.prospectName) || (c.name && c.name === targetInv.prospectName));
      }

      if (targetCust) {
        setSelectedCustomer(targetCust);
      }

      if (targetInv) {
        const invPayments = payments.filter(p => p.documentId === targetInv.id);
        const paidSum = invPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const remaining = Math.max(0, (Number(targetInv.amount) || 0) - paidSum);
        setSelectedDoc({
          id: targetInv.id,
          type: 'Invoice',
          amount: Number(targetInv.amount) || 0,
          remaining,
          number: targetInv.invoiceNumber,
          rawInv: targetInv
        });
        setAmount(remaining > 0 ? String(remaining) : String(Number(targetInv.amount) || 0));
      }
    }
  }, [searchParams, invoices, customers, payments]);
  
  // Post-payment receipt modal state
  const [completedPaymentData, setCompletedPaymentData] = useState(null);
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(true);
  const [copiedReceiptId, setCopiedReceiptId] = useState(null);
  const [recipientPhone, setRecipientPhone] = useState('');

  // Helper to build standardized, comprehensive payment receipt message with clickable link
  const buildReceiptMessage = (payData, custData, invData, remBal) => {
    const receiptNo = payData.receiptNumber || 'REC';
    const payAmount = Number(payData.amount || 0);
    const payMethod = payData.method || payData.paymentMethod || 'Cash';
    const payRef = payData.reference ? ` (Ref: ${payData.reference})` : '';
    const dateStr = new Date(payData.timestamp || Date.now()).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    const company = smsConfig?.companyName || 'Seynex Technology';
    const receiptLink = `${window.location.origin}/share/receipt/${payData.id || receiptNo}`;

    return `*OFFICIAL PAYMENT RECEIPT*\n` +
      `*Receipt #:* ${receiptNo}\n` +
      `*Customer:* ${custData?.gymName || custData?.name || 'Valued Client'}\n` +
      `*Payment Date:* ${dateStr}\n\n` +
      `*Amount Credited:* LKR ${payAmount.toLocaleString()}\n` +
      `*Payment Method:* ${payMethod}${payRef}\n` +
      (invData?.invoiceNumber ? `*Invoice Ref:* #${invData.invoiceNumber}\n` : '') +
      `*Remaining Balance Due:* LKR ${(remBal !== undefined ? Number(remBal) : 0).toLocaleString()} ${remBal === 0 ? '(PAID IN FULL - SETTLED)' : ''}\n\n` +
      `*View & Download Official PDF Receipt:*\n${receiptLink}\n\n` +
      `Thank you for your business!\n*${company}*`;
  };

  // Helper to send instant SMS receipt via gateway
  const handleSendReceiptSMS = (payData, custData, invData, remBal, targetPhone) => {
    const phone = targetPhone || custData?.phone;
    if (!phone) {
      showNotification('No phone number available to send SMS.', 'error');
      return;
    }
    const receiptNo = payData.receiptNumber || 'REC';
    const payAmount = Number(payData.amount || 0);
    const receiptLink = `${window.location.origin}/share/receipt/${payData.id || receiptNo}`;
    const smsMsg = `Payment confirmed! LKR ${payAmount.toLocaleString()} credited for ${custData?.gymName || 'Client'}. Receipt #${receiptNo}. View receipt: ${receiptLink} - ${smsConfig?.companyName || 'Seynex'}`;

    if (sendDirectSMS) {
      sendDirectSMS(phone, smsMsg);
      showNotification(`Receipt SMS sent to ${phone}!`, 'success');
    } else {
      showNotification('SMS gateway not available.', 'error');
    }
  };

  // Helper to copy live receipt link
  const handleCopyReceiptLink = (receiptNumber) => {
    const link = `${window.location.origin}/share/receipt/${receiptNumber}`;
    navigator.clipboard.writeText(link);
    setCopiedReceiptId(receiptNumber);
    showNotification('Receipt link copied to clipboard!', 'success');
    setTimeout(() => setCopiedReceiptId(null), 3000);
  };

  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      if (!c) return false;
      const gymStr = String(c.gymName || '').toLowerCase();
      const nameStr = String(c.name || '').toLowerCase();
      const searchStr = (searchTerm || '').toLowerCase();
      return gymStr.includes(searchStr) || nameStr.includes(searchStr);
    });
  }, [customers, searchTerm]);

  const customerInvoices = useMemo(() => {
    if (!selectedCustomer) return [];
    return invoices.filter(inv => {
      if (!inv) return false;
      const isCustMatch = inv.customerId === selectedCustomer.id || (inv.prospectName && inv.prospectName === selectedCustomer.gymName);
      if (!isCustMatch) return false;
      const invPayments = payments.filter(p => p.documentId === inv.id);
      const paidSum = invPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const remaining = Math.max(0, (Number(inv.amount) || 0) - paidSum);
      return inv.status !== 'Paid' && remaining > 0;
    });
  }, [invoices, selectedCustomer, payments]);

  const customerQuotes = useMemo(() => {
    if (!selectedCustomer) return [];
    return quotes.filter(q => q && ((q.prospectName && q.prospectName === selectedCustomer.gymName) || (q.prospectPhone && selectedCustomer.phone && q.prospectPhone === selectedCustomer.phone)) && q.status === 'Accepted');
  }, [quotes, selectedCustomer]);

  const handleStartSubmit = (e) => {
    e.preventDefault();
    if (!selectedDoc || !amount) return;

    const payVal = parseFloat(amount);
    if (isNaN(payVal) || payVal <= 0) {
      showNotification('Please enter a valid payment amount.', 'error');
      return;
    }

    if (payVal > selectedDoc.remaining) {
      showNotification(`Payment cannot exceed outstanding balance of LKR ${selectedDoc.remaining.toLocaleString()}`, 'error');
      return;
    }

    // Check if customer has an existing renewal frequency
    const hasExistingRenewal = selectedCustomer?.renewalFrequency && selectedCustomer.renewalFrequency !== 'None';
    if (!hasExistingRenewal) {
      // First payment: prompt staff to pick renewal frequency
      setShowRenewalPrompt(true);
    } else {
      executePayment(selectedCustomer.renewalFrequency);
    }
  };

  const executePayment = async (selectedFreq) => {
    setIsSubmitting(true);
    try {
      const datePart = payDate || new Date().toISOString().split('T')[0];
      const timePart = payTime || '00:00';
      const combinedTimestamp = new Date(`${datePart}T${timePart}:00`).toISOString();

      const result = await recordEnhancedPayment({
        customerId: selectedCustomer.id,
        documentId: selectedDoc.id,
        amount: parseFloat(amount),
        method,
        reference,
        notes,
        timestamp: combinedTimestamp,
        renewalFrequency: selectedFreq
      });

      if (result) {
        const phone = selectedCustomer?.phone || result.customer?.phone || '';
        setRecipientPhone(phone);
        setCompletedPaymentData(result);
        setSelectedDoc(null);
        setAmount('');
        setReference('');
        setNotes('');
        setShowRenewalPrompt(false);

        const msg = buildReceiptMessage(result.payment, result.customer, result.invoice, result.remainingBalance);
        if (sendReceiptSms && phone && typeof sendDirectSMS === 'function') {
          try {
            await sendDirectSMS(phone, msg);
          } catch (smsErr) {
            console.warn('[Payments] Receipt SMS error:', smsErr);
          }
        }
        // If auto-send is checked, automatically open WhatsApp with the receipt
        if (autoSendWhatsApp && phone) {
          openWhatsApp(phone, msg);
          showNotification('Payment recorded & WhatsApp receipt opened!', 'success');
        }
      }
    } catch (err) {
      console.error(err);
      showNotification('Failed to record payment.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Recent Payments List
  const recentPayments = useMemo(() => {
    return [...payments].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 10);
  }, [payments]);

  return (
    <div style={{ animation: 'fadeIn 0.6s cubic-bezier(0.4, 0, 0.2, 1)', paddingBottom: '40px' }}>
      <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="h1 mb-2">Payment Portal & Cash Receipts</h1>
          <p className="text-secondary">
            Record full or partial invoice payments, view transaction history, print or download statements.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveTab('record')}
            className={activeTab === 'record' ? 'btn btn-primary' : 'btn btn-secondary'}
            style={{ height: '40px', padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, borderRadius: '10px' }}
          >
            <BadgeDollarSign size={16} /> Record Payment
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={activeTab === 'history' ? 'btn btn-primary' : 'btn btn-secondary'}
            style={{ height: '40px', padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, borderRadius: '10px' }}
          >
            <History size={16} /> Transaction History ({payments.length})
          </button>
        </div>
      </div>

      {activeTab === 'history' ? (
        <div className="glass-panel" style={{ padding: '20px', borderRadius: '16px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                placeholder="Search receipt, invoice, customer, method, ref..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                style={{ width: '100%', paddingLeft: '36px', height: '38px', fontSize: '0.84rem' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.print()}
                style={{ height: '38px', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
              >
                <Printer size={15} /> Print
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportHistoryCSV}
                style={{ height: '38px', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
              >
                <Download size={15} /> CSV
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExportHistoryPDF}
                style={{ height: '38px', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
              >
                <Download size={15} /> Download PDF
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--panel-border)', color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '10px 12px' }}>Date &amp; Time</th>
                  <th style={{ padding: '10px 12px' }}>Receipt #</th>
                  <th style={{ padding: '10px 12px' }}>Invoice #</th>
                  <th style={{ padding: '10px 12px' }}>Customer</th>
                  <th style={{ padding: '10px 12px' }}>Method</th>
                  <th style={{ padding: '10px 12px' }}>Reference</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center' }}>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {fullTransactionHistory.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No transactions found.
                    </td>
                  </tr>
                ) : (
                  fullTransactionHistory.map((p) => {
                    const cust = customers.find((c) => String(c.id) === String(p.customerId));
                    const inv = invoices.find((i) => String(i.id) === String(p.documentId));
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--panel-border)' }}>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {p.timestamp ? new Date(p.timestamp).toLocaleString() : '-'}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 700 }}>{p.receiptNumber || '-'}</td>
                        <td style={{ padding: '10px 12px' }}>{inv?.invoiceNumber || p.invoiceNumber || '-'}</td>
                        <td style={{ padding: '10px 12px' }}>{cust?.gymName || cust?.name || 'Customer'}</td>
                        <td style={{ padding: '10px 12px' }}>{p.method || p.payment_type || 'Cash'}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>{p.reference || '-'}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: 'var(--success, #22c55e)' }}>
                          LKR {(Number(p.amount) || 0).toLocaleString()}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              onClick={() => generatePaymentReceiptPDF(p, inv || p, cust || { name: 'Customer' })}
                              title="Download Receipt PDF"
                            >
                              <Download size={12} /> PDF
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '5px 8px', fontSize: '0.74rem', color: '#ef4444', borderColor: 'rgba(239,68,68,0.35)' }}
                              title="Delete transaction"
                              onClick={() => {
                                const doDel = async () => {
                                  const { error } = await supabase.from('payments').delete().eq('id', p.id);
                                  if (error) {
                                    showNotification?.(`Delete failed: ${error.message}`, 'error');
                                    return;
                                  }
                                  showNotification?.('Transaction removed from database.', 'success');
                                  fetchCloudData?.();
                                };
                                if (confirmAction) {
                                  confirmAction({
                                    title: 'Delete Transaction',
                                    message: `Remove LKR ${(Number(p.amount) || 0).toLocaleString()} payment transaction permanently?`,
                                    onConfirm: doDel,
                                  });
                                } else if (window.confirm('Remove this transaction permanently?')) {
                                  doDel();
                                }
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-10">
        {/* Step 1: Select Customer */}
        <div className="glass-panel lg:col-span-1">
          <div className="flex items-center gap-3 mb-6">
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--accent-primary)20', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <User size={18} color="var(--accent-primary)" />
            </div>
            <h2 className="h3">1. Select Customer</h2>
          </div>

          <div style={{ position: 'relative', marginBottom: '20px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              className="form-input" 
              placeholder="Search active clients..." 
              style={{ paddingLeft: '36px', height: '36px', fontSize: '0.85rem' }}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ maxHeight: '420px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {filteredCustomers.map(customer => (
              <button
                key={customer.id}
                type="button"
                onClick={() => {
                  setSelectedCustomer(customer);
                  setSelectedDoc(null);
                }}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1px solid',
                  borderColor: selectedCustomer?.id === customer.id ? 'var(--accent-primary)' : 'var(--panel-border)',
                  background: selectedCustomer?.id === customer.id ? 'var(--accent-primary)10' : 'var(--subtle-bg)',
                  textAlign: 'left',
                  transition: '0.2s ease',
                  cursor: 'pointer'
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{customer.gymName}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{customer.name} • {customer.phone}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Step 2: Select Document & Record Payment */}
        <div className="lg:col-span-2">
          {!selectedCustomer ? (
            <div className="glass-panel flex flex-col items-center justify-center" style={{ height: '100%', minHeight: '400px', textAlign: 'center', opacity: 0.6 }}>
              <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'var(--subtle-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                <BadgeDollarSign size={32} color="var(--text-muted)" />
              </div>
              <h3 className="h3">Pick a customer to start</h3>
              <p className="text-secondary" style={{ maxWidth: '280px' }}>Select an active customer from the left list to see their outstanding invoices.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              {/* Document Selection */}
              <div className="glass-panel">
                <div className="flex items-center gap-3 mb-6">
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--warning)20', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FileText size={18} color="var(--warning)" />
                  </div>
                  <h2 className="h3">2. Select Invoice for {selectedCustomer.gymName}</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Outstanding Invoices</div>
                    {customerInvoices.length === 0 ? (
                      <div style={{ padding: '20px', borderRadius: '12px', background: 'var(--subtle-bg)', fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                        No pending invoices found for this client.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {customerInvoices.map(inv => {
                          const paidSum = payments.filter(p => p.documentId === inv.id).reduce((s, p) => s + (Number(p.amount) || 0), 0);
                          const remaining = Math.max(0, (Number(inv.amount) || 0) - paidSum);

                          return (
                            <DocItem 
                              key={inv.id} 
                              doc={{ ...inv, type: 'Invoice', number: inv.invoiceNumber, remaining }} 
                              selected={selectedDoc?.id === inv.id}
                              onSelect={() => {
                                setSelectedDoc({ id: inv.id, type: 'Invoice', amount: inv.amount, remaining, number: inv.invoiceNumber, rawInv: inv });
                                setAmount(remaining.toString());
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Accepted Quotations</div>
                    {customerQuotes.length === 0 ? (
                      <div style={{ padding: '20px', borderRadius: '12px', background: 'var(--subtle-bg)', fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                        No accepted quotations awaiting invoicing.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {customerQuotes.map(q => (
                          <DocItem 
                            key={q.id} 
                            doc={{ ...q, type: 'Quotation', number: q.quoteNumber, remaining: q.amount }} 
                            selected={selectedDoc?.id === q.id}
                            onSelect={() => {
                              setSelectedDoc({ id: q.id, type: 'Quotation', amount: q.amount, remaining: q.amount, number: q.quoteNumber, rawInv: q });
                              setAmount(q.amount.toString());
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Payment Entry Form */}
              {selectedDoc && (
                <div className="glass-panel" style={{ border: '1px solid var(--accent-primary)40' }}>
                  <div className="flex items-center gap-3 mb-6">
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--success)20', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <CheckCircle2 size={18} color="var(--success)" />
                    </div>
                    <div>
                      <h2 className="h3" style={{ margin: 0 }}>3. Record Payment Details</h2>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Target: #{selectedDoc.number} • Remaining Due: <strong style={{ color: 'var(--warning)' }}>LKR {selectedDoc.remaining.toLocaleString()}</strong>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleStartSubmit}>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                      <div className="form-group">
                        <label className="form-label">Payment Amount (LKR) *</label>
                        <div style={{ position: 'relative' }}>
                          <span style={{ position: 'absolute', left: '16px', top: '12px', color: 'var(--text-muted)', fontWeight: 700 }}>LKR</span>
                          <input 
                            required 
                            type="number" 
                            className="form-input" 
                            style={{ paddingLeft: '56px', fontSize: '1.2rem', fontWeight: 800, height: '48px' }}
                            value={amount}
                            onChange={e => setAmount(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Payment Method *</label>
                        <CustomSelect 
                          value={method}
                          onChange={setMethod}
                          options={PAYMENT_METHODS.map(m => ({ value: m, label: m }))}
                          style={{ height: '48px' }}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Reference # / Cheque #</label>
                        <input 
                          type="text" 
                          className="form-input" 
                          placeholder="e.g. SLIP-9921 / TXN-001" 
                          style={{ height: '48px' }}
                          value={reference}
                          onChange={e => setReference(e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Paid Date</label>
                        <DatePicker
                          value={payDate}
                          onChange={(val) => setPayDate(val)}
                          placeholder="Select paid date"
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Paid Time</label>
                        <input
                          type="time"
                          className="form-input"
                          value={payTime}
                          onChange={(e) => setPayTime(e.target.value)}
                          style={{ height: '42px', width: '100%' }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '20px' }}>
                      <div
                        onClick={() => setSendReceiptSms(v => !v)}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--panel-border)', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700, userSelect: 'none' }}
                      >
                        <span>Send SMS Receipt</span>
                        <div style={{ width: '40px', height: '22px', borderRadius: '999px', background: sendReceiptSms ? '#22c55e' : '#475569', position: 'relative', transition: 'background 0.2s ease' }}>
                          <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '2px', left: sendReceiptSms ? '20px' : '2px', transition: 'left 0.2s ease' }} />
                        </div>
                      </div>
                      <div
                        onClick={() => setAutoSendWhatsApp(v => !v)}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--panel-border)', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700, userSelect: 'none' }}
                      >
                        <span>WhatsApp Receipt</span>
                        <div style={{ width: '40px', height: '22px', borderRadius: '999px', background: autoSendWhatsApp ? '#22c55e' : '#475569', position: 'relative', transition: 'background 0.2s ease' }}>
                          <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '2px', left: autoSendWhatsApp ? '20px' : '2px', transition: 'left 0.2s ease' }} />
                        </div>
                      </div>
                    </div>

                    <div className="form-group mb-6">
                      <label className="form-label">Payment Notes (Optional)</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        placeholder="e.g. Paid via Commercial Bank online transfer" 
                        value={notes}
                        onChange={e => setNotes(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '22px', padding: '12px 16px', borderRadius: '12px', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.88rem', color: '#22c55e', fontWeight: 700, margin: 0 }}>
                        <input 
                          type="checkbox" 
                          checked={autoSendWhatsApp} 
                          onChange={e => setAutoSendWhatsApp(e.target.checked)} 
                          style={{ width: '18px', height: '18px', accentColor: '#22c55e', cursor: 'pointer' }}
                        />
                        <span>Auto-send official receipt to client via WhatsApp upon confirmation</span>
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                          onClick={() => setAmount(selectedDoc.remaining.toString())}
                        >
                          Fill Full Outstanding (LKR {selectedDoc.remaining.toLocaleString()})
                        </button>
                        {String(selectedDoc.type || '').toLowerCase() === 'invoice' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ fontSize: '0.75rem', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '5px', color: 'var(--accent)', borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)' }}
                            onClick={() => {
                              setInstDown('0');
                              setShowInstallmentModal(true);
                            }}
                          >
                            <CalendarDays size={13} />
                            {activeInstStatus.totalCount > 0
                              ? `Installments (${activeInstStatus.paidCount}/${activeInstStatus.totalCount} Paid)`
                              : 'Setup Installment Plan'}
                          </button>
                        )}
                      </div>

                      <button 
                        type="submit" 
                        disabled={isSubmitting}
                        className="btn btn-primary" 
                        style={{ height: '48px', padding: '0 28px', fontSize: '0.95rem', fontWeight: 800 }}
                      >
                        {isSubmitting ? 'Recording...' : (
                          <>
                            <Send size={18} /> Confirm Payment & Generate Receipt
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RECENT PAYMENTS LEDGER TABLE */}
      <div className="glass-panel">
        <div className="flex justify-between items-center mb-6">
          <h2 className="h3">Recent Recorded Payments</h2>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Latest {recentPayments.length} entries</span>
        </div>

        <div className="table-container hidden-mobile">
          <table>
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Amount</th>
                <th>Recorded By</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {recentPayments.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                recentPayments.map(p => {
                  const cust = customers.find(c => c.id === p.customerId);
                  return (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 800, color: 'var(--accent-primary)' }}>
                        {p.receiptNumber || 'REC'}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {new Date(p.timestamp).toLocaleDateString()}
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        {cust?.gymName || 'Valued Customer'}
                      </td>
                      <td>
                        <span className="badge badge-neutral" style={{ fontSize: '0.72rem' }}>{p.method || 'Cash'}</span>
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {p.reference || '—'}
                      </td>
                      <td style={{ fontWeight: 850, color: 'var(--success)', fontFamily: 'var(--font-display)' }}>
                        LKR {(Number(p.amount) || 0).toLocaleString()}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {p.recordedBy || 'Staff'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '6px', height: '32px', width: '32px' }}
                            title="Download Official PDF Receipt"
                            onClick={() => {
                              const inv = invoices.find(i => i.id === p.documentId);
                              generatePaymentReceiptPDF(p, inv || {}, cust || { gymName: 'Valued Client' });
                            }}
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '6px', height: '32px', width: '32px', background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.3)' }}
                            title="Send Official Receipt via WhatsApp"
                            onClick={() => {
                              const inv = invoices.find(i => i.id === p.documentId);
                              const msg = buildReceiptMessage(p, cust, inv, p.remainingBalance);
                              openWhatsApp(cust?.phone || '', msg);
                            }}
                          >
                            <MessageCircle size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '6px', height: '32px', width: '32px', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)' }}
                            title="Send Receipt via SMS"
                            onClick={() => {
                              const inv = invoices.find(i => i.id === p.documentId);
                              handleSendReceiptSMS(p, cust, inv, p.remainingBalance, cust?.phone);
                            }}
                          >
                            <Smartphone size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '6px', height: '32px', width: '32px' }}
                            title="Copy Live Receipt Link"
                            onClick={() => handleCopyReceiptLink(p.receiptNumber || p.id)}
                          >
                            {copiedReceiptId === (p.receiptNumber || p.id) ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* MOBILE RESPONSIVE PAYMENT CARDS (<768px) */}
        <div className="hidden-desktop" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {recentPayments.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
              No payments recorded yet.
            </div>
          ) : (
            recentPayments.map(p => {
              const cust = customers.find(c => c.id === p.customerId);
              const inv = invoices.find(i => i.id === p.documentId);
              return (
                <div 
                  key={p.id}
                  className="card"
                  style={{
                    background: 'var(--subtle-bg)',
                    border: '1px solid var(--panel-border)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--text-primary)' }}>{cust?.gymName || 'Valued Client'}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{new Date(p.timestamp).toLocaleDateString()} • {p.recordedBy || 'Staff'}</div>
                    </div>
                    <span style={{ fontWeight: 850, fontSize: '0.95rem', color: 'var(--success)', fontFamily: 'var(--font-display)' }}>
                      LKR {(Number(p.amount) || 0).toLocaleString()}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.78rem' }}>
                    <span style={{ fontWeight: 700, color: 'var(--accent-primary)', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: '6px', border: '1px solid var(--panel-border)' }}>
                      {p.receiptNumber || 'REC'}
                    </span>
                    <span className="badge badge-neutral" style={{ fontSize: '0.72rem' }}>
                      {p.method || 'Cash'}
                    </span>
                    {p.reference && (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                        Ref: {p.reference}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--panel-border)', paddingTop: '10px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 12px', height: '34px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={() => generatePaymentReceiptPDF(p, inv || {}, cust || { gymName: 'Valued Client' })}
                    >
                      <Download size={13} /> PDF
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 12px', height: '34px', fontSize: '0.75rem', background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.3)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={() => {
                        const msg = buildReceiptMessage(p, cust, inv, p.remainingBalance);
                        openWhatsApp(cust?.phone || '', msg);
                      }}
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 12px', height: '34px', fontSize: '0.75rem', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={() => handleSendReceiptSMS(p, cust, inv, p.remainingBalance, cust?.phone)}
                    >
                      <Smartphone size={13} /> SMS
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      </>
      )}

      {/* RENEWAL FREQUENCY FIRST-PAYMENT PROMPT MODAL */}
      {showRenewalPrompt && typeof document !== 'undefined' && createPortal(
        <div 
          className="modal-overlay app-modal-backdrop"
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, inset: 0,
            background: 'rgba(2, 6, 23, 0.88)', backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999999, padding: '12px'
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowRenewalPrompt(false); }}
        >
          <div 
            className="glass-panel app-modal-dialog" 
            style={{ 
              width: '100%', maxWidth: '480px', maxHeight: 'min(92vh, calc(100dvh - 24px))', overflowY: 'auto',
              padding: '24px', background: 'var(--panel-bg)', border: '1px solid var(--panel-border)',
              borderRadius: '16px', boxShadow: '0 25px 65px -10px rgba(0, 0, 0, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(99, 102, 241, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
              <Clock size={24} color="var(--accent-primary)" />
            </div>

            <h3 className="h3" style={{ marginBottom: '8px', fontSize: '1.3rem' }}>First Payment: Set Renewal Cycle</h3>
            <p style={{ fontSize: '0.88rem', color: '#94a3b8', lineHeight: 1.5, marginBottom: '24px' }}>
              This is the customer's first payment on this contract. Please select the agreed renewal frequency to automatically schedule future billing reviews.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '28px' }}>
              {[
                { id: 'One Time', label: 'One Time', desc: 'No recurrence' },
                { id: 'Monthly', label: 'Monthly', desc: '+1 month cycle' },
                { id: 'Bi-Annual', label: 'Bi-Annual', desc: '+6 months cycle' },
                { id: 'Annual', label: 'Annual', desc: '+12 months cycle' }
              ].map(freq => (
                <button
                  key={freq.id}
                  type="button"
                  onClick={() => setRenewalFrequency(freq.id)}
                  style={{
                    padding: '14px 12px',
                    borderRadius: '12px',
                    textAlign: 'left',
                    border: '1px solid',
                    borderColor: renewalFrequency === freq.id ? 'var(--accent)' : 'var(--border)',
                    background: renewalFrequency === freq.id ? 'color-mix(in srgb, var(--accent) 18%, transparent)' : 'var(--surface-2, var(--surface))',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{freq.label}</div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>{freq.desc}</div>
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-3">
              <button type="button" className="btn btn-secondary" onClick={() => setShowRenewalPrompt(false)}>
                Cancel
              </button>
              <button 
                type="button" 
                className="btn btn-primary"
                style={{ padding: '0 24px', fontWeight: 800 }}
                onClick={() => executePayment(renewalFrequency)}
              >
                Confirm & Record
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* POST-PAYMENT RECEIPT SUCCESS & SEND MODAL */}
      {completedPaymentData && typeof document !== 'undefined' && createPortal(
        <div 
          className="modal-overlay app-modal-backdrop"
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, inset: 0,
            background: 'rgba(2, 6, 23, 0.92)', backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999999, padding: '12px'
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setCompletedPaymentData(null); }}
        >
          <div 
            className="glass-panel app-modal-dialog" 
            style={{ 
              maxWidth: '520px', width: '100%', maxHeight: 'min(92vh, calc(100dvh - 24px))', overflowY: 'auto',
              padding: '30px 24px',
              border: '1px solid rgba(16, 185, 129, 0.3)', background: '#0a0f1d',
              borderRadius: '24px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 30px rgba(16, 185, 129, 0.15)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Success Icon & Title */}
            <div style={{ textAlign: 'center', marginBottom: '22px' }}>
              <div style={{
                width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto',
                border: '1px solid rgba(16, 185, 129, 0.3)'
              }}>
                <CheckCircle2 size={34} color="#10b981" />
              </div>
              <h2 style={{ fontSize: '1.5rem', margin: '0 0 6px 0', color: '#ffffff', fontWeight: 900 }}>
                Payment Recorded & Receipt Ready!
              </h2>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                Official receipt generated for <strong>{completedPaymentData.customer?.gymName || 'Valued Client'}</strong>
              </p>
            </div>

            {/* Receipt Summary Card */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              borderRadius: '16px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '16px 20px',
              marginBottom: '20px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  RECEIPT NUMBER
                </span>
                <span style={{ 
                  background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', 
                  padding: '3px 10px', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 800 
                }}>
                  #{completedPaymentData.receiptNumber}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>Amount Credited:</span>
                <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#34d399', fontFamily: 'var(--font-display)' }}>
                  LKR {Number(completedPaymentData.payment.amount || 0).toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', paddingTop: '10px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: '#94a3b8' }}>Remaining Due:</span>
                <span style={{ 
                  fontWeight: 800, 
                  color: completedPaymentData.remainingBalance === 0 ? '#10b981' : '#f59e0b' 
                }}>
                  LKR {Number(completedPaymentData.remainingBalance || 0).toLocaleString()} {completedPaymentData.remainingBalance === 0 ? '✓ (PAID IN FULL)' : ''}
                </span>
              </div>
            </div>

            {/* Recipient Phone Target Field */}
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Customer WhatsApp / SMS Number
              </label>
              <div style={{ position: 'relative' }}>
                <Smartphone size={16} style={{ position: 'absolute', left: '14px', top: '13px', color: '#64748b' }} />
                <input 
                  type="text" 
                  className="form-input" 
                  style={{ paddingLeft: '40px', height: '42px', fontSize: '0.9rem', background: '#0b1329', borderColor: 'rgba(255,255,255,0.12)' }}
                  placeholder="e.g. 0771234567 or 94771234567"
                  value={recipientPhone}
                  onChange={e => setRecipientPhone(e.target.value)}
                />
              </div>
            </div>

            {/* Send Actions Suite */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
              {/* Primary: WhatsApp Receipt */}
              <button 
                type="button" 
                className="btn" 
                style={{ 
                  height: '46px', gap: '10px', fontSize: '0.92rem', 
                  background: '#22c55e', color: '#ffffff', fontWeight: 800,
                  boxShadow: '0 4px 14px rgba(34, 197, 94, 0.35)', borderRadius: '12px'
                }}
                onClick={() => {
                  const cust = completedPaymentData.customer;
                  const pay = completedPaymentData.payment;
                  const inv = completedPaymentData.invoice;
                  const msg = buildReceiptMessage(pay, cust, inv, completedPaymentData.remainingBalance);
                  openWhatsApp(recipientPhone || cust?.phone || '', msg);
                }}
              >
                <MessageCircle size={18} /> Send Receipt via WhatsApp
              </button>

              {/* Secondary: Instant SMS Gateway */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button 
                  type="button" 
                  className="btn" 
                  style={{ 
                    height: '42px', gap: '8px', fontSize: '0.85rem', 
                    background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', 
                    border: '1px solid rgba(59, 130, 246, 0.35)', fontWeight: 700, borderRadius: '12px'
                  }}
                  onClick={() => {
                    handleSendReceiptSMS(
                      completedPaymentData.payment, 
                      completedPaymentData.customer, 
                      completedPaymentData.invoice, 
                      completedPaymentData.remainingBalance, 
                      recipientPhone
                    );
                  }}
                >
                  <Smartphone size={16} /> Send via SMS
                </button>

                {/* PDF Download */}
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  style={{ height: '42px', gap: '8px', fontSize: '0.85rem', borderRadius: '12px', fontWeight: 700 }}
                  onClick={() => {
                    generatePaymentReceiptPDF(
                      { ...completedPaymentData.payment, remainingBalance: completedPaymentData.remainingBalance },
                      completedPaymentData.invoice || {},
                      completedPaymentData.customer || { gymName: 'Valued Client' }
                    );
                  }}
                >
                  <Download size={16} /> Download PDF
                </button>
              </div>

              {/* Copy Direct Online Link */}
              <button 
                type="button" 
                className="btn btn-secondary" 
                style={{ 
                  height: '38px', gap: '8px', fontSize: '0.8rem', 
                  border: '1px dashed rgba(255,255,255,0.2)', borderRadius: '10px', color: '#94a3b8' 
                }}
                onClick={() => handleCopyReceiptLink(completedPaymentData.receiptNumber)}
              >
                {copiedReceiptId === completedPaymentData.receiptNumber ? (
                  <>
                    <Check size={14} color="#10b981" /> Link Copied to Clipboard!
                  </>
                ) : (
                  <>
                    <Copy size={14} /> Copy Online Receipt Link ({window.location.origin}/share/receipt/{completedPaymentData.receiptNumber})
                  </>
                )}
              </button>
            </div>

            {/* Done Button */}
            <button 
              type="button" 
              className="btn btn-secondary" 
              style={{ width: '100%', height: '42px', borderRadius: '12px', fontWeight: 700 }}
              onClick={() => setCompletedPaymentData(null)}
            >
              Done & Close
            </button>
          </div>
        </div>,
        document.body
      )}
      {showInstallmentModal && selectedDoc && createPortal(
        <div className="app-modal-backdrop" onClick={() => setShowInstallmentModal(false)} style={{ zIndex: 999999 }}>
          <div
            className="app-modal-dialog"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '90vh',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CalendarDays size={17} color="var(--accent)" />
                  Setup Installment Plan
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Invoice #{selectedDoc.number} • To Be Paid: <strong style={{ color: 'var(--accent)' }}>LKR {(Number(selectedDoc.remaining ?? selectedDoc.amount) || 0).toLocaleString()}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallmentModal(false)}
                aria-label="Close"
                style={{
                  width: '34px', height: '34px', minWidth: '34px', padding: 0, borderRadius: '8px',
                  border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-primary)',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                }}
              >
                <X size={17} strokeWidth={2.2} />
              </button>
            </div>

            <form onSubmit={handleSaveInstallmentPlan} style={{ padding: '18px 20px', overflowY: 'auto', flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
                    INSTALLMENTS
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    className="form-input"
                    value={instCount}
                    onChange={e => {
                      setInstCount(e.target.value);
                      regenerateSchedule(e.target.value, instDown, instStart, instFreq);
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
                    DOWN PAYMENT (LKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    className="form-input"
                    value={instDown}
                    onChange={e => {
                      setInstDown(e.target.value);
                      regenerateSchedule(instCount, e.target.value, instStart, instFreq);
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
                    FREQUENCY
                  </label>
                  <CustomSelect
                    value={instFreq}
                    onChange={val => {
                      setInstFreq(val);
                      regenerateSchedule(instCount, instDown, instStart, val);
                    }}
                    options={[
                      { value: 'Monthly', label: 'Monthly' },
                      { value: 'Bi-Weekly', label: 'Bi-Weekly' },
                      { value: 'Weekly', label: 'Weekly' }
                    ]}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
                    FIRST DUE DATE
                  </label>
                  <DatePicker
                    value={instStart}
                    onChange={val => {
                      setInstStart(val);
                      regenerateSchedule(instCount, instDown, val, instFreq);
                    }}
                  />
                </div>
              </div>

              {customSchedule.length > 0 && (
                <div style={{ border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ padding: '8px 12px', background: 'var(--surface-2)', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Editable Schedule ({customSchedule.length} payments)</span>
                    <span style={{ color: Math.abs(scheduleSum + (Number(instDown) || 0) - (Number(selectedDoc.remaining ?? selectedDoc.amount) || 0)) < 1 ? '#10b981' : '#f59e0b' }}>
                      Sum: LKR {scheduleSum.toLocaleString()}
                    </span>
                  </div>
                  <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {customSchedule.map((s, i) => {
                      const liveRow = activeInstStatus.rows[i];
                      const rowStatus = liveRow?.status || 'Pending';
                      const rowColor = getInstallmentStatusColor(rowStatus);
                      const rowRemaining = liveRow ? liveRow.remainingAmount : (Number(s.amount) || 0);
                      return (
                        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 12px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '34px 1fr 1fr', gap: '8px', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>#{i + 1}</span>
                            <input
                              type="date"
                              className="form-input"
                              value={s.dueDate || ''}
                              onChange={e => setCustomSchedule(prev => prev.map((r, idx) => idx === i ? { ...r, dueDate: e.target.value } : r))}
                              style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                            />
                            <input
                              type="number"
                              className="form-input"
                              value={s.amount}
                              onChange={e => setCustomSchedule(prev => prev.map((r, idx) => idx === i ? { ...r, amount: Number(e.target.value) || 0 } : r))}
                              style={{ padding: '6px 8px', fontSize: '0.82rem', fontWeight: 700, textAlign: 'right' }}
                            />
                          </div>
                          {activeInstStatus.totalCount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: '42px', gap: '8px' }}>
                              <span style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: `color-mix(in srgb, ${rowColor} 16%, transparent)`,
                                color: rowColor
                              }}>
                                {rowStatus}
                                {rowStatus === 'Partially Paid' ? ` (LKR ${rowRemaining.toLocaleString()} left)` : ''}
                              </span>
                              {rowStatus !== 'Paid' && rowRemaining > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  onClick={() => {
                                    setAmount(String(rowRemaining));
                                    setShowInstallmentModal(false);
                                    showNotification(`Pre-filled LKR ${rowRemaining.toLocaleString()} for Installment #${i + 1}.`, 'info');
                                  }}
                                  style={{ padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700 }}
                                >
                                  Pay Now (LKR {rowRemaining.toLocaleString()})
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowInstallmentModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Installment Plan</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const DocItem = ({ doc, selected, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    style={{
      width: '100%',
      padding: '14px',
      borderRadius: '12px',
      border: '1px solid',
      borderColor: selected ? 'var(--accent-primary)' : 'var(--panel-border)',
      background: selected ? 'var(--accent-primary)10' : 'var(--subtle-bg)',
      textAlign: 'left',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }}
  >
    <div style={{ minWidth: 0 }}>
      <div className="flex items-center gap-2 mb-1">
        <span style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{doc.number}</span>
      </div>
      <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.85rem' }}>
        LKR {(Number(doc.remaining || doc.amount) || 0).toLocaleString()} <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>of LKR {(Number(doc.amount) || 0).toLocaleString()}</span>
      </div>
    </div>
    <div style={{ 
      width: '24px', height: '24px', borderRadius: '50%', border: '2px solid',
      borderColor: selected ? 'var(--accent-primary)' : 'var(--panel-border)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: selected ? 'var(--accent-primary)' : 'transparent'
    }}>
      {selected && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'white' }} />}
    </div>
  </button>
);

export default Payments;
