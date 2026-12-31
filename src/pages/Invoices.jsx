import React, { useContext, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { StoreContext, getNextSequentialInvoiceNumber } from '../context/StoreContext';
import { Receipt, Plus, Download, Trash2, Smartphone, Edit2, X, PlusCircle, ShoppingBag, FileText, Calendar, Building2, User, Link as LinkIcon, Search, BadgeDollarSign, Eye, CalendarDays, CheckCircle, Clock, Tag, AlertCircle, MessageSquare, SendHorizontal, RefreshCw, Lock, MapPin, Cloud } from 'lucide-react';
import { generateDocumentPDF } from '../utils/pdfGenerator';
import { computeInstallmentStatus } from '../utils/installments';
import { exportToCSV } from '../utils/export';
import CustomSelect from '../components/CustomSelect';
import DatePicker from '../components/DatePicker';
import DiscardDraftModal from '../components/DiscardDraftModal';

const Invoices = () => {
  const { 
    invoices = [], customers = [], payments = [], 
    addInvoice, updateInvoice, updateInvoiceStatus, deleteInvoice, confirmAction,
    inventory = [], triggerSMS, showNotification, generateRecurringInvoices,
    sendDirectSMS, smsConfig = {}, activeBusinessId, activeBusiness
  } = useContext(StoreContext) || {};
  const defaultCompanyName = activeBusiness?.name || 'Seynex Enterprises';
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [showModal, setShowModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [viewingInstallmentInvoice, setViewingInstallmentInvoice] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('All');

  useEffect(() => {
    const searchParam = searchParams.get('search');
    if (searchParam) {
      setSearchTerm(searchParam);
    }
    if (location.state?.editingInvoice) {
      setEditingInvoice(location.state.editingInvoice);
      setShowModal(true);
    } else if (location.state?.openInvoiceId) {
      const found = invoices.find(inv => inv.id === location.state.openInvoiceId);
      if (found) {
        setEditingInvoice(found);
        setShowModal(true);
      }
    }
  }, [searchParams, location.state, invoices]);

  // SMS Modal States
  const [smsModalInvoice, setSmsModalInvoice] = useState(null);
  const [smsPhone, setSmsPhone] = useState('');
  const [smsMessage, setSmsMessage] = useState('');
  const [sendingSms, setSendingSms] = useState(false);

  const getCustomerName = (customerId, invoice = {}) => {
    const customer = customers.find(c => c.id === customerId) || 
                     customers.find(c => c.gymName && (c.gymName === invoice.prospectName || c.gymName === invoice.customerName)) ||
                     customers.find(c => c.name && (c.name === invoice.prospectName || c.name === invoice.customerName));
    return customer ? (customer.gymName || customer.name) : (invoice.prospectName || invoice.customerName || 'Wholesale Client');
  };

  const getInvoiceShareUrl = (invoice) => {
    const bizParam = (invoice.businessId || activeBusinessId) ? `?biz=${encodeURIComponent(invoice.businessId || activeBusinessId)}` : '';
    const shareToken = invoice.shareToken || invoice.shareKey || invoice.id || invoice.invoiceNumber;
    return `${window.location.origin}/share/invoice/${shareToken}${bizParam}`;
  };

  const formatPhoneForWhatsApp = (rawPhone) => {
    if (!rawPhone) return '';
    let digits = String(rawPhone).replace(/[^0-9]/g, '');
    if (digits.startsWith('0') && digits.length === 10) {
      digits = '94' + digits.substring(1);
    } else if (digits.length === 9) {
      digits = '94' + digits;
    }
    return digits;
  };

  // 1-Tap Action: Send Invoice Link via WhatsApp
  const handleSendWhatsApp = (invoice) => {
    const customer = customers.find(c => c.id === invoice.customerId) || 
                     customers.find(c => c.gymName === invoice.prospectName) || {};
    const clientName = customer.gymName || customer.name || invoice.prospectName || 'Valued Customer';
    const phone = formatPhoneForWhatsApp(customer.phone || invoice.prospectPhone);
    const company = smsConfig?.companyName || defaultCompanyName;
    const shareUrl = getInvoiceShareUrl(invoice);
    const amountVal = Number(invoice.amount != null ? invoice.amount : invoice.totalAmount) || 0;
    const historicalPayments = payments.filter(p => p.documentId === invoice.id).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const dueVal = Math.max(0, amountVal - historicalPayments);

    const msg = 
`*OFFICIAL INVOICE #${invoice.invoiceNumber}*
Dear ${clientName},

Greetings from *${company}*!
Here is your official Invoice *#${invoice.invoiceNumber}*.

*Total Balance Due:* LKR ${dueVal.toLocaleString()}
*Due Date:* ${invoice.dueDate || 'Upon Receipt'}

*View & Pay Online:*
${shareUrl}

Thank you for your business!`;

    const waUrl = phone 
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` 
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;

    showNotification?.(`Opening WhatsApp to send invoice link to ${clientName}...`, 'success');
    window.open(waUrl, '_blank');
    if (invoice.status === 'Draft') {
      updateInvoiceStatus && updateInvoiceStatus(invoice.id, 'Sent');
    }
  };

  // SMS Dispatch Helpers
  const handleOpenSmsModal = (invoice) => {
    const customer = customers.find(c => c.id === invoice.customerId) || 
                     customers.find(c => c.gymName === invoice.prospectName) || {};
    const phone = customer.phone || invoice.prospectPhone || '';
    const company = smsConfig?.companyName || defaultCompanyName;
    const shareUrl = getInvoiceShareUrl(invoice);
    const amountVal = Number(invoice.amount != null ? invoice.amount : invoice.totalAmount) || 0;
    const historicalPayments = payments.filter(p => p.documentId === invoice.id).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const dueVal = Math.max(0, amountVal - historicalPayments);

    const defaultMsg = `Invoice #${invoice.invoiceNumber} from ${company}. Balance: LKR ${dueVal.toLocaleString()}. Due: ${invoice.dueDate || 'Soon'}. View & pay online: ${shareUrl}`;

    setSmsPhone(phone);
    setSmsMessage(defaultMsg);
    setSmsModalInvoice(invoice);
  };

  const handleSendGatewaySms = async () => {
    if (!smsPhone.trim()) {
      showNotification?.('Please enter a recipient phone number.', 'error');
      return;
    }
    setSendingSms(true);
    try {
      if (sendDirectSMS) {
        const cleanPhone = smsPhone.replace(/[^0-9]/g, '');
        const res = await sendDirectSMS(cleanPhone, smsMessage);
        if (res && res.success !== false) {
          showNotification?.(`Invoice SMS sent to ${smsPhone}!`, 'success');
          if (smsModalInvoice?.status === 'Draft') {
            updateInvoiceStatus && updateInvoiceStatus(smsModalInvoice.id, 'Sent');
          }
          setSmsModalInvoice(null);
        }
      } else {
        if (smsModalInvoice?.status === 'Draft') {
          updateInvoiceStatus && updateInvoiceStatus(smsModalInvoice.id, 'Sent');
        }
        openNativeSmsApp(smsPhone, smsMessage);
        setSmsModalInvoice(null);
      }
    } catch (err) {
      console.error('Failed to send SMS:', err);
      showNotification?.('Gateway issue. Opening native messages app...', 'warning');
      openNativeSmsApp(smsPhone, smsMessage);
    } finally {
      setSendingSms(false);
    }
  };

  const openNativeSmsApp = (phone, text) => {
    const cleanPhone = phone ? phone.replace(/[^0-9]/g, '') : '';
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const separator = isIOS ? '&' : '?';
    const smsUrl = `sms:${cleanPhone}${separator}body=${encodeURIComponent(text)}`;
    window.location.href = smsUrl;
  };

  const handleExport = () => {
    const filteredInvoices = getFilteredInvoices();
    const exportData = filteredInvoices.map(inv => ({
      InvoiceNumber: inv.invoiceNumber,
      ConvertedFromQuote: (inv.quoteRef || inv.quotationNumber) ? `Quote #${inv.quoteRef || inv.quotationNumber}` : 'Direct',
      Client: getCustomerName(inv.customerId),
      Date: inv.date,
      DueDate: inv.dueDate,
      Amount: inv.amount,
      Status: inv.status,
      InstallmentPlan: inv.installmentPlan?.enabled ? `${inv.installmentPlan.count} Installments` : 'None'
    }));
    exportToCSV('Invoices_Export', exportData);
  };

  const getFilteredInvoices = () => {
    return invoices.filter(inv => {
      const gymName = getCustomerName(inv.customerId, inv).toLowerCase();
      const term = searchTerm.toLowerCase();
      const searchMatch = gymName.includes(term) ||
                          (inv.invoiceNumber || '').toLowerCase().includes(term) ||
                          (inv.quoteRef || '').toLowerCase().includes(term) ||
                          (inv.quotationNumber || '').toLowerCase().includes(term);
      const statusMatch = statusFilter === 'All'
        || (statusFilter === 'Installments' ? Boolean(inv.installmentPlan?.enabled) : inv.status === statusFilter);
      let dateMatch = true;
      if (dateFilter === 'Last30') {
        const d = new Date(inv.date || inv.issueDate || Date.now());
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        dateMatch = d >= thirtyDaysAgo;
      } else if (dateFilter === 'ThisYear') {
        const d = new Date(inv.date || inv.issueDate || Date.now());
        dateMatch = d.getFullYear() === new Date().getFullYear();
      }
      return searchMatch && statusMatch && dateMatch;
    }).sort((a, b) =>
      String(a.invoiceNumber || a.invoice_number || '').localeCompare(
        String(b.invoiceNumber || b.invoice_number || ''),
        undefined,
        { numeric: true, sensitivity: 'base' }
      )
    );
  };

  // Compute stats accurately (includes partial payments)
  const getInvAmt = (i) => Number(i.amount != null && !isNaN(i.amount) ? i.amount : (i.totalAmount != null && !isNaN(i.totalAmount) ? i.totalAmount : (i.items?.[0]?.amount || 0))) || 0;
  const getInvPaid = (i) => {
    if (i.status === 'Paid') return getInvAmt(i);
    return (payments || []).filter(p => String(p.documentId) === String(i.id)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  };
  const totalInvoiced = invoices.reduce((s, i) => s + getInvAmt(i), 0);
  const totalCollected = invoices.reduce((s, i) => s + Math.min(getInvAmt(i), getInvPaid(i)), 0);
  const totalOutstanding = invoices.reduce((s, i) => s + Math.max(0, getInvAmt(i) - getInvPaid(i)), 0);
  const installmentInvoices = invoices.filter(i => i.installmentPlan?.enabled).length;
  const overdueCount = invoices.filter(i => i.status === 'Overdue').length;

  return (
    <div style={{ position: 'relative', width: '100%', paddingBottom: '40px' }}>

      {/* ===== HERO HEADER ===== */}
      <div className="page-hero" style={{ position: 'relative', zIndex: 50 }}>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h1 className="h1 mb-1" style={{ color: 'var(--text-primary)', fontWeight: 800 }}>
              Invoice Ledger
            </h1>
            <p className="text-secondary" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: overdueCount > 0 ? 'var(--danger)' : 'var(--success)', boxShadow: `0 0 10px ${overdueCount > 0 ? 'var(--danger)' : 'var(--success)'}`, flexShrink: 0 }}></span>
              Billing &amp; Collections · Software Licenses · Client Invoices
              {overdueCount > 0 && (
                <span style={{ marginLeft: '4px', background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid rgba(244,63,94,0.3)', borderRadius: '8px', padding: '1px 8px', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <AlertCircle size={11} /> {overdueCount} Overdue
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <button 
              type="button"
              className="btn btn-secondary" 
              onClick={generateRecurringInvoices} 
              style={{ padding: '10px 18px', fontSize: '0.85rem', color: 'var(--accent-secondary)', border: '1px solid rgba(99, 102, 241, 0.3)', position: 'relative', zIndex: 2 }}
              title="Auto-generate monthly subscription invoices for active client accounts"
            >
              <CalendarDays size={16} />
              <span>Run Auto-Renewals</span>
            </button>
            <button 
              type="button"
              className="btn btn-secondary" 
              onClick={handleExport} 
              style={{ padding: '10px 18px', fontSize: '0.85rem', position: 'relative', zIndex: 2 }}
            >
              <Download size={16} />
              <span className="sm-hidden">Export CSV</span>
            </button>
            <button 
              type="button"
              className="btn btn-primary" 
              onClick={() => { setEditingInvoice(null); setShowModal(true); }} 
              style={{ padding: '10px 18px', fontSize: '0.85rem', position: 'relative', zIndex: 2 }}
            >
              <Plus size={16} /> Create Invoice
            </button>
          </div>
        </div>
      </div>

      {/* ===== KPI STAT CARDS ===== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="glass-panel hover-lift" style={{ padding: '20px', overflow: 'hidden', borderBottom: '3px solid var(--accent-secondary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>TOTAL INVOICED</div>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(99,102,241,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-secondary)', border: '1px solid rgba(99,102,241,0.2)' }}>
              <Receipt size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--accent-secondary)', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', lineHeight: 1 }}>LKR {totalInvoiced.toLocaleString()}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px', fontWeight: 600 }}>{invoices.length} Total Invoices</div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '20px', overflow: 'hidden', borderBottom: '3px solid var(--success)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>COLLECTED</div>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(34,197,94,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--success)', border: '1px solid rgba(34,197,94,0.2)' }}>
              <CheckCircle size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--success)', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', lineHeight: 1 }}>LKR {totalCollected.toLocaleString()}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px', fontWeight: 600 }}>Settled / Paid</div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '20px', overflow: 'hidden', borderBottom: '3px solid var(--warning)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>OUTSTANDING</div>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(245,158,11,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--warning)', border: '1px solid rgba(245,158,11,0.2)' }}>
              <Clock size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--warning)', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', lineHeight: 1 }}>LKR {totalOutstanding.toLocaleString()}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px', fontWeight: 600 }}>Unpaid &amp; Pending</div>
        </div>

        <div className="glass-panel hover-lift" style={{ padding: '20px', overflow: 'hidden', borderBottom: '3px solid var(--accent-primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em' }}>INSTALLMENT PLANS</div>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-primary)', border: '1px solid rgba(16,185,129,0.2)' }}>
              <CalendarDays size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--accent-primary)', fontFamily: 'var(--font-display)', letterSpacing: '-0.02em', lineHeight: 1 }}>{installmentInvoices}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px', fontWeight: 600 }}>Structured Payments</div>
        </div>
      </div>


      {/* ===== SEARCH & FILTER TOOLBAR ===== */}
      <div className="glass-panel flex flex-col md:flex-row gap-4 mb-6" style={{ padding: '16px 24px', alignItems: 'center' }}>
        <div className="search-box-wrapper">
          <Search size={18} style={{ position: 'absolute', left: '16px', top: '12px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search invoices by client name or invoice #..."
            style={{ paddingLeft: '48px', height: '42px', background: 'var(--subtle-bg)', width: '100%' }}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex gap-4 w-full md:w-auto">
          <CustomSelect
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: 'All', label: 'All Status' },
              { value: 'Draft', label: 'Draft' },
              { value: 'Sent', label: 'Sent' },
              { value: 'Partially Paid', label: 'Partially Paid' },
              { value: 'Paid', label: 'Paid' },
              { value: 'Overdue', label: 'Overdue' },
              { value: 'Installments', label: 'Installments' }
            ]}
            style={{ height: '42px', minWidth: '135px' }}
          />
          <CustomSelect
            value={dateFilter}
            onChange={(val) => setDateFilter(val)}
            options={[
              { value: 'All', label: 'All Time' },
              { value: 'Last30', label: 'Last 30 Days' },
              { value: 'ThisYear', label: 'This Year' }
            ]}
            style={{ height: '42px', minWidth: '135px' }}
          />
        </div>
      </div>

      {/* ===== INVOICE LIST ===== */}
      <div className="flex flex-col gap-4">
        {(() => {
          if (invoices.length === 0) {
            return (
              <div className="glass-panel flex flex-col items-center justify-center" style={{ padding: '80px 20px', textAlign: 'center' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'rgba(99, 102, 241, 0.12)', display: 'flex', alignItems: 'center', marginBottom: '24px', justifyContent: 'center' }}>
                  <Receipt size={36} style={{ color: 'var(--accent-primary)' }} />
                </div>
                <h3 className="h2" style={{ fontSize: '1.25rem', marginBottom: '8px' }}>No Invoices Yet</h3>
                <p className="text-secondary" style={{ fontSize: '0.95rem', maxWidth: '420px', marginBottom: '20px' }}>
                  Generate your first client invoice or convert an approved quotation to begin tracking receivables.
                </p>
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={() => { setEditingInvoice(null); setShowModal(true); }}
                  style={{ padding: '10px 22px', fontSize: '0.9rem' }}
                >
                  <Plus size={16} /> Create First Invoice
                </button>
              </div>
            );
          }
          const filteredInvoices = getFilteredInvoices();
          if (filteredInvoices.length === 0) {
            return (
              <div className="glass-panel flex flex-col items-center justify-center" style={{ padding: '80px 20px', textAlign: 'center' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'var(--subtle-bg)', display: 'flex', alignItems: 'center', marginBottom: '24px', justifyContent: 'center' }}>
                  <Search size={32} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
                </div>
                <h3 className="h2" style={{ fontSize: '1.2rem', marginBottom: '8px' }}>No Matching Invoices Found</h3>
                <p className="text-secondary" style={{ fontSize: '0.95rem' }}>No invoices match your current search query or filter criteria.</p>
              </div>
            );
          }
          return filteredInvoices.map(invoice => (
            <InvoiceCard
              key={invoice.id}
              invoice={invoice}
              customers={customers}
              payments={payments}
              updateInvoiceStatus={updateInvoiceStatus}
              onEdit={() => {
                const invoicePayments = payments.filter(p => p.documentId === invoice.id).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
                const isLocked = invoice.status === 'Sent' || 
                                 invoice.status === 'Partially Paid' || 
                                 invoice.status === 'Paid' || 
                                 invoice.status === 'Overdue' || 
                                 invoicePayments > 0 || 
                                 Boolean(invoice.sentAt) || 
                                 Boolean(invoice.reminderSent);
                if (isLocked) {
                  showNotification && showNotification(`Invoice #${invoice.invoiceNumber || 'Document'} has already been sent to customer and is locked from editing.`, 'warning');
                  return;
                }
                setEditingInvoice(invoice);
                setShowModal(true);
              }}
              onRecordPayment={() => navigate(`/payments?invoiceId=${encodeURIComponent(invoice.id)}&customerId=${encodeURIComponent(invoice.customerId || '')}`)}
              onViewInstallments={() => setViewingInstallmentInvoice(invoice)}
              onSendWhatsApp={() => handleSendWhatsApp(invoice)}
              onSendSms={() => handleOpenSmsModal(invoice)}
              onDownload={() => {
                const customer = customers.find(c => c.id === invoice.customerId) || {};
                const docData = { 
                  ...invoice, 
                  gymName: getCustomerName(invoice.customerId, invoice),
                  billingAddress: invoice.billingAddress || invoice.address || customer.address || '',
                  address: invoice.billingAddress || invoice.address || customer.address || '',
                  specialNotes: invoice.specialNotes || invoice.notes || ''
                };
                showNotification && showNotification(`Generating PDF for Invoice #${invoice.invoiceNumber || 'Document'}...`, 'info');
                generateDocumentPDF('Invoice', docData, invoice.items || []);
              }}
              onDelete={() => {
                const num = invoice.invoiceNumber || 'this invoice';
                confirmAction?.({
                  title: 'Delete Invoice',
                  message: `Are you sure you want to remove Invoice #${num}?`,
                  onConfirm: () => deleteInvoice && deleteInvoice(invoice.id)
                });
              }}
            />
          ));
        })()}
      </div>

      {showModal && (
        <InvoiceModal
          onClose={() => { setShowModal(false); setEditingInvoice(null); }}
          onSave={(data) => {
            if (editingInvoice) updateInvoice(editingInvoice.id, data);
            else addInvoice(data);
          }}
          customers={customers}
          inventory={inventory}
          initialData={editingInvoice}
        />
      )}

      {viewingInstallmentInvoice && (
        <InstallmentPlanDetailsModal
          invoice={viewingInstallmentInvoice}
          onClose={() => setViewingInstallmentInvoice(null)}
          payments={payments}
          getCustomerName={getCustomerName}
        />
      )}

      {/* ===== MODAL: SEND INVOICE LINK VIA SMS ===== */}
      {smsModalInvoice && typeof document !== 'undefined' && createPortal(
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, inset: 0,
          background: 'rgba(2, 6, 23, 0.88)', backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999999,
          padding: '12px', animation: 'backdropFade 0.15s ease-out'
        }}>
          <div className="glass-panel" style={{
            width: '100%', maxWidth: '520px', padding: 0, borderRadius: '22px',
            overflow: 'hidden', border: '1px solid var(--panel-border)',
            boxShadow: '0 25px 60px rgba(0,0,0,0.6)', background: 'var(--card-bg)'
          }}>
            <div style={{
              padding: '18px 22px', borderBottom: '1px solid var(--subtle-border)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              background: 'var(--subtle-bg)'
            }}>
              <div className="flex items-center gap-2">
                <div style={{
                  width: '36px', height: '36px', borderRadius: '10px',
                  background: 'rgba(99, 102, 241, 0.15)', color: 'var(--accent-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                  <Smartphone size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>Send Invoice via SMS</h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    #{smsModalInvoice.invoiceNumber} • {getCustomerName(smsModalInvoice.customerId, smsModalInvoice)}
                  </span>
                </div>
              </div>
              <button 
                className="btn btn-secondary btn-sm" 
                onClick={() => setSmsModalInvoice(null)}
                style={{ padding: '6px' }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '6px', color: 'var(--text-secondary)' }}>
                  Recipient Mobile Number
                </label>
                <input 
                  type="tel"
                  className="form-input"
                  placeholder="e.g. 0771234567 or +94771234567"
                  value={smsPhone}
                  onChange={(e) => setSmsPhone(e.target.value)}
                  style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  Sri Lanka mobile formats accepted: 07XXXXXXXX, +947XXXXXXXX, 947XXXXXXXX.
                </span>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    SMS Message (Includes Live Link)
                  </label>
                  <span style={{ 
                    fontSize: '0.72rem', 
                    fontWeight: 700, 
                    color: smsMessage.length > 160 ? '#f59e0b' : 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)'
                  }}>
                    {smsMessage.length} chars ({Math.ceil(smsMessage.length / 160) || 1} SMS)
                  </span>
                </div>
                <textarea 
                  className="form-input"
                  rows={4}
                  value={smsMessage}
                  onChange={(e) => setSmsMessage(e.target.value)}
                  style={{ fontSize: '0.85rem', lineHeight: '1.4', resize: 'vertical' }}
                />
              </div>

              <div style={{
                background: 'rgba(99, 102, 241, 0.08)',
                border: '1px solid rgba(99, 102, 241, 0.2)',
                borderRadius: '12px', padding: '12px 14px', fontSize: '0.78rem',
                color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px'
              }}>
                <div style={{ fontWeight: 700, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span>💡 Delivery Channels:</span>
                </div>
                <div>• <strong>Cloud SMS Gateway:</strong> Dispatches immediately via configured SMS provider ({smsConfig?.provider || 'Seynex Gateway'}).</div>
                <div>• <strong>Phone SMS App:</strong> 1-click opens your native Messages app on mobile or desktop (100% free using your carrier bundle).</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '6px' }}>
                <button 
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    openNativeSmsApp(smsPhone, smsMessage);
                    setSmsModalInvoice(null);
                  }}
                  style={{ height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 700 }}
                  title="Open native SMS messaging app"
                >
                  <Smartphone size={16} /> Open Phone App
                </button>

                <button 
                  type="button"
                  className="btn btn-primary"
                  disabled={sendingSms || !smsPhone.trim()}
                  onClick={handleSendGatewaySms}
                  style={{ height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 800 }}
                  title="Send via Cloud SMS Gateway"
                >
                  {sendingSms ? (
                    <>
                      <RefreshCw size={16} className="spin" /> Sending...
                    </>
                  ) : (
                    <>
                      <SendHorizontal size={16} /> Send Gateway SMS
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const InvoiceCard = ({ invoice, customers, payments = [], updateInvoiceStatus, onEdit, onRecordPayment, onViewInstallments, onSendWhatsApp, onSendSms, onDownload, onDelete }) => {
  const { verifyAndGetShareLink, activeBusinessId, showNotification, confirmAction } = useContext(StoreContext) || {};
  const bizParam = (invoice.businessId || activeBusinessId) ? `?biz=${encodeURIComponent(invoice.businessId || activeBusinessId)}` : '';
  const shareToken = invoice.shareToken || invoice.shareKey || invoice.id;
  const shareLink = `${window.location.origin}/share/invoice/${shareToken}${bizParam}`;
  const previewLink = `${shareLink}${bizParam ? '&' : '?'}preview=true`;
  const customer = customers.find(c => 
    (invoice.customerId && c.id === invoice.customerId) ||
    (invoice.customer_id && c.id === invoice.customer_id) ||
    (c.gymName && (invoice.prospectName || invoice.customerName) && c.gymName.trim().toLowerCase() === (invoice.prospectName || invoice.customerName).trim().toLowerCase()) ||
    (c.name && (invoice.prospectName || invoice.customerName) && c.name.trim().toLowerCase() === (invoice.prospectName || invoice.customerName).trim().toLowerCase()) ||
    (c.phone && invoice.prospectPhone && c.phone.trim() === invoice.prospectPhone.trim())
  ) || {};

  const displayAddress = invoice.billingAddress || invoice.address || customer.address || '';
  const invoiceAmount = Number(invoice.amount != null && !isNaN(invoice.amount) ? invoice.amount : (invoice.totalAmount != null && !isNaN(invoice.totalAmount) ? invoice.totalAmount : (invoice.items?.[0]?.amount || 0))) || 0;

  const historicalPayments = payments.filter(p => p.documentId === invoice.id).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const amountDue = Math.max(0, invoiceAmount - historicalPayments);

  const isPaid = invoice.status === 'Paid' || amountDue <= 0;
  const isOverdue = invoice.status === 'Overdue' || (new Date(invoice.dueDate) < new Date() && !isPaid);
  const isLocked = invoice.status === 'Sent' || 
                   invoice.status === 'Partially Paid' || 
                   isPaid || 
                   isOverdue || 
                   historicalPayments > 0 || 
                   Boolean(invoice.sentAt) || 
                   Boolean(invoice.reminderSent);

  let borderLeftColor = 'var(--panel-border)';
  if (isPaid) borderLeftColor = 'var(--success)';
  else if (isOverdue) borderLeftColor = 'var(--danger)';
  else if (invoice.status === 'Partially Paid') borderLeftColor = '#0284c7';
  else if (invoice.status === 'Sent') borderLeftColor = 'var(--warning)';

  const plan = invoice.installmentPlan;

  return (
    <div className="glass-panel hover-lift" style={{
      padding: '20px',
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      borderLeft: `4px solid ${borderLeftColor}`
    }}>
      <div className="flex items-start justify-between gap-3" style={{ flexWrap: 'wrap' }}>
        <div className="flex items-start gap-3" style={{ minWidth: 0, flex: '1 1 210px' }}>
          <div style={{
            width: '48px', height: '48px', borderRadius: '14px',
            background: isPaid ? 'rgba(34, 197, 94, 0.08)' : 'rgba(129, 140, 248, 0.08)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: `1px solid ${isPaid ? 'rgba(34, 197, 94, 0.2)' : 'rgba(129, 140, 248, 0.2)'}`, flexShrink: 0
          }}>
            <Receipt size={22} color={isPaid ? 'var(--success)' : 'var(--accent-primary)'} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '1.1rem', marginBottom: '2px', letterSpacing: '-0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {customer.gymName || customer.name || invoice.prospectName || invoice.customerName || 'Wholesale Client'}
            </div>
            <div className="flex items-center gap-2 flex-wrap" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              <span style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>#{invoice.invoiceNumber}</span>
              {(invoice.quoteRef || invoice.quotationNumber || invoice.acceptedFromQuote) && (
                <span className="badge" style={{ 
                  background: 'color-mix(in srgb, var(--accent) 14%, transparent)', 
                  color: 'var(--accent)', 
                  border: '1px solid color-mix(in srgb, var(--accent) 28%, transparent)', 
                  padding: '2px 8px', 
                  borderRadius: '6px', 
                  fontSize: '0.7rem', 
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  whiteSpace: 'nowrap'
                }}>
                  <FileText size={11} /> From #{invoice.quoteRef || invoice.quotationNumber || 'QT'}
                </span>
              )}
              <span style={{ opacity: 0.3 }}>•</span>
              <span className="sm-hidden">{customer.name || customer.phone || invoice.prospectPhone || 'Client Contact'}</span>
              <span className="sm-hidden" style={{ opacity: 0.3 }}>•</span>
              <span>Due {invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : 'N/A'}</span>
              {plan?.enabled && (
                <>
                  <span style={{ opacity: 0.3 }}>•</span>
                  <button
                    onClick={onViewInstallments}
                    style={{ background: 'rgba(99, 102, 241, 0.15)', color: 'var(--accent-primary)', border: '1px solid rgba(99, 102, 241, 0.3)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <CalendarDays size={13} /> {(() => {
                      const st = computeInstallmentStatus(invoice, payments);
                      return st.totalCount > 0 ? `${st.paidCount}/${st.totalCount} Paid` : `${plan.count} Installments`;
                    })()}
                  </button>
                </>
              )}
            </div>
            {displayAddress && (
              <div style={{ 
                fontSize: '0.74rem', 
                color: 'var(--text-primary)', 
                marginTop: '5px', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '6px',
                background: 'rgba(99, 102, 241, 0.08)',
                padding: '2px 8px',
                borderRadius: '6px',
                border: '1px solid rgba(99, 102, 241, 0.2)',
                width: 'fit-content',
                maxWidth: '100%'
              }}>
                <MapPin size={11} className="text-accent" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '340px', fontWeight: 600 }} title={displayAddress}>
                  {displayAddress}
                </span>
              </div>
            )}
            {(invoice.specialNotes || invoice.notes) && (
              <div style={{
                marginTop: '6px',
                fontSize: '0.73rem',
                fontWeight: 600,
                color: '#f59e0b',
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.28)',
                padding: '4px 8px',
                borderRadius: '6px',
                maxWidth: '100%',
                whiteSpace: 'pre-wrap'
              }}>
                Note: {invoice.specialNotes || invoice.notes}
              </div>
            )}
          </div>
        </div>

        <div style={{ flexShrink: 0 }}>
          <CustomSelect
            value={invoice.status}
            onChange={(val) => updateInvoiceStatus && updateInvoiceStatus(invoice.id, val)}
            options={[
              { value: 'Draft', label: 'Draft' },
              { value: 'Sent', label: 'Sent' },
              { value: 'Partially Paid', label: 'Partially Paid' },
              { value: 'Paid', label: 'Paid' },
              { value: 'Overdue', label: 'Overdue' },
              { value: 'Installments', label: 'Installments' }
            ]}
            size="sm"
            style={{ minWidth: '135px' }}
            triggerStyle={{
              height: '32px',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '4px 10px'
            }}
          />
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between items-start gap-4 pt-4 border-t border-panel">
        <div style={{ flexShrink: 0 }}>
          <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '4px', whiteSpace: 'nowrap' }}>Outstanding Balance</div>
          <div style={{ fontWeight: 850, color: 'var(--text-primary)', fontSize: '1.15rem', fontFamily: 'var(--font-display)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ color: 'var(--accent-primary)', fontSize: '0.8rem', marginRight: '4px' }}>LKR</span>
            {amountDue.toLocaleString()}
          </div>
          {historicalPayments > 0 && amountDue > 0 && (
            <div style={{ fontSize: '0.7rem', color: 'var(--success)', fontWeight: 600, marginTop: '2px' }}>
              Paid so far: LKR {historicalPayments.toLocaleString()}
            </div>
          )}
        </div>

        <div className="action-bar md:justify-end flex items-center gap-2 flex-wrap" style={{ flex: '1 1 auto', minWidth: 0 }}>
          {/* WhatsApp Button (Sends Invoice Link) */}
          <button 
            className="btn btn-sm"
            style={{ 
              background: '#25D366', color: '#ffffff', border: 'none', 
              height: '40px', padding: '0 12px', display: 'inline-flex', alignItems: 'center', 
              gap: '6px', fontWeight: 800, fontSize: '0.82rem', borderRadius: '10px'
            }}
            onClick={onSendWhatsApp}
            title="Send Invoice Link via WhatsApp"
          >
            <MessageSquare size={16} /> <span>WhatsApp</span>
          </button>

          {/* SMS Button (Gateway + Native Messages App) */}
          <button 
            className="btn btn-secondary" 
            style={{ width: '40px', height: '40px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} 
            onClick={() => {
              const label = customer.gymName || customer.name || invoice.prospectName || 'this client';
              const msg = `Send Invoice #${invoice.invoiceNumber} via SMS to ${label}?`;
              if (confirmAction) {
                confirmAction({
                  title: 'Send Invoice SMS',
                  message: msg,
                  confirmText: 'Send SMS',
                  variant: 'primary',
                  onConfirm: () => onSendSms && onSendSms()
                });
              } else if (window.confirm(msg)) {
                onSendSms && onSendSms();
              }
            }} 
            title="Send Invoice Link via SMS"
          >
            <Smartphone size={16} style={{ color: 'var(--accent-primary)' }} />
          </button>

          <a
            href={previewLink}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{ width: '40px', height: '40px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="View Shared Document"
          >
            <Eye size={16} className="text-accent" />
          </a>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '40px', height: '40px', padding: 0 }}
            onClick={async () => {
              let finalLink = shareLink;
              if (typeof verifyAndGetShareLink === 'function') {
                const res = await verifyAndGetShareLink('invoice', invoice);
                if (res && (res.shareUrl || res.link)) finalLink = res.shareUrl || res.link;
                if (res && res.success === false) return;
              }
              navigator.clipboard.writeText(finalLink);
              showNotification && showNotification('Public invoice share link copied to clipboard!', 'success');
            }}
            title="Share Link"
          >
            <LinkIcon size={16} />
          </button>
          {isLocked ? (
            <button 
              className="btn btn-secondary" 
              style={{ 
                width: '40px', height: '40px', padding: 0, 
                opacity: 0.6, cursor: 'not-allowed',
                background: 'rgba(255,255,255,0.03)',
                borderColor: 'rgba(255,255,255,0.08)' 
              }} 
              onClick={() => {
                showNotification && showNotification(`Invoice #${invoice.invoiceNumber} has already been sent to customer and is locked from editing.`, 'warning');
              }} 
              title="Locked: Invoice already sent / processed"
            >
              <Lock size={16} style={{ color: 'var(--text-muted)' }} />
            </button>
          ) : (
            <button className="btn btn-secondary" style={{ width: '40px', height: '40px', padding: 0 }} onClick={onEdit} title="Modify Record">
              <Edit2 size={16} />
            </button>
          )}
          <button className="btn btn-secondary" style={{ width: '40px', height: '40px', padding: 0 }} onClick={onDownload} title="Export PDF">
            <Download size={16} />
          </button>
          {onDelete && (
            <button 
              className="btn btn-secondary" 
              style={{ width: '40px', minWidth: '40px', height: '40px', padding: 0, flex: '0 0 40px', color: 'var(--danger)' }} 
              onClick={onDelete} 
              title="Delete Invoice"
            >
              <Trash2 size={16} />
            </button>
          )}
          {!isPaid && (
            <button
              className="btn btn-primary"
              style={{ height: '40px', padding: '0 14px', background: 'var(--accent)', border: 'none', flex: '1 1 160px', justifyContent: 'center' }}
              onClick={onRecordPayment}
            >
              <BadgeDollarSign size={16} /> <span style={{ fontSize: '0.8rem' }}>Record Payment</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const InstallmentPlanDetailsModal = ({ invoice, onClose, payments = [], getCustomerName }) => {
  // Lock body scroll while modal is active
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const plan = invoice?.installmentPlan;
  if (!plan) return null;

  const totalInvoiceAmount = invoice.amount || 0;
  const totalPaidSoFar = payments.filter(p => p.documentId === invoice.id).reduce((s, p) => s + p.amount, 0);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="app-modal-backdrop modal-overlay"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, inset: 0,
        zIndex: 999999, background: 'rgba(2, 6, 23, 0.88)', backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '12px'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="app-modal-dialog" style={{ maxWidth: '640px', width: '100%', maxHeight: 'min(92vh, calc(100dvh - 24px))', overflowY: 'auto' }}>
        <div className="modal-header-solid" style={{ background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12), transparent)' }}>
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>Customer Installment Plan</div>
            <h2 className="h2" style={{ margin: 0, fontSize: '1.3rem' }}>Invoice #{invoice.invoiceNumber} — {getCustomerName(invoice.customerId)}</h2>
          </div>
          <button className="btn btn-secondary" style={{ padding: '8px', flexShrink: 0 }} onClick={onClose}><X size={20} /></button>
        </div>

        <div className="modal-body-solid">
          <div className="grid grid-cols-3 gap-3 mb-6" style={{ background: 'var(--subtle-bg)', padding: '16px', borderRadius: '12px', textAlign: 'center', border: '1px solid var(--panel-border)' }}>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Total Amount</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px' }}>LKR {totalInvoiceAmount.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Paid So Far</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--success)', marginTop: '4px' }}>LKR {totalPaidSoFar.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Remaining</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--warning)', marginTop: '4px' }}>LKR {Math.max(0, totalInvoiceAmount - totalPaidSoFar).toLocaleString()}</div>
            </div>
          </div>
          <h3 className="h3" style={{ fontSize: '1rem', marginBottom: '12px' }}>Payment Schedule Breakdown ({plan.count} {plan.frequency} Payments)</h3>
        </div>
      </div>
    </div>,
    document.body
  );
};

const InvoiceModal = ({ onClose, onSave, customers, inventory, initialData }) => {
  const { smsConfig = {}, generateInstallmentSchedule, payments = [], showNotification, invoices = [] } = useContext(StoreContext) || {};
  const navigate = useNavigate();
  const isLocked = Boolean(
    initialData && (
      initialData.status === 'Sent' || 
      initialData.status === 'Partially Paid' || 
      initialData.status === 'Paid' || 
      initialData.status === 'Overdue' || 
      Boolean(initialData.sentAt) || 
      Boolean(initialData.reminderSent) ||
      payments.some(p => p.documentId === initialData.id && Number(p.amount) > 0)
    )
  );

  const initialDiscountItem = initialData?.items?.find(i => i.isDiscount);
  const initialDiscount = initialDiscountItem ? Math.abs(initialDiscountItem.price) : (initialData?.discount || 0);
  const initialItems = initialData?.items?.filter(i => !i.isDiscount) || [];

  const [taxRate, setTaxRate] = useState(Number(initialData?.taxRate ?? 0));

  const [formData, setFormData] = useState({
    invoiceNumber: initialData?.invoiceNumber || (() => {
      // Always scan existing invoices to avoid duplicates (never trust stale config value alone)
      return getNextSequentialInvoiceNumber(invoices, smsConfig).formattedNumber;
    })(),
    date: initialData?.date || new Date().toISOString().split('T')[0],
    dueDate: initialData?.dueDate || '',
    customerId: initialData?.customerId || (customers[0]?.id || ''),
    billingAddress: initialData?.billingAddress || initialData?.address || (customers.find(c => c.id === (initialData?.customerId || customers[0]?.id))?.address || ''),
    address: initialData?.address || initialData?.billingAddress || (customers.find(c => c.id === (initialData?.customerId || customers[0]?.id))?.address || ''),
    items: initialItems,
    discount: initialDiscount,
    amount: initialData?.amount || 0,
    notes: initialData?.notes || initialData?.specialNotes || '',
    specialNotes: initialData?.specialNotes || initialData?.notes || '',
    agreementTerms: initialData?.agreementTerms || ''
  });

  const [enableInstallments, setEnableInstallments] = useState(initialData?.installmentPlan?.enabled || false);
  const [installmentCount, setInstallmentCount] = useState(initialData?.installmentPlan?.count || 3);
  const [downPayment, setDownPayment] = useState(initialData?.installmentPlan?.downPayment || 0);
  const [installmentFrequency, setInstallmentFrequency] = useState(initialData?.installmentPlan?.frequency || 'Monthly');
  const [selectedInventoryId, setSelectedInventoryId] = useState('');

  const calculateSubtotal = (items) => items.reduce((sum, item) => sum + ((Number(item.price) || 0) * (Number(item.quantity) || 1)), 0);
  const calculateDiscount = (discount) => Number(discount || 0);
  const calculateTaxAmount = (items, discount, rate) => {
    const taxable = Math.max(0, calculateSubtotal(items) - calculateDiscount(discount));
    return Math.round(taxable * (Number(rate || 0) / 100));
  };
  const calculateNetTotal = (items, discount, rate) => {
    const taxable = Math.max(0, calculateSubtotal(items) - calculateDiscount(discount));
    return taxable + Math.round(taxable * (Number(rate || 0) / 100));
  };

  const handleAddItem = () => {
    if (!selectedInventoryId) return;
    const invItem = inventory.find(i => i.id === selectedInventoryId);
    if (!invItem) return;
    let newItems = [...formData.items];
    const existingIndex = newItems.findIndex(i => i.id === invItem.id);
    if (existingIndex >= 0) {
      newItems[existingIndex].quantity += 1;
    } else {
      const isOneTimeName = invItem.name && /(one[- ]?time|setup|install|perpetual)/i.test(invItem.name);
      const defaultCycle = invItem.billingCycle || ((invItem.type === 'Hardware' || isOneTimeName) ? 'One-Time' : 'Annual');
      newItems.push({ ...invItem, quantity: 1, billingCycle: defaultCycle });
    }
    setFormData({ ...formData, items: newItems });
    setSelectedInventoryId('');
  };

  const handleUpdateItemBillingCycle = (idx, newCycle) => {
    const newItems = formData.items.map((it, i) => i === idx ? { ...it, billingCycle: newCycle } : it);
    setFormData({ ...formData, items: newItems });
  };

  const handleUpdateItemPrice = (idx, newPrice) => {
    const parsed = newPrice === '' ? 0 : Number(newPrice);
    const newItems = formData.items.map((it, i) => i === idx ? { ...it, price: parsed } : it);
    setFormData({ ...formData, items: newItems });
  };

  const handleRemoveItem = (idx) => {
    const newItems = formData.items.filter((_, i) => i !== idx);
    setFormData({ ...formData, items: newItems });
  };

  // Lock body scroll while modal is active
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [initialDraftSnapshot] = useState(() => JSON.stringify({ formData, taxRate }));

  const handleAttemptClose = () => {
    const isDraftDirty = !isLocked && JSON.stringify({ formData, taxRate }) !== initialDraftSnapshot;
    if (isDraftDirty) {
      setShowDiscardConfirm(true);
    } else {
      onClose();
    }
  };

  const buildInvoicePayload = (overrideStatus) => {
    const subtotal = calculateSubtotal(formData.items);
    const discountVal = calculateDiscount(formData.discount);
    const taxAmountVal = calculateTaxAmount(formData.items, formData.discount, taxRate);
    const netTotal = calculateNetTotal(formData.items, formData.discount, taxRate);
    const finalItems = [...formData.items];
    if (discountVal > 0) {
      finalItems.push({ name: 'Discount', price: -discountVal, quantity: 1, isDiscount: true });
    }
    const finalPlan = (enableInstallments && generateInstallmentSchedule)
      ? generateInstallmentSchedule(netTotal, installmentCount, downPayment, formData.date, installmentFrequency)
      : null;

    return {
      ...formData,
      ...(overrideStatus ? { status: overrideStatus } : {}),
      subtotal,
      discount: discountVal,
      taxRate: Number(taxRate || 0),
      taxAmount: taxAmountVal,
      tax: taxAmountVal,
      amount: netTotal,
      items: finalItems,
      installmentPlan: finalPlan
    };
  };

  const handleSaveAsDraft = () => {
    onSave(buildInvoicePayload('Draft'));
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
    <div
      className="app-modal-backdrop modal-overlay"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, inset: 0,
        zIndex: 999999, background: 'rgba(2, 6, 23, 0.88)', backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '12px'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) handleAttemptClose(); }}
    >
      <div 
        className="app-modal-dialog glass-panel" 
        style={{ 
          maxWidth: '800px', 
          width: '100%', 
          maxHeight: 'min(92vh, calc(100dvh - 24px))', 
          display: 'flex', 
          flexDirection: 'column', 
          overflow: 'hidden', 
          borderRadius: '16px',
          background: 'var(--panel-bg)',
          border: '1px solid var(--panel-border)',
          boxShadow: '0 25px 65px -10px rgba(0, 0, 0, 0.45)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-solid" style={{ flexShrink: 0, padding: '16px 20px', borderBottom: '1px solid var(--panel-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h2 className="h2" style={{ margin: 0, fontSize: '1.4rem' }}>
              {isLocked ? 'View Invoice' : (initialData ? 'Update Invoice' : 'Draft New Invoice')}
            </h2>
            {isLocked && (
              <span style={{ 
                background: 'rgba(239, 68, 68, 0.12)', 
                color: '#ef4444', 
                padding: '4px 10px', 
                borderRadius: '20px', 
                fontSize: '0.72rem', 
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}>
                <Lock size={12} /> SENT & LOCKED
              </span>
            )}
          </div>
          <button className="btn btn-secondary" style={{ padding: '8px', flexShrink: 0 }} onClick={onClose}><X size={20} /></button>
        </div>

        {isLocked && (
          <div style={{
            margin: '16px 20px 0 20px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            color: '#ef4444',
            fontSize: '0.85rem',
            fontWeight: 700
          }}>
            <Lock size={16} />
            <span>This invoice has already been sent to customer or processed, and cannot be edited. It is displayed in read-only mode.</span>
          </div>
        )}

        <form onSubmit={(e) => {
          e.preventDefault();
          onSave(buildInvoicePayload());
          onClose();
        }} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px', paddingBottom: '50px' }}>

          {(formData.quoteRef || formData.quotationNumber) && (
            <div style={{
              padding: '10px 16px',
              background: 'rgba(99, 102, 241, 0.12)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: '#a5b4fc',
              fontSize: '0.84rem',
              fontWeight: 700,
              marginBottom: '20px'
            }}>
              <FileText size={16} />
              <span>Converted from Quotation Ref: <strong>#{formData.quoteRef || formData.quotationNumber}</strong></span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="form-group">
              <label className="form-label">Invoice Serial #</label>
              <input required type="text" className="form-input" style={{ height: '44px' }} value={formData.invoiceNumber} onChange={e => setFormData({ ...formData, invoiceNumber: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Client / Organization</label>
              <CustomSelect 
                value={formData.customerId} 
                onChange={val => {
                  const selectedCust = customers.find(c => c.id === val);
                  setFormData({ 
                    ...formData, 
                    customerId: val,
                    billingAddress: selectedCust?.address || formData.billingAddress || '',
                    address: selectedCust?.address || formData.address || ''
                  });
                }}
                placeholder="Select a Client"
                options={[
                  { value: '', label: 'Select a Client / Business' },
                  ...customers.map(c => ({ value: c.id, label: c.gymName || c.name || 'Unnamed Client' }))
                ]}
                style={{ height: '44px', width: '100%' }}
              />
            </div>
            <div className="form-group md:col-span-2">
              <label className="form-label flex items-center gap-1">
                <MapPin size={14} /> Client / Billing Address
              </label>
              <input 
                type="text" 
                className="form-input" 
                style={{ height: '44px' }} 
                placeholder="Street address, City, District / Postal Code" 
                value={formData.billingAddress || ''} 
                onChange={e => setFormData({ ...formData, billingAddress: e.target.value, address: e.target.value })} 
              />
            </div>
            <div className="form-group">
              <label className="form-label">Invoice Issue Date</label>
              <DatePicker value={formData.date} onChange={val => setFormData({ ...formData, date: val })} placeholder="Select issue date" style={{ width: '100%', height: '44px' }} />
            </div>
            <div className="form-group">
              <label className="form-label">Payment Due Date</label>
              <DatePicker value={formData.dueDate} onChange={val => setFormData({ ...formData, dueDate: val })} placeholder="Select due date" style={{ width: '100%', height: '44px' }} />
            </div>
          </div>

          <div style={{ marginTop: '28px', padding: '20px', background: 'var(--subtle-bg)', borderRadius: '14px', border: '1px solid var(--panel-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <label className="form-label" style={{ margin: 0 }}>Dynamic Line Items</label>
              {(() => {
                const targetCust = customers.find(c => c.id === formData.customerId);
                const hasCloudPush = targetCust && targetCust.cloudPushEnabled !== false && Boolean(targetCust.cloudPushAcc || (Array.isArray(targetCust.deviceSerials) && targetCust.deviceSerials.length > 0) || targetCust.deviceSerial);
                if (!hasCloudPush) return null;
                return (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => {
                      onClose();
                      navigate(`/cloud-push?customerId=${encodeURIComponent(formData.customerId || '')}`, { state: { customerId: formData.customerId } });
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem' }}
                    title="Calculate monthwise active users for cloud push service"
                  >
                    <Cloud size={13} style={{ color: 'var(--accent-primary)' }} />
                    <span>Calculate Cloud Push Fee</span>
                  </button>
                );
              })()}
            </div>
            <div className="flex gap-3 mb-4">
              <CustomSelect 
                value={selectedInventoryId} 
                onChange={val => setSelectedInventoryId(val)}
                placeholder="+ Browse inventory or software subscription..."
                options={[
                  { value: '', label: inventory.length === 0 ? '+ Catalog empty (add custom line below)' : '+ Browse inventory or software subscription...' },
                  ...inventory.map(inv => ({
                    value: inv.id,
                    label: `${inv.name} • LKR ${(inv.price || 0).toLocaleString()} ${inv.type === 'Hardware' ? `(In Stock: ${inv.stock || 0} units)` : '(Service/Software)'}`
                  }))
                ]}
                style={{ height: '44px', flex: 1 }}
              />
              <button type="button" className="btn btn-primary" style={{ height: '44px', width: '44px', padding: 0, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={handleAddItem}><PlusCircle size={20} /></button>
            </div>
            {formData.items.length > 0 && (
              <div className="table-container" style={{ marginTop: '12px', background: 'transparent' }}>
                <table style={{ fontSize: '0.85rem' }}>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Fee Type</th>
                      <th>Qty</th>
                      <th>LKR Unit</th>
                      <th style={{ textAlign: 'right' }}>Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.items.map((it, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: '4px',
                              background: (it.type === 'Hardware' || /(device|reader|lock|sensor|switch|power supply|battery|terminal|zkteco|biometric|face|hardware)/i.test(it.name || '')) ? 'rgba(14, 165, 233, 0.15)' : (it.type === 'Service' || /(install|service|training|support|setup)/i.test(it.name || '')) ? 'rgba(16, 185, 129, 0.15)' : 'rgba(168, 85, 247, 0.15)',
                              color: (it.type === 'Hardware' || /(device|reader|lock|sensor|switch|power supply|battery|terminal|zkteco|biometric|face|hardware)/i.test(it.name || '')) ? '#38bdf8' : (it.type === 'Service' || /(install|service|training|support|setup)/i.test(it.name || '')) ? '#34d399' : '#c084fc',
                              border: `1px solid ${(it.type === 'Hardware' || /(device|reader|lock|sensor|switch|power supply|battery|terminal|zkteco|biometric|face|hardware)/i.test(it.name || '')) ? 'rgba(14, 165, 233, 0.3)' : (it.type === 'Service' || /(install|service|training|support|setup)/i.test(it.name || '')) ? 'rgba(16, 185, 129, 0.3)' : 'rgba(168, 85, 247, 0.3)'}`,
                              flexShrink: 0
                            }}>
                              {(it.type === 'Hardware' || /(device|reader|lock|sensor|switch|power supply|battery|terminal|zkteco|biometric|face|hardware)/i.test(it.name || '')) ? 'Hardware' : (it.type === 'Service' || /(install|service|training|support|setup)/i.test(it.name || '')) ? 'Service' : 'Software'}
                            </span>
                            <span>{it.name}</span>
                          </div>
                        </td>
                        <td>
                          <CustomSelect
                            value={it.billingCycle || (it.type === 'Hardware' ? 'One-Time' : 'Annual')}
                            onChange={(val) => handleUpdateItemBillingCycle(idx, val)}
                            options={[
                              { value: 'Annual', label: 'Annual Fee' },
                              { value: 'One-Time', label: 'One-Time Fee' },
                              { value: 'Monthly', label: 'Monthly Fee' }
                            ]}
                            style={{ width: '130px', minWidth: '115px' }}
                            triggerStyle={{ height: '30px', fontSize: '0.78rem', padding: '2px 8px' }}
                            size="sm"
                          />
                        </td>
                        <td style={{ color: 'var(--text-muted)' }}>{it.quantity}</td>
                        <td style={{ color: 'var(--text-muted)' }}>
                          <input 
                            type="number" 
                            min="0"
                            step="any"
                            className="form-input" 
                            style={{ height: '32px', width: '110px', fontSize: '0.82rem', padding: '4px 8px' }} 
                            value={it.price !== undefined && it.price !== null ? it.price : ''} 
                            placeholder="0 (Free / Variable)"
                            onChange={(e) => handleUpdateItemPrice(idx, e.target.value)} 
                          />
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)' }}>{((Number(it.price) || 0) * (Number(it.quantity) || 1)).toLocaleString()}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="action-btn" style={{ color: 'var(--danger)', background: 'var(--danger-bg)', border: '1px solid rgba(244,63,94,0.2)' }} onClick={() => handleRemoveItem(idx)}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* DISCOUNT MODULE */}
          <div style={{ marginTop: '20px', padding: '18px 20px', background: 'rgba(245, 158, 11, 0.05)', borderRadius: '14px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
            <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Tag size={18} color="#f59e0b" />
                <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#f59e0b' }}>Special Discount &amp; Coupon Module</span>
              </div>
              <div className="flex items-center gap-2">
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Quick Presets:</span>
                {[
                  { label: '5%', calc: (sub) => Math.round(sub * 0.05) },
                  { label: '10%', calc: (sub) => Math.round(sub * 0.10) },
                  { label: '15%', calc: (sub) => Math.round(sub * 0.15) },
                  { label: 'LKR 5k', calc: () => 5000 },
                  { label: 'LKR 10k', calc: () => 10000 }
                ].map((preset, pIdx) => {
                  const sub = calculateSubtotal(formData.items);
                  const discountVal = preset.calc(sub);
                  return (
                    <button
                      key={pIdx}
                      type="button"
                      onClick={() => setFormData({ ...formData, discount: discountVal, amount: calculateNetTotal(formData.items, discountVal, taxRate) })}
                      style={{
                        background: Number(formData.discount) === discountVal ? '#f59e0b' : 'rgba(245, 158, 11, 0.15)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        color: Number(formData.discount) === discountVal ? '#ffffff' : '#f59e0b',
                        padding: '4px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer',
                        transition: 'all 0.18s ease'
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-between items-center flex-wrap gap-4">
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Gross Subtotal: <strong style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>LKR {calculateSubtotal(formData.items).toLocaleString()}</strong>
              </div>
              <div className="flex items-center gap-3">
                <label className="form-label mb-0" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Deduction (LKR):</label>
                <input
                  type="number"
                  className="form-input"
                  style={{ width: '160px', height: '40px', textAlign: 'right', fontWeight: 800, color: '#f59e0b' }}
                  value={formData.discount === 0 ? '' : formData.discount}
                  onChange={e => setFormData({ ...formData, discount: e.target.value })}
                  placeholder="0"
                />
              </div>
            </div>

            {/* Tax / VAT Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '12px', marginTop: '12px', borderTop: '1px solid rgba(245, 158, 11, 0.2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                <Receipt size={16} color="var(--accent-primary)" />
                <span>Tax / VAT Configuration:</span>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                {[0, 5, 8, 15, 18].map((rateVal) => (
                  <button
                    key={rateVal}
                    type="button"
                    onClick={() => setTaxRate(rateVal)}
                    style={{
                      height: '26px',
                      padding: '0 10px',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      border: 'none',
                      cursor: 'pointer',
                      background: Number(taxRate) === rateVal ? 'var(--accent-primary)' : 'rgba(99, 102, 241, 0.12)',
                      color: Number(taxRate) === rateVal ? '#ffffff' : 'var(--accent-primary)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {rateVal}%
                  </button>
                ))}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Custom %:</span>
                  <input 
                    type="number" 
                    min="0"
                    max="100"
                    step="0.1"
                    className="form-input" 
                    style={{ width: '70px', height: '30px', fontSize: '0.8rem', padding: '2px 8px', textAlign: 'right', fontWeight: 800, color: 'var(--accent-primary)' }} 
                    value={taxRate === 0 ? '' : taxRate} 
                    onChange={e => setTaxRate(e.target.value === '' ? 0 : Number(e.target.value))}
                    placeholder="0"
                  />
                </div>
              </div>
            </div>

            {/* 4-Tier Auditable Breakdown */}
            <div style={{
              padding: '12px 16px',
              background: 'rgba(0,0,0,0.2)',
              borderRadius: '10px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: '10px',
              border: '1px solid rgba(255,255,255,0.05)',
              marginTop: '12px'
            }}>
              <div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Gross Subtotal</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                  LKR {calculateSubtotal(formData.items).toLocaleString()}
                </div>
              </div>
              {calculateDiscount(formData.discount) > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Discount</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#f59e0b', whiteSpace: 'nowrap' }}>
                    - LKR {calculateDiscount(formData.discount).toLocaleString()}
                  </div>
                </div>
              )}
              {(calculateTaxAmount(formData.items, formData.discount, taxRate) > 0 || Number(taxRate) > 0) && (
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Tax / VAT ({taxRate}%)</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--accent-primary)', whiteSpace: 'nowrap' }}>
                    + LKR {calculateTaxAmount(formData.items, formData.discount, taxRate).toLocaleString()}
                  </div>
                </div>
              )}
              <div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Audited Net</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--success)', whiteSpace: 'nowrap', fontFamily: 'var(--font-display)' }}>
                  LKR {calculateNetTotal(formData.items, formData.discount, taxRate).toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4" style={{ marginTop: '16px', padding: '20px 24px', background: 'rgba(34, 197, 94, 0.06)', borderRadius: '14px', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
            <div className="flex items-center gap-3">
              <ShoppingBag size={22} color="var(--success)" />
              <span style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '0.04em' }}>NET TOTAL AMOUNT</span>
            </div>
            <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--success)', fontFamily: 'var(--font-display)', letterSpacing: '-0.03em' }}>
              LKR {calculateNetTotal(formData.items, formData.discount, taxRate).toLocaleString()}
            </div>
          </div>

          {/* INSTALLMENT PLAN */}
          <div style={{ marginTop: '20px', padding: '18px 20px', background: 'rgba(99, 102, 241, 0.06)', borderRadius: '14px', border: '1px solid rgba(99, 102, 241, 0.22)' }}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <CalendarDays size={20} color="var(--accent-primary)" />
                <span style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>Customer Payment Installment Plan</span>
              </div>
              <label className="flex items-center gap-2" style={{ cursor: 'pointer', fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                <input
                  type="checkbox"
                  checked={enableInstallments}
                  onChange={e => setEnableInstallments(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
                />
                Enable Installment Plan
              </label>
            </div>
            {enableInstallments && (
              <div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div className="form-group">
                    <label className="form-label">Upfront Down Payment (LKR)</label>
                    <input type="number" className="form-input" style={{ height: '42px' }} placeholder="0" value={downPayment === 0 ? '' : downPayment} onChange={e => setDownPayment(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label"># of Installments</label>
                    <CustomSelect 
                      value={installmentCount} 
                      onChange={val => setInstallmentCount(val)}
                      options={[
                        { value: '2', label: '2 Installments' },
                        { value: '3', label: '3 Installments' },
                        { value: '4', label: '4 Installments' },
                        { value: '6', label: '6 Installments' },
                        { value: '12', label: '12 Installments' }
                      ]}
                      style={{ height: '42px', width: '100%' }}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Frequency</label>
                    <CustomSelect 
                      value={installmentFrequency} 
                      onChange={val => setInstallmentFrequency(val)}
                      options={[
                        { value: 'Monthly', label: 'Monthly' },
                        { value: 'Weekly', label: 'Weekly' }
                      ]}
                      style={{ height: '42px', width: '100%' }}
                    />
                  </div>
                </div>
                {(() => {
                  const netTotal = calculateNetTotal(formData.items, formData.discount, taxRate);
                  if (!generateInstallmentSchedule) return null;
                  const planPreview = generateInstallmentSchedule(netTotal, installmentCount, downPayment, formData.date, installmentFrequency);
                  return (
                    <div style={{ background: 'var(--subtle-bg)', padding: '14px 16px', borderRadius: '12px', border: '1px solid var(--panel-border)' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Calculated Schedule Preview ({planPreview.installments.length} Payments)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '10px' }}>
                        {planPreview.installments.map((inst, idx) => (
                          <div key={idx} style={{ background: 'var(--bg-secondary)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--subtle-border)' }}>
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-primary)' }}>{inst.title}</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)', margin: '3px 0' }}>LKR {inst.amount.toLocaleString()}</div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Due: {new Date(inst.dueDate).toLocaleDateString()}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          <div style={{ marginTop: '20px' }}>
            <label className="form-label">Special Note <span style={{ fontWeight: 400, textTransform: 'none', color: 'var(--text-muted)' }}>(Optional)</span></label>
            <textarea
              className="form-input"
              style={{ minHeight: '72px', resize: 'vertical', width: '100%', padding: '12px' }}
              placeholder="e.g. Kindly pay 50% before December 31 for uninterrupted service."
              value={formData.notes || ''}
              onChange={e => setFormData({ ...formData, notes: e.target.value, specialNotes: e.target.value })}
            ></textarea>
          </div>

          <div style={{ marginTop: '18px' }}>
            <label className="form-label">Service Agreement &amp; Terms <span style={{ fontWeight: 400, textTransform: 'none', color: 'var(--text-muted)' }}>(Optional)</span></label>
            <textarea
              className="form-input"
              style={{ minHeight: '110px', resize: 'vertical', width: '100%', padding: '12px' }}
              placeholder="Enter payment terms, SLA, or conditions the client must agree to..."
              value={formData.agreementTerms}
              onChange={e => setFormData({ ...formData, agreementTerms: e.target.value })}
            ></textarea>
            <p className="text-muted" style={{ fontSize: '0.75rem', marginTop: '6px' }}>This agreement will be shown on the client portal and printed on the PDF.</p>
          </div>

          </div>
          
          {/* Sticky Modal Footer Actions */}
          <div 
            className="flex justify-end gap-3 p-4 border-t modal-footer-solid"
            style={{
              flexShrink: 0,
              background: 'var(--panel-bg)',
              borderColor: 'var(--panel-border)',
              paddingBottom: 'max(16px, env(safe-area-inset-bottom, 16px))'
            }}
          >
            <button type="button" className="btn btn-secondary" style={{ padding: '10px 22px', fontSize: '0.9rem' }} onClick={handleAttemptClose}>
              {isLocked ? 'Close' : 'Discard (Do Not Save)'}
            </button>
            {!isLocked && (
              <>
                <button type="button" className="btn btn-secondary" style={{ padding: '10px 20px', fontSize: '0.9rem' }} onClick={handleSaveAsDraft}>
                  Save as Draft
                </button>
                <button type="submit" className="btn btn-primary" style={{ padding: '10px 26px', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Plus size={18} strokeWidth={3} /> Create Invoice
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
    <DiscardDraftModal
      isOpen={showDiscardConfirm}
      title="Discard invoice draft?"
      message="You have unsaved changes in this invoice. Would you like to save it as a draft or discard it?"
      onKeepEditing={() => setShowDiscardConfirm(false)}
      onSaveDraft={() => {
        setShowDiscardConfirm(false);
        handleSaveAsDraft();
      }}
      onDiscard={() => {
        setShowDiscardConfirm(false);
        onClose();
      }}
    />
    </>,
    document.body
  );
};

export default Invoices;
