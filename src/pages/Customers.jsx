import React, { useContext, useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { 
  Search, Plus, Calendar, MessageSquareText, Edit2, Trash2, X, User, 
  StickyNote, Send, Clock, Cake, Download, Tag, Compass, History, 
  FileText, Receipt, CheckCircle, AlertTriangle, ArrowRight, ShieldCheck, Shield, 
  Phone, Mail, MapPin, DollarSign, Building, ExternalLink, Lock, Cloud, Cpu, Key
} from 'lucide-react';
import { StoreContext, getNextSequentialCustomerCode } from '../context/StoreContext';
import { exportToCSV } from '../utils/export';
import { generateCustomerStatementPDF } from '../utils/pdfGenerator';
import CustomSelect from '../components/CustomSelect';
import DatePicker from '../components/DatePicker';

const SEYNEX_CUSTOMER_TAGS = ['All', 'Enterprise Client', 'Corporate Client', 'Commercial Client', 'SME', 'Government / NGO'];
const LEAD_SOURCES = ['Direct Visit', 'Referral', 'Website', 'Social Media', 'Inbound Inquiry', 'Partner Network', 'Phone Call', 'Walk-in'];

const Customers = () => {
  const navigate = useNavigate();
  const { 
    customers = [], addCustomer, deleteCustomer, updateCustomer, 
    quotes = [], invoices = [], payments = [],
    sendDirectSMS, smsConfig = {}, showNotification, confirmAction, checkPlanLimit,
    activeBusinessId = 'biz_main'
  } = useContext(StoreContext) || {};

  const customerTags = SEYNEX_CUSTOMER_TAGS;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [tagFilter, setTagFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [activeNotesCustomer, setActiveNotesCustomer] = useState(null);
  const [timelineCustomer, setTimelineCustomer] = useState(null);

  const handleOpenAddModal = () => {
    if (checkPlanLimit) {
      const check = checkPlanLimit('maxCustomers');
      if (!check.allowed) {
        showNotification(check.message, 'warning');
        return;
      }
    }
    setEditingCustomer(null);
    setShowModal(true);
  };

  useEffect(() => {
    const isAnyModalOpen = showModal || !!activeNotesCustomer || !!timelineCustomer;
    if (isAnyModalOpen) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [showModal, activeNotesCustomer, timelineCustomer]);

  const visibleCustomers = useMemo(() => {
    return customers.filter(c => {
      if (!c) return false;
      if (c.businessId && c.businessId !== 'biz_main') return false;
      return true;
    });
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    return visibleCustomers.filter(c => {
      if (!c) return false;
      const searchStr = (searchTerm || '').toLowerCase();
      const nameMatch = (c.gymName || '').toLowerCase().includes(searchStr) ||
                        (c.name || '').toLowerCase().includes(searchStr) ||
                        (c.code || '').toLowerCase().includes(searchStr) ||
                        (c.phone || '').toLowerCase().includes(searchStr);
      
      const statusMatch = statusFilter === 'All' || c.status === statusFilter;
      
      const tagMatch = tagFilter === 'All' || 
                       (Array.isArray(c.tags) && c.tags.includes(tagFilter)) ||
                       c.tag === tagFilter;

      return nameMatch && statusMatch && tagMatch;
    });
  }, [visibleCustomers, searchTerm, statusFilter, tagFilter]);

  const handleExport = () => {
    const exportData = filteredCustomers.map((c, idx) => ({
      'Customer ID': c.code || `CUST-${String(idx + 1).padStart(3, '0')}`,
      'Company / Enterprise Name': c.gymName,
      'Contact Person': c.name,
      'Mobile Phone': c.phone,
      'Email': c.email,
      'Address': c.address,
      'Tax / VAT Number': c.taxNumber,
      'Tags': Array.isArray(c.tags) ? c.tags.join(', ') : (c.tag || ''),
      'Lead Source': c.leadSource || 'Walk-in',
      'Status': c.status,
      'Next Renewal Date': c.renewalDate || ''
    }));
    exportToCSV('Seynex_Enterprise_Clients_Export', exportData);
  };

  return (
    <div style={{ position: 'relative', width: '100%', paddingBottom: '40px' }}>
      <div className="page-hero">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h1 className="h1 mb-2">Enterprise Clients & Accounts</h1>
            <p className="text-secondary" style={{ fontSize: '1rem' }}>
              Create, track, and manage client profiles, 360 transaction timelines, and renewal schedules.
            </p>
          </div>
          <div className="btn-group flex gap-3" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
            <button
              className="btn btn-secondary"
              onClick={handleExport}
              title="Export CSV"
              style={{ whiteSpace: 'nowrap', height: '44px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            >
              <Download size={18} className="text-success" />
              <span className="sm-hidden" style={{ whiteSpace: 'nowrap' }}>Export CSV</span>
            </button>
            <button 
              type="button"
              className="btn btn-primary" 
              style={{ padding: '0 20px', height: '44px', position: 'relative', zIndex: 2, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '8px' }} 
              onClick={handleOpenAddModal}
            >
              <Plus size={18} /> New Client
            </button>
          </div>
        </div>
      </div>

      {/* Styled Search & Filter Toolbar */}
      <div className="glass-panel flex flex-col md:flex-row gap-4 mb-6" style={{ padding: '16px 24px', alignItems: 'center' }}>
        <div className="search-box-wrapper">
          <Search size={18} style={{ position: 'absolute', left: '16px', top: '12px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by company name, contact person, ID (CUST-XXXX), or phone..."
            style={{ paddingLeft: '48px', height: '42px', background: 'var(--subtle-bg)', width: '100%' }}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex gap-3 w-full md:w-auto flex-wrap">
          <CustomSelect 
            value={tagFilter}
            onChange={(val) => setTagFilter(val)}
            options={customerTags.map(t => ({ value: t, label: t === 'All' ? 'All Categories' : `Tag: ${t}` }))}
            style={{ height: '42px', minWidth: '150px' }}
          />
          <CustomSelect 
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: 'All', label: 'All Status' },
              { value: 'Active', label: 'Active' },
              { value: 'Inactive', label: 'Inactive' }
            ]}
            style={{ height: '42px', minWidth: '130px' }}
          />
        </div>
      </div>

      {/* Customers List Grid */}
      <div className="customers-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredCustomers.length === 0 ? (
          <div className="lg:col-span-3 glass-panel flex flex-col items-center justify-center" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <User size={48} color="var(--text-muted)" style={{ opacity: 0.4, marginBottom: '16px' }} />
            <h3 className="h3" style={{ marginBottom: '8px' }}>{customers.length === 0 ? 'No Clients Registered Yet' : 'No Clients Found'}</h3>
            <p className="text-secondary" style={{ maxWidth: '400px' }}>
              {customers.length === 0 ? 'Start registering client organizations to generate quotations, invoices, and manage biometric access.' : 'Try adjusting your search query, status, or tag filter.'}
            </p>
            {customers.length === 0 && (
              <button 
                type="button" 
                className="btn btn-primary" 
                style={{ marginTop: '16px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                onClick={handleOpenAddModal}
              >
                <Plus size={18} /> New Client
              </button>
            )}
          </div>
        ) : (
          filteredCustomers.map((customer, idx) => {
            const custInvoices = invoices.filter(i => i.customerId === customer.id || i.prospectName === customer.gymName);
            const custQuotes = quotes.filter(q => (q.prospectName && q.prospectName === customer.gymName) || (q.prospectPhone && q.prospectPhone === customer.phone));
            const custPayments = payments.filter(p => p.customerId === customer.id || custInvoices.some(i => i.id === p.documentId));
            
            const totalInvoiced = custInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0);
            const totalPaid = custPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
            const outstanding = Math.max(0, totalInvoiced - totalPaid);

            const displayCode = customer.code || `CUST-${String(idx + 1).padStart(3, '0')}`;

            return (
              <div 
                key={customer.id} 
                className="glass-panel hover-lift customer-card" 
                style={{ 
                  display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                  padding: '22px 20px', position: 'relative', borderLeft: `4px solid ${customer.status === 'Active' ? 'var(--success)' : 'var(--panel-border)'}`
                }}
              >
                <div>
                  {/* Top Customer Code & Status */}
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-2">
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--accent-primary)', background: 'rgba(99, 102, 241, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>
                        {displayCode}
                      </span>
                      {customer.leadSource && (
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <Compass size={11} /> {customer.leadSource}
                        </span>
                      )}
                    </div>
                    <span className={`badge ${customer.status === 'Active' ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: '0.68rem' }}>
                      {customer.status || 'Active'}
                    </span>
                  </div>

                  {/* Customer Company & Name */}
                  <h3 className="h3" style={{ fontSize: '1.2rem', marginBottom: '4px', wordBreak: 'break-word' }}>
                    {customer.gymName || 'Unnamed Business'}
                  </h3>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                    Contact: <strong style={{ color: 'var(--text-primary)' }}>{customer.name || 'N/A'}</strong>
                  </div>

                  {/* Tags */}
                  <div className="flex gap-1 flex-wrap mb-4">
                    {Array.isArray(customer.tags) && customer.tags.length > 0 ? (
                      customer.tags.map((t, idx) => (
                        <span key={idx} style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'var(--subtle-bg)', color: 'var(--text-secondary)', border: '1px solid var(--panel-border)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Tag size={10} /> {t}
                        </span>
                      ))
                    ) : customer.tag ? (
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'var(--subtle-bg)', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Tag size={10} /> {customer.tag}
                      </span>
                    ) : null}
                  </div>

                  {/* Financial Stats Summary */}
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--subtle-bg)', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800 }}>Total Invoiced</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        LKR {totalInvoiced.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800 }}>Outstanding</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 800, color: outstanding > 0 ? 'var(--danger)' : 'var(--success)' }}>
                        LKR {outstanding.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Quick Contact Info */}
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px' }}>
                    <div style={{
                      fontSize: '0.74rem',
                      color: customer.address ? 'var(--text-primary)' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: customer.address ? 'rgba(99, 102, 241, 0.08)' : 'rgba(255, 255, 255, 0.03)',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: `1px solid ${customer.address ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255, 255, 255, 0.05)'}`,
                      width: 'fit-content',
                      maxWidth: '100%'
                    }}>
                      <MapPin size={12} className={customer.address ? "text-accent" : "text-muted"} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={customer.address || 'Address: None recorded'}>
                        {customer.address ? customer.address : 'Address: None recorded'}
                      </span>
                    </div>
                    {customer.phone && <div className="flex items-center gap-2"><Phone size={12} /> {customer.phone}</div>}
                    {customer.email && <div className="flex items-center gap-2"><Mail size={12} /> {customer.email}</div>}
                    {/* Subscription / Cloud Fee Badge */}
                    <div style={{ marginTop: '4px' }}>
                      {(() => {
                        const bType = customer.billingType || (customer.renewalFrequency === 'One Time' || customer.renewalFrequency === 'None' || (!customer.annualFee && !customer.renewalDate) ? 'One-Time' : (customer.ratePerUserMonth && !customer.annualFee ? 'Monthly' : 'Annual'));
                        if (bType === 'One-Time' || bType === 'None' || (!customer.annualFee && customer.annualFee !== 0 && !customer.renewalDate)) {
                          return (
                            <div className="flex items-center gap-2" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 600 }}>
                              <ShieldCheck size={13} style={{ color: '#94a3b8' }} />
                              <span>One-Time Purchase (No Annual Cloud Fee)</span>
                            </div>
                          );
                        }
                        if (bType === 'Monthly') {
                          return (
                            <div className="flex items-center gap-2" style={{ color: '#38bdf8', fontSize: '0.75rem', fontWeight: 700 }}>
                              <Clock size={13} />
                              <span>Monthly Active-User Billing (LKR {customer.ratePerUserMonth || 100}/user)</span>
                            </div>
                          );
                        }
                        return (
                          <div className="flex items-center gap-2" style={{ color: 'var(--accent-primary)', fontSize: '0.75rem', fontWeight: 700 }}>
                            <Clock size={13} />
                            <span>Annual Cloud: LKR {(Number(customer.annualFee) || 0).toLocaleString()}/yr {customer.renewalDate ? `· Renews ${new Date(customer.renewalDate).toLocaleDateString()}` : ''}</span>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Cloud Push Service Subscription Badge */}
                    <div style={{ marginTop: '6px' }}>
                      {customer.cloudPushEnabled !== false && (customer.cloudPushAcc || (customer.deviceSerials && customer.deviceSerials.length > 0)) ? (
                        <span className="badge" style={{ fontSize: '0.72rem', background: 'rgba(99, 102, 241, 0.12)', color: 'var(--accent, #6366f1)', border: '1px solid rgba(99, 102, 241, 0.25)', display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '2px 8px', borderRadius: '6px' }}>
                          <Cloud size={11} /> Cloud Push Active ({customer.deviceSerials?.length || (customer.deviceSerial ? 1 : 0)} Dev · Acc #{customer.cloudPushAcc || '—'})
                        </span>
                      ) : (
                        <span className="badge badge-secondary" style={{ fontSize: '0.7rem', opacity: 0.65, display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 7px', borderRadius: '6px' }}>
                          <Shield size={10} /> Standard Client (No Cloud Push)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="customer-card-actions pt-3 border-t border-panel flex items-center justify-between gap-2">
                  <button 
                    type="button"
                    className="btn btn-secondary action-history-btn" 
                    style={{ flex: 1, minWidth: '95px', height: '38px', fontSize: '0.8rem', fontWeight: 700, gap: '6px', padding: '0 10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}
                    onClick={() => setTimelineCustomer(customer)}
                    title="View 360 History and Transaction Timeline"
                  >
                    <History size={16} style={{ flexShrink: 0, color: 'var(--accent-primary)' }} />
                    <span style={{ whiteSpace: 'nowrap' }}>360 View</span>
                  </button>

                  <button 
                    type="button"
                    className="btn-icon btn-secondary" 
                    style={{ width: '38px', height: '38px', minWidth: '38px', minHeight: '38px', padding: 0, position: 'relative', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} 
                    onClick={() => setActiveNotesCustomer(customer)}
                    title="Internal Staff Notes"
                  >
                    <StickyNote size={17} style={{ color: 'var(--warning)', flexShrink: 0 }} />
                    {customer.notes?.length > 0 && (
                      <span style={{ position: 'absolute', top: '-4px', right: '-4px', background: 'var(--warning)', color: '#000', fontSize: '9px', fontWeight: 900, borderRadius: '50%', width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {customer.notes.length}
                      </span>
                    )}
                  </button>

                  <button 
                    type="button"
                    className="btn-icon btn-secondary" 
                    style={{ width: '38px', height: '38px', minWidth: '38px', minHeight: '38px', padding: 0, color: 'var(--accent-primary)', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} 
                    onClick={() => navigate('/cloud-push', { state: { customerId: customer.id } })}
                    title="Cloud Push & Active Users Statement"
                  >
                    <Cloud size={17} style={{ flexShrink: 0 }} />
                  </button>

                  <button 
                    type="button"
                    className="btn-icon btn-secondary" 
                    style={{ width: '38px', height: '38px', minWidth: '38px', minHeight: '38px', padding: 0, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} 
                    onClick={() => { setEditingCustomer(customer); setShowModal(true); }}
                    title="Edit Customer"
                  >
                    <Edit2 size={17} style={{ flexShrink: 0 }} />
                  </button>

                  <button 
                    type="button"
                    className="btn-icon btn-secondary" 
                    style={{ width: '38px', height: '38px', minWidth: '38px', minHeight: '38px', padding: 0, color: 'var(--danger)', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} 
                    onClick={() => {
                      confirmAction({
                        title: 'Delete Customer Record',
                        message: `Are you sure you want to delete "${customer.gymName}"? All related quotations and invoices will remain intact.`,
                        onConfirm: () => deleteCustomer(customer.id)
                      });
                    }}
                    title="Delete Customer"
                  >
                    <Trash2 size={17} style={{ flexShrink: 0 }} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ADD / EDIT CUSTOMER MODAL */}
      {showModal && (
        <CustomerModal 
          onClose={() => { setShowModal(false); setEditingCustomer(null); }}
          onSave={(data) => {
            const payload = { ...data, businessId: activeBusinessId || 'biz_main' };
            if (editingCustomer) updateCustomer(editingCustomer.id, payload);
            else addCustomer(payload);
          }}
          initialData={editingCustomer}
          nextCustomerCode={getNextSequentialCustomerCode(customers)}
          customerTags={customerTags}
        />
      )}

      {/* INTERNAL STAFF NOTES MODAL */}
      {activeNotesCustomer && (
        <NotesModal 
          customer={activeNotesCustomer} 
          onClose={() => setActiveNotesCustomer(null)} 
        />
      )}

      {/* 360 TRANSACTION HISTORY & VERTICAL TIMELINE MODAL */}
      {timelineCustomer && (
        <Customer360Modal 
          customer={timelineCustomer}
          quotes={quotes}
          invoices={invoices}
          payments={payments}
          onClose={() => setTimelineCustomer(null)}
          onStatementPDF={() => {
            const custInvoices = invoices.filter(i => i.customerId === timelineCustomer.id || i.prospectName === timelineCustomer.gymName);
            const custPayments = payments.filter(p => p.customerId === timelineCustomer.id || custInvoices.some(i => i.id === p.documentId));
            generateCustomerStatementPDF(timelineCustomer, custInvoices, custPayments);
          }}
        />
      )}
    </div>
  );
};

const SALUTATION_OPTIONS = [
  { value: 'Mr.', label: 'Mr.' },
  { value: 'Miss', label: 'Miss' },
  { value: 'Mrs.', label: 'Mrs.' },
  { value: 'Ms.', label: 'Ms.' },
  { value: 'Dr.', label: 'Dr.' },
  { value: 'Rev.', label: 'Rev.' }
];

const parseSalutationAndName = (rawName = '', defaultSalutation = 'Mr.') => {
  if (!rawName) return { salutation: defaultSalutation, cleanName: '' };
  const trimmed = rawName.trim();
  const match = trimmed.match(/^(Mr\.|Miss|Mrs\.|Ms\.|Dr\.|Rev\.)\s*(.*)$/i);
  if (match) {
    const matchedPrefix = match[1].toLowerCase();
    const found = SALUTATION_OPTIONS.find(opt => opt.value.toLowerCase() === matchedPrefix);
    return { salutation: found ? found.value : defaultSalutation, cleanName: match[2].trim() };
  }
  return { salutation: defaultSalutation, cleanName: trimmed };
};

// ADD / EDIT CUSTOMER MODAL COMPONENT
const CustomerModal = ({ onClose, onSave, initialData, nextCustomerCode, customerTags = [] }) => {
  const { showNotification } = useContext(StoreContext) || {};
  const defaultTag = 'Enterprise Client';
  const parsedContact = parseSalutationAndName(initialData?.name || '', initialData?.salutation || 'Mr.');
  const initialBillingType = initialData?.billingType 
    || (initialData?.renewalFrequency === 'One Time' || initialData?.renewalFrequency === 'None' || (initialData && !initialData.annualFee && !initialData.renewalDate) ? 'One-Time' 
    : (initialData?.ratePerUserMonth && !initialData?.annualFee ? 'Monthly' : 'Annual'));

  const [formData, setFormData] = useState({
    code: initialData?.code || nextCustomerCode || 'CUST-001',
    gymName: initialData?.gymName || '',
    salutation: parsedContact.salutation,
    name: parsedContact.cleanName,
    phone: initialData?.phone || '',
    email: initialData?.email || '',
    address: initialData?.address || '',
    taxNumber: initialData?.taxNumber || '',
    status: initialData?.status || 'Active',
    tags: Array.isArray(initialData?.tags) ? initialData.tags : (initialData?.tag ? [initialData.tag] : [defaultTag]),
    leadSource: initialData?.leadSource || 'Referral',
    billingType: initialBillingType,
    renewalFrequency: initialData?.renewalFrequency || (initialBillingType === 'Annual' ? 'Annual' : (initialBillingType === 'Monthly' ? 'Monthly' : 'One Time')),
    annualFee: initialBillingType === 'One-Time' || initialBillingType === 'None' ? 0 : (initialData?.annualFee ?? 450000),
    renewalDate: initialBillingType === 'One-Time' || initialBillingType === 'None' ? '' : (initialData?.renewalDate || new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0]),
    cloudPushEnabled: initialData 
      ? (initialData.cloudPushEnabled !== undefined ? Boolean(initialData.cloudPushEnabled) : Boolean(initialData.cloudPushAcc || initialData.deviceSerial || (initialData.deviceSerials && initialData.deviceSerials.length > 0)))
      : false,
    cloudPushAcc: initialData?.cloudPushAcc || '',
    deviceSerial: initialData?.deviceSerial || '',
    deviceSerials: Array.isArray(initialData?.deviceSerials) ? initialData.deviceSerials : (
      initialData?.deviceSerial ? [{ id: 'dev-1', sn: initialData.deviceSerial, role: 'IN', label: 'Entrance Turnstile (IN)' }] : []
    ),
    cloudPushApiKey: initialData?.cloudPushApiKey || '',
    ratePerUserMonth: initialData?.ratePerUserMonth ?? 100
  });

  const [newCustDeviceSn, setNewCustDeviceSn] = useState('');
  const [newCustDeviceRole, setNewCustDeviceRole] = useState('IN');
  const [newCustDeviceLabel, setNewCustDeviceLabel] = useState('');
  const [railwayGyms, setRailwayGyms] = useState([]);
  const [selectedRailwayGymId, setSelectedRailwayGymId] = useState(initialData?.railwayGymId ? String(initialData.railwayGymId) : '');

  useEffect(() => {
    fetch('/api/gym-stats')
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.gyms)) setRailwayGyms(d.gyms);
      })
      .catch(() => {});
  }, []);

  const handleSelectRailwayGym = (gymIdStr) => {
    setSelectedRailwayGymId(gymIdStr);
    const gym = railwayGyms.find((g) => String(g.gymId) === String(gymIdStr));
    if (!gym) return;
    const primarySn = gym.terminalSerial || gym.terminals?.[0]?.serial || '';
    const mappedTerminals = (gym.terminals && gym.terminals.length > 0)
      ? gym.terminals.map((t, idx) => ({
          id: t.terminalId || `dev-${idx + 1}`,
          sn: t.serial || primarySn,
          role: idx === 0 ? 'IN' : 'OUT',
          label: t.name || `Terminal ${idx + 1}`,
        }))
      : (primarySn ? [{ id: 'dev-1', sn: primarySn, role: 'IN', label: 'Primary Terminal' }] : []);

    setFormData((prev) => ({
      ...prev,
      name: prev.name || gym.name || '',
      phone: prev.phone || gym.phone || '',
      cloudPushEnabled: true,
      deviceSerial: primarySn,
      deviceSerials: mappedTerminals,
      cloudPushApiKey: gym.smsApiKey || prev.cloudPushApiKey || '',
      railwayGymId: gym.gymId,
      railwaySubdomain: gym.subdomain,
    }));
  };

  const addCustDevice = () => {
    const sn = (newCustDeviceSn || '').trim().toUpperCase();
    if (!sn) return;
    const currentList = Array.isArray(formData.deviceSerials) ? [...formData.deviceSerials] : [];
    if (currentList.some(d => d.sn === sn)) return;
    const newDev = {
      id: `dev-${Date.now()}`,
      sn,
      role: newCustDeviceRole,
      label: newCustDeviceLabel.trim() || (newCustDeviceRole === 'IN' ? 'Entrance Turnstile (IN)' : newCustDeviceRole === 'OUT' ? 'Exit Turnstile (OUT)' : 'Turnstile')
    };
    const updated = [...currentList, newDev];
    setFormData({
      ...formData,
      deviceSerials: updated,
      deviceSerial: updated[0]?.sn || ''
    });
    setNewCustDeviceSn('');
    setNewCustDeviceLabel('');
  };

  const removeCustDevice = (targetSn) => {
    const currentList = Array.isArray(formData.deviceSerials) ? [...formData.deviceSerials] : [];
    const updated = currentList.filter(d => d.sn !== targetSn);
    setFormData({
      ...formData,
      deviceSerials: updated,
      deviceSerial: updated[0]?.sn || ''
    });
  };

  // Lock body scroll while modal is active
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const toggleTag = (tag) => {
    const current = formData.tags || [];
    if (current.includes(tag)) {
      setFormData({ ...formData, tags: current.filter(t => t !== tag) });
    } else {
      setFormData({ ...formData, tags: [...current, tag] });
    }
  };

  const handleSubmit = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanGymName = (formData.gymName || '').trim();
    if (!cleanGymName) {
      if (typeof showNotification === 'function') showNotification('Customer / Company name is required.', 'warning');
      return;
    }

    const cleanContact = (formData.name || '').trim();
    if (!cleanContact) {
      if (typeof showNotification === 'function') showNotification('Contact person name is required.', 'warning');
      return;
    }

    const cleanPhone = (formData.phone || '').trim();
    if (!cleanPhone) {
      if (typeof showNotification === 'function') showNotification('Mobile number (07X-XXXXXXX) is required.', 'warning');
      return;
    }

    const formattedName = cleanContact 
      ? `${formData.salutation || 'Mr.'} ${cleanContact}` 
      : '';

    try {
      const isAnnual = formData.billingType === 'Annual';
      const isOneTime = formData.billingType === 'One-Time' || formData.billingType === 'None';
      onSave({
        ...formData,
        gymName: cleanGymName,
        salutation: formData.salutation || 'Mr.',
        name: formattedName,
        phone: cleanPhone,
        email: (formData.email || '').trim(),
        address: (formData.address || '').trim(),
        taxNumber: (formData.taxNumber || '').trim(),
        billingType: formData.billingType || (isOneTime ? 'One-Time' : 'Annual'),
        renewalFrequency: isAnnual ? 'Annual' : (formData.billingType === 'Monthly' ? 'Monthly' : 'One Time'),
        annualFee: isOneTime ? 0 : (Number(formData.annualFee) || 0),
        renewalDate: isOneTime ? '' : (formData.renewalDate || ''),
        cloudPushEnabled: Boolean(formData.cloudPushEnabled),
        cloudPushAcc: formData.cloudPushEnabled ? (formData.cloudPushAcc || '').trim() : '',
        deviceSerial: formData.cloudPushEnabled ? (formData.deviceSerial || '').trim() : '',
        deviceSerials: formData.cloudPushEnabled ? (Array.isArray(formData.deviceSerials) ? formData.deviceSerials : []) : [],
        cloudPushApiKey: formData.cloudPushEnabled ? (formData.cloudPushApiKey || '').trim() : '',
        ratePerUserMonth: formData.cloudPushEnabled ? (Number(formData.ratePerUserMonth) || 100) : 100
      });
      onClose();
    } catch (err) {
      console.error('[CustomerModal Submit Error]:', err);
      if (typeof showNotification === 'function') showNotification(`Failed to save: ${err.message}`, 'error');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div 
      className="modal-overlay app-modal-backdrop"
      style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        padding: '16px'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div 
        className="glass-panel app-modal-dialog" 
        style={{ 
          width: 'min(700px, calc(100vw - 24px))', 
          maxWidth: '700px', 
          maxHeight: 'min(92vh, calc(100dvh - 24px))', 
          display: 'flex', 
          flexDirection: 'column', 
          padding: 0, 
          overflow: 'hidden',
          borderRadius: 'var(--radius, 16px)',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          boxShadow: '0 25px 65px -10px rgba(0, 0, 0, 0.5)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div className="modal-header modal-header-solid" style={{ flexShrink: 0, padding: '18px 24px', borderBottom: '1px solid var(--border)' }}>
          <div className="flex justify-between items-center w-full">
            <div>
              <h2 className="h2" style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {initialData ? 'Edit Enterprise Client' : 'Create New Enterprise Client'}
              </h2>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Complete corporate details, contact person, and billing profile.
              </p>
            </div>
            <button type="button" className="btn btn-secondary" style={{ padding: '8px', borderRadius: '10px' }} onClick={onClose}><X size={20} /></button>
          </div>
        </div>

        {/* Scrollable Form Body with Pinned Actions */}
        <form 
          onSubmit={handleSubmit} 
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
        >
          <div className="modal-body" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '22px 24px' }}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 w-full">
              <div className="form-group">
                <label className="form-label">
                  <span>Client ID / Code</span>
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600 }}>
                    <Lock size={10} /> Auto-generated (Locked)
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={formData.code} 
                    readOnly 
                    disabled
                    style={{ 
                      height: '44px',
                      background: 'rgba(255, 255, 255, 0.05)', 
                      borderColor: 'rgba(148, 163, 184, 0.2)', 
                      color: 'var(--accent-primary)', 
                      fontWeight: 800, 
                      cursor: 'not-allowed',
                      letterSpacing: '0.5px'
                    }} 
                  />
                  <Lock size={13} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5, color: 'var(--text-muted)' }} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Status</label>
                <CustomSelect 
                  value={formData.status} 
                  onChange={val => setFormData({...formData, status: val})}
                  options={[{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]}
                  style={{ height: '44px', width: '100%' }}
                />
              </div>

              <div className="form-group md:col-span-2">
                <label className="form-label">Customer / Company Name *</label>
                <input 
                  required 
                  type="text" 
                  className="form-input" 
                  style={{ height: '44px' }}
                  placeholder="e.g. Apex Global Technologies (Pvt) Ltd" 
                  value={formData.gymName} 
                  onChange={e => setFormData({...formData, gymName: e.target.value})} 
                />
              </div>

              <div className="form-group">
                <label className="form-label">Contact Person Name *</label>
                <div style={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: '10px', width: '100%', alignItems: 'center' }}>
                  <CustomSelect
                    value={formData.salutation || 'Mr.'}
                    onChange={val => setFormData({ ...formData, salutation: val })}
                    options={SALUTATION_OPTIONS}
                    style={{ height: '44px', width: '100%', minWidth: '0px' }}
                  />
                  <input 
                    required 
                    type="text" 
                    className="form-input" 
                    style={{ height: '44px', width: '100%', margin: 0 }}
                    placeholder="e.g. Rohan Jayasinghe" 
                    value={formData.name} 
                    onChange={e => setFormData({...formData, name: e.target.value})} 
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Mobile Number (07X-XXXXXXX) *</label>
                <input 
                  required 
                  type="tel" 
                  className="form-input" 
                  style={{ height: '44px' }}
                  placeholder="07XXXXXXXX" 
                  value={formData.phone} 
                  onChange={e => setFormData({...formData, phone: e.target.value})} 
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email Address</label>
                <input 
                  type="email" 
                  className="form-input" 
                  style={{ height: '44px' }}
                  placeholder="contact@company.lk" 
                  value={formData.email} 
                  onChange={e => setFormData({...formData, email: e.target.value})} 
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tax / VAT Information</label>
                <input 
                  type="text" 
                  className="form-input" 
                  style={{ height: '44px' }}
                  placeholder="VAT-10293847-7000" 
                  value={formData.taxNumber} 
                  onChange={e => setFormData({...formData, taxNumber: e.target.value})} 
                />
              </div>

              <div className="form-group md:col-span-2">
                <label className="form-label">Address</label>
                <input 
                  type="text" 
                  className="form-input" 
                  style={{ height: '44px' }}
                  placeholder="No. 123, Galle Road, Colombo 03" 
                  value={formData.address} 
                  onChange={e => setFormData({...formData, address: e.target.value})} 
                />
              </div>

              <div className="form-group md:col-span-2">
                <label className="form-label">Lead Source</label>
                <CustomSelect 
                  value={formData.leadSource} 
                  onChange={val => setFormData({...formData, leadSource: val})}
                  options={LEAD_SOURCES.map(s => ({ value: s, label: s }))}
                  style={{ height: '44px', width: '100%' }}
                />
              </div>

              {initialData && (
                <>
              {/* Cloud Subscription & Billing Model */}
              <div className="form-group md:col-span-2" style={{
                marginTop: '10px',
                padding: '16px',
                borderRadius: '12px',
                background: 'rgba(99, 102, 241, 0.08)',
                border: '1px solid rgba(99, 102, 241, 0.25)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Receipt size={16} style={{ color: 'var(--accent-primary)' }} />
                    <span style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                      Cloud Subscription & Billing Profile
                    </span>
                  </div>
                  <span style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 600 }}>
                    Configure annual cloud fee, monthly user billing, or one-time license
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Billing Model / License Type</label>
                    <CustomSelect
                      value={formData.billingType}
                      onChange={val => {
                        let newAnnual = formData.annualFee;
                        let newRenewal = formData.renewalDate;
                        if (val === 'One-Time' || val === 'None') {
                          newAnnual = 0;
                          newRenewal = '';
                        } else if (val === 'Annual' && (!newAnnual || newAnnual === 0)) {
                          newAnnual = 450000;
                          newRenewal = new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0];
                        }
                        setFormData({
                          ...formData,
                          billingType: val,
                          annualFee: newAnnual,
                          renewalDate: newRenewal,
                          renewalFrequency: val === 'Annual' ? 'Annual' : (val === 'Monthly' ? 'Monthly' : 'One Time')
                        });
                      }}
                      options={[
                        { value: 'Annual', label: 'Annual Cloud Subscription (Recurring Fee)' },
                        { value: 'Monthly', label: 'Monthly Active-User Billing (Per User/Mo)' },
                        { value: 'One-Time', label: 'One-Time / Hardware Purchase Only (No Cloud Fee)' },
                        { value: 'None', label: 'Exempt / No Recurring Cloud Fee' }
                      ]}
                      style={{ height: '40px', width: '100%' }}
                    />
                  </div>

                  {formData.billingType === 'Annual' && (
                    <>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.78rem' }}>Annual Cloud Fee (LKR) *</label>
                        <input 
                          type="number" 
                          className="form-input" 
                          style={{ height: '40px', fontSize: '0.86rem' }}
                          placeholder="e.g. 450000" 
                          value={formData.annualFee} 
                          onChange={e => setFormData({...formData, annualFee: Number(e.target.value) || 0})} 
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.78rem' }}>Next Annual Renewal Date</label>
                        <DatePicker
                          value={formData.renewalDate || ''}
                          onChange={val => setFormData({...formData, renewalDate: val})}
                          placeholder="Select renewal date"
                          style={{ width: '100%', height: '40px' }}
                        />
                      </div>
                    </>
                  )}

                  {formData.billingType === 'Monthly' && (
                    <div>
                      <label className="form-label" style={{ fontSize: '0.78rem' }}>Rate / Active User / Month (LKR)</label>
                      <input 
                        type="number" 
                        className="form-input" 
                        style={{ height: '40px', fontSize: '0.86rem' }}
                        placeholder="100" 
                        value={formData.ratePerUserMonth} 
                        onChange={e => setFormData({...formData, ratePerUserMonth: Number(e.target.value) || 0})} 
                      />
                    </div>
                  )}
                </div>

                {(formData.billingType === 'One-Time' || formData.billingType === 'None') && (
                  <div style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'rgba(148, 163, 184, 0.08)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    fontSize: '0.78rem',
                    color: '#94a3b8',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    <ShieldCheck size={14} style={{ color: '#10b981' }} />
                    <span>This client is not charged an annual cloud fee. No renewal reminders or recurring invoices will be scheduled.</span>
                  </div>
                )}
              </div>

              {/* Cloud Push & Hardware Device Config */}
              <div className="form-group md:col-span-2" style={{
                marginTop: '10px',
                padding: '16px',
                borderRadius: '10px',
                background: formData.cloudPushEnabled ? 'rgba(99, 102, 241, 0.06)' : 'var(--subtle-bg)',
                border: `1px solid ${formData.cloudPushEnabled ? 'rgba(99, 102, 241, 0.25)' : 'var(--subtle-border)'}`
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Cloud size={16} style={{ color: formData.cloudPushEnabled ? 'var(--accent-primary)' : 'var(--text-muted)' }} />
                    <div>
                      <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                        eTechno Cloud Push & Biometric Fleet Config
                      </span>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        Configure dedicated biometric hardware push credentials and active user billing rates.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, cloudPushEnabled: !formData.cloudPushEnabled })}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '20px',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: 'none',
                      background: formData.cloudPushEnabled ? 'var(--accent-primary)' : 'var(--subtle-border)',
                      color: formData.cloudPushEnabled ? '#ffffff' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: formData.cloudPushEnabled ? '#ffffff' : 'var(--text-muted)' }}></span>
                    {formData.cloudPushEnabled ? 'Service Active' : 'Service Disabled'}
                  </button>
                </div>

                {!formData.cloudPushEnabled ? (
                  <div style={{ padding: '12px 14px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.02)', border: '1px dashed var(--subtle-border)', fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <span>This client does not use Cloud Push biometric services. Billing will exclude biometric fees.</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => setFormData({ ...formData, cloudPushEnabled: true })}
                      style={{ fontSize: '0.74rem', padding: '3px 10px' }}
                    >
                      + Enable Cloud Push Service
                    </button>
                  </div>
                ) : (
                  <>
                <div style={{ marginBottom: '14px' }}>
                  <label className="form-label" style={{ fontSize: '0.78rem' }}>Select Gym Database (Railway DB — Auto-fills API Key &amp; Serial #)</label>
                  <select
                    className="form-input"
                    style={{ height: '38px', fontSize: '0.84rem' }}
                    value={selectedRailwayGymId}
                    onChange={(e) => handleSelectRailwayGym(e.target.value)}
                  >
                    <option value="">-- Select a Gym from Railway DB --</option>
                    {railwayGyms.map((g) => (
                      <option key={g.gymId} value={g.gymId}>
                        {g.name} ({g.subdomain}) — {g.activeUsers} active users
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Push Account # (push_acc)</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      style={{ height: '38px', fontSize: '0.84rem' }}
                      placeholder="e.g. 192" 
                      value={formData.cloudPushAcc} 
                      onChange={e => setFormData({...formData, cloudPushAcc: e.target.value})} 
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Primary Serial #</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      style={{ height: '38px', fontSize: '0.84rem' }}
                      placeholder="e.g. NYU7254000011" 
                      value={formData.deviceSerial} 
                      onChange={e => {
                        const val = e.target.value;
                        const existing = Array.isArray(formData.deviceSerials) ? [...formData.deviceSerials] : [];
                        if (existing.length === 0 && val) {
                          existing.push({ id: 'dev-1', sn: val, role: 'IN', label: 'Entrance Turnstile (IN)' });
                        } else if (existing.length > 0 && val) {
                          existing[0] = { ...existing[0], sn: val };
                        }
                        setFormData({...formData, deviceSerial: val, deviceSerials: existing});
                      }} 
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>API Key / Auth Token</label>
                    <input 
                      type="password" 
                      className="form-input" 
                      style={{ height: '38px', fontSize: '0.84rem' }}
                      placeholder="eTechno API Key" 
                      value={formData.cloudPushApiKey} 
                      onChange={e => setFormData({...formData, cloudPushApiKey: e.target.value})} 
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Rate / Active User / Mo (LKR)</label>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ height: '38px', fontSize: '0.84rem' }}
                      placeholder="100" 
                      value={formData.ratePerUserMonth} 
                      onChange={e => setFormData({...formData, ratePerUserMonth: Number(e.target.value) || 0})} 
                    />
                  </div>
                </div>

                {/* Biometric Devices Fleet Manager */}
                <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--subtle-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                      Biometric Device Fleet ({(formData.deviceSerials || []).length} Device{(formData.deviceSerials || []).length === 1 ? '' : 's'}):
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Supports single 2-way terminal (IN/OUT) or dedicated Entrance IN &amp; Exit OUT readers
                    </span>
                  </div>

                  {/* Device Chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                    {(formData.deviceSerials || []).map((dev, idx) => (
                      <div
                        key={dev.id || dev.sn || idx}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 8px',
                          borderRadius: '8px',
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--panel-border)',
                          fontSize: '0.76rem'
                        }}
                      >
                        <span style={{
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: dev.role === 'IN' ? 'rgba(16, 185, 129, 0.2)' : dev.role === 'OUT' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(99, 102, 241, 0.2)',
                          color: dev.role === 'IN' ? '#10b981' : dev.role === 'OUT' ? '#ef4444' : '#6366f1'
                        }}>
                          {dev.role}
                        </span>
                        <code style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{dev.sn}</code>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>({dev.label || (dev.role === 'IN' ? 'Entrance' : dev.role === 'OUT' ? 'Exit' : 'Two-Way')})</span>
                        <button
                          type="button"
                          onClick={() => removeCustDevice(dev.sn)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center' }}
                          title="Remove this biometric device"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    {(formData.deviceSerials || []).length === 0 && (
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        No biometric devices added yet. Enter serials below.
                      </span>
                    )}
                  </div>

                  {/* Add Device Inline Form */}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Add SN (e.g. NYU7254000012)"
                      value={newCustDeviceSn}
                      onChange={e => setNewCustDeviceSn(e.target.value)}
                      style={{ height: '32px', fontSize: '0.78rem', width: '160px', fontFamily: 'monospace' }}
                    />
                    <CustomSelect
                      value={newCustDeviceRole}
                      onChange={setNewCustDeviceRole}
                      options={[
                        { value: 'IN/OUT', label: 'Two-Way (IN/OUT)' },
                        { value: 'IN', label: 'Entrance (IN)' },
                        { value: 'OUT', label: 'Exit (OUT)' },
                        { value: 'RECEPTION', label: 'Reception Terminal' },
                        { value: 'DOOR', label: 'Access Door Terminal' }
                      ]}
                      style={{ width: '165px', minWidth: '150px' }}
                      triggerStyle={{ height: '32px', fontSize: '0.78rem' }}
                      size="sm"
                    />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Label (e.g. Main Entrance Device)"
                      value={newCustDeviceLabel}
                      onChange={e => setNewCustDeviceLabel(e.target.value)}
                      style={{ height: '32px', fontSize: '0.78rem', flex: 1, minWidth: '130px' }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={addCustDevice}
                      style={{ height: '32px', fontSize: '0.75rem', padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Plus size={12} /> Add SN
                    </button>
                  </div>
                </div>
                </>
                )}
              </div>

              {/* Tags Selection */}
              <div className="form-group md:col-span-2" style={{ marginTop: '2px' }}>
                <label className="form-label" style={{ marginBottom: '8px' }}>Customer Tags / Labels</label>
                <div className="flex gap-2 flex-wrap">
                  {(customerTags.length > 0 ? customerTags : SEYNEX_CUSTOMER_TAGS).filter(t => t !== 'All').map(tag => {
                    const isSelected = (formData.tags || []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '8px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          border: '1px solid',
                          borderColor: isSelected ? 'var(--accent-primary)' : 'rgba(148, 163, 184, 0.25)',
                          background: isSelected ? 'rgba(99, 102, 241, 0.18)' : 'rgba(255, 255, 255, 0.05)',
                          color: isSelected ? '#a5b4fc' : '#cbd5e1',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.18s ease'
                        }}
                      >
                        <Tag size={12} style={{ opacity: isSelected ? 1 : 0.7 }} /> {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
                </>
              )}
            </div>
          </div>

          {/* Sticky Modal Footer (Actions) */}
          <div 
            className="flex justify-end gap-3 modal-footer-solid" 
            style={{ 
              flexShrink: 0, 
              background: 'rgba(21, 31, 50, 0.95)', 
              borderTop: '1px solid rgba(148, 163, 184, 0.18)',
              padding: '16px 24px',
              paddingBottom: 'max(16px, env(safe-area-inset-bottom, 16px))'
            }}
          >
            <button 
              type="button" 
              className="btn btn-secondary" 
              style={{ minWidth: '100px', height: '42px', fontWeight: 600, position: 'relative', zIndex: 2 }}
              onClick={onClose}
            >
              Cancel
            </button>
            <button 
              type="button" 
              className="btn btn-primary"
              style={{ minWidth: '180px', height: '42px', fontWeight: 600, position: 'relative', zIndex: 2 }}
              onClick={handleSubmit}
            >
              Save Customer Record
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

// INTERNAL STAFF NOTES MODAL
const NotesModal = ({ customer, onClose }) => {
  const { addCustomerNote, customers = [] } = useContext(StoreContext) || {};
  const [noteText, setNoteText] = useState('');
  
  const currentCustomer = customers.find(c => c.id === customer.id) || customer;
  const notes = currentCustomer.notes || [];

  const handleAddNote = (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (addCustomerNote) addCustomerNote(customer.id, noteText);
    setNoteText('');
  };

  // Lock body scroll while modal is active
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div 
      className="modal-overlay app-modal-backdrop"
      style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        padding: '16px'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div 
        className="glass-panel app-modal-dialog" 
        style={{ 
          width: '100%', 
          maxWidth: '580px', 
          maxHeight: 'min(90vh, calc(100dvh - 24px))', 
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          borderRadius: 'var(--radius, 16px)',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          boxShadow: '0 25px 65px -10px rgba(0, 0, 0, 0.5)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ flexShrink: 0, padding: '16px 20px', borderBottom: '1px solid var(--panel-border)' }}>
          <div className="flex justify-between items-center">
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--warning)', fontWeight: 800, textTransform: 'uppercase' }}>INTERNAL USE ONLY</div>
              <h2 className="h2" style={{ margin: 0, fontSize: '1.3rem' }}>Staff Notes: {customer.gymName}</h2>
            </div>
            <button className="btn btn-secondary" style={{ padding: '8px' }} onClick={onClose}><X size={20} /></button>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
            Internal notes are visible to all staff members but are <strong>never</strong> displayed on customer-facing links or generated PDFs.
          </p>

          <form onSubmit={handleAddNote} className="mb-6">
            <textarea 
              rows={3} 
              className="form-input mb-3" 
              placeholder="e.g. Called twice regarding enterprise add-ons. Follow up after quarterly meeting..."
              value={noteText}
              onChange={e => setNoteText(e.target.value)}
              required
            />
            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary" style={{ padding: '8px 20px', fontSize: '0.85rem' }}>
                <Plus size={16} /> Add Internal Note
              </button>
            </div>
          </form>

          <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '12px' }}>
            Note History ({notes.length})
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {notes.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--subtle-bg)', borderRadius: '10px' }}>
                No internal notes recorded yet.
              </div>
            ) : (
              notes.map((n, idx) => (
                <div key={n.id || idx} style={{ padding: '14px', borderRadius: '10px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
                  <div className="flex justify-between items-center mb-1" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <span>By: <strong style={{ color: 'var(--accent-primary)' }}>{n.author || 'Staff'}</strong></span>
                    <span>{n.timestamp || n.date ? new Date(n.timestamp || n.date).toLocaleString() : 'Recent'}</span>
                  </div>
                  <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    {n.text}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

// 360 TRANSACTION HISTORY & VERTICAL TIMELINE MODAL
const Customer360Modal = ({ customer, quotes = [], invoices = [], payments = [], onClose, onStatementPDF }) => {
  const [activeTab, setActiveTab] = useState('timeline'); // 'timeline' | 'quotes' | 'invoices' | 'payments'

  const custInvoices = useMemo(() => invoices.filter(i => i.customerId === customer.id || i.prospectName === customer.gymName), [invoices, customer]);
  const custQuotes = useMemo(() => quotes.filter(q => (q.prospectName && q.prospectName === customer.gymName) || (q.prospectPhone && q.prospectPhone === customer.phone)), [quotes, customer]);
  const custPayments = useMemo(() => payments.filter(p => p.customerId === customer.id || custInvoices.some(i => i.id === p.documentId)), [payments, customer, custInvoices]);

  const totalInvoiced = custInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const totalPaid = custPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const outstanding = Math.max(0, totalInvoiced - totalPaid);

  // BUILD COMPLETE VERTICAL TRANSACTION TIMELINE
  const timelineEvents = useMemo(() => {
    const events = [];

    // 1. Customer Created
    if (customer.createdAt || customer.purchaseDate) {
      events.push({
        date: customer.createdAt || customer.purchaseDate,
        title: 'Customer Profile Created',
        desc: `Account initialized with ID ${customer.code || customer.id}. Status: ${customer.status}`,
        badge: 'Profile',
        icon: User,
        color: '#6366f1'
      });
    }

    // 2. Quotations & Counter Offers
    custQuotes.forEach(q => {
      events.push({
        date: q.date,
        title: `Quotation #${q.quoteNumber} Issued`,
        desc: `Net offer LKR ${(Number(q.amount) || 0).toLocaleString()} • Status: ${q.status}`,
        badge: 'Quotation',
        icon: FileText,
        color: '#3b82f6'
      });

      if (q.counterOffers && q.counterOffers.length > 0) {
        q.counterOffers.forEach(co => {
          events.push({
            date: co.createdAt,
            title: `Budget Counter Offer: LKR ${(Number(co.proposedBudget) || 0).toLocaleString()}`,
            desc: `Customer proposed budget with message: "${co.message || 'No note'}"`,
            badge: 'Counter Offer',
            icon: DollarSign,
            color: '#f59e0b'
          });
        });
      }

      if (q.acceptedAt) {
        events.push({
          date: q.acceptedAt,
          title: `Quotation #${q.quoteNumber} Accepted`,
          desc: `Customer confirmed proposal acceptance.`,
          badge: 'Accepted',
          icon: CheckCircle,
          color: '#10b981'
        });
      }
    });

    // 3. Invoices
    custInvoices.forEach(inv => {
      events.push({
        date: inv.date,
        title: `Invoice #${inv.invoiceNumber} Issued`,
        desc: `Amount: LKR ${(Number(inv.amount) || 0).toLocaleString()} • Due Date: ${inv.dueDate || 'N/A'}`,
        badge: 'Invoice',
        icon: Receipt,
        color: '#8b5cf6'
      });

      if (inv.paidAt) {
        events.push({
          date: inv.paidAt,
          title: `Invoice #${inv.invoiceNumber} Paid & Closed`,
          desc: `Full balance cleared. Invoice closed.`,
          badge: 'Closed',
          icon: CheckCircle,
          color: '#10b981'
        });
      }
    });

    // 4. Payments
    custPayments.forEach(p => {
      events.push({
        date: p.timestamp,
        title: `Payment: LKR ${(Number(p.amount) || 0).toLocaleString()} (${p.method || 'Cash'})`,
        desc: `Receipt #${p.receiptNumber || 'REC'} recorded by ${p.recordedBy || 'Staff'}. Ref: ${p.reference || 'None'}`,
        badge: 'Payment',
        icon: DollarSign,
        color: '#10b981'
      });
    });

    // 5. Renewal Tracking
    if (customer.lastRenewalDate) {
      events.push({
        date: customer.lastRenewalDate,
        title: `Renewal Completed (${customer.renewalFrequency || 'Annual'})`,
        desc: `Contract renewed. Next review: ${customer.renewalDate || 'N/A'}`,
        badge: 'Renewal',
        icon: Clock,
        color: '#0ea5e9'
      });
    }

    // Sort newest first
    return events.sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [customer, custQuotes, custInvoices, custPayments]);

  // Lock body scroll while modal is active
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div 
      className="modal-overlay app-modal-backdrop"
      style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: 'rgba(2, 6, 23, 0.88)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        padding: '12px'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div 
        className="glass-panel app-modal-dialog" 
        style={{ 
          width: '100%', 
          maxWidth: '880px', 
          maxHeight: 'min(92vh, calc(100dvh - 24px))', 
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          borderRadius: '16px',
          background: 'var(--panel-bg)',
          border: '1px solid var(--panel-border)',
          boxShadow: '0 25px 65px -10px rgba(0, 0, 0, 0.45)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header" style={{ flexShrink: 0, padding: '16px 20px', borderBottom: '1px solid var(--panel-border)' }}>
          <div className="flex justify-between items-start flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--accent-primary)', background: 'rgba(99, 102, 241, 0.15)', padding: '2px 8px', borderRadius: '4px' }}>
                  {customer.code || `CUST-${customer.id.slice(0, 4)}`}
                </span>
                <span className="badge badge-success">{customer.status}</span>
              </div>
              <h2 className="h2" style={{ margin: 0, fontSize: '1.5rem' }}>{customer.gymName}</h2>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Contact: {customer.name} • Phone: {customer.phone} • Email: {customer.email || 'N/A'}
              </div>
              <div style={{ fontSize: '0.82rem', color: customer.address ? 'var(--text-secondary)' : 'var(--text-muted)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MapPin size={13} className={customer.address ? "text-accent" : "text-muted"} />
                <span>{customer.address ? `Address: ${customer.address}` : 'Address: None recorded'}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.8rem', gap: '6px' }} onClick={onStatementPDF}>
                <Download size={15} /> Customer Statement PDF
              </button>
              <button type="button" className="btn btn-secondary" style={{ padding: '8px' }} onClick={onClose}><X size={20} /></button>
            </div>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
          {/* Key 360 Financial Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
            <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Quotations</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>{custQuotes.length}</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Invoiced</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>LKR {totalInvoiced.toLocaleString()}</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Total Paid</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--success)', marginTop: '2px' }}>LKR {totalPaid.toLocaleString()}</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Outstanding</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: outstanding > 0 ? 'var(--danger)' : 'var(--success)', marginTop: '2px' }}>
                LKR {outstanding.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="flex gap-2 border-b border-panel pb-3 mb-6">
            {[
              { id: 'timeline', label: 'Vertical Timeline', icon: History },
              { id: 'quotes', label: `Quotations (${custQuotes.length})`, icon: FileText },
              { id: 'invoices', label: `Invoices (${custInvoices.length})`, icon: Receipt },
              { id: 'payments', label: `Payments (${custPayments.length})`, icon: DollarSign }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '8px 16px', fontSize: '0.8rem', gap: '6px' }}
                onClick={() => setActiveTab(tab.id)}
              >
                <tab.icon size={14} /> {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: VERTICAL TIMELINE */}
          {activeTab === 'timeline' && (
            <div style={{ position: 'relative', paddingLeft: '32px', borderLeft: '2px dashed var(--panel-border)', marginLeft: '12px' }}>
              {timelineEvents.map((ev, idx) => (
                <div key={idx} style={{ position: 'relative', marginBottom: '24px' }}>
                  {/* Timeline Node Point */}
                  <div style={{
                    position: 'absolute', left: '-41px', top: '2px', width: '18px', height: '18px',
                    borderRadius: '50%', background: ev.color, border: '3px solid #0f172a',
                    boxShadow: `0 0 10px ${ev.color}40`
                  }} />

                  <div style={{ padding: '14px 18px', borderRadius: '12px', background: 'var(--subtle-bg)', border: '1px solid var(--panel-border)' }}>
                    <div className="flex justify-between items-center mb-1 flex-wrap gap-2">
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.95rem' }}>{ev.title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {new Date(ev.date).toLocaleDateString()} • {new Date(ev.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {ev.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: QUOTATIONS LIST */}
          {activeTab === 'quotes' && (
            <div className="flex flex-col gap-3">
              {custQuotes.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No quotations for this client.</div>
              ) : (
                custQuotes.map(q => (
                  <div key={q.id} style={{ padding: '14px', borderRadius: '10px', background: 'var(--subtle-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>#{q.quoteNumber}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Date: {new Date(q.date).toLocaleDateString()}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 800, color: 'var(--accent-primary)' }}>LKR {(Number(q.amount) || 0).toLocaleString()}</div>
                      <span className="badge badge-warning" style={{ fontSize: '0.65rem' }}>{q.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: INVOICES LIST */}
          {activeTab === 'invoices' && (
            <div className="flex flex-col gap-3">
              {custInvoices.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No invoices for this client.</div>
              ) : (
                custInvoices.map(i => (
                  <div key={i.id} style={{ padding: '14px', borderRadius: '10px', background: 'var(--subtle-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>#{i.invoiceNumber}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Issued: {new Date(i.date).toLocaleDateString()} • Due: {i.dueDate || 'N/A'}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>LKR {(Number(i.amount) || 0).toLocaleString()}</div>
                      <span className={`badge badge-${i.status === 'Paid' ? 'success' : 'danger'}`} style={{ fontSize: '0.65rem' }}>{i.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: PAYMENTS LIST */}
          {activeTab === 'payments' && (
            <div className="flex flex-col gap-3">
              {custPayments.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No payments recorded for this client.</div>
              ) : (
                custPayments.map(p => (
                  <div key={p.id} style={{ padding: '14px', borderRadius: '10px', background: 'var(--subtle-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>Receipt #{p.receiptNumber || 'REC'} ({p.method || 'Cash'})</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Date: {new Date(p.timestamp).toLocaleDateString()} • Ref: {p.reference || 'None'}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 800, color: 'var(--success)' }}>LKR {(Number(p.amount) || 0).toLocaleString()}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Staff: {p.recordedBy || 'Staff'}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default Customers;
