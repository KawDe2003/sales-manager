import React, { useContext, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus, Search, Phone, MessageSquare, FileText, Trash2, X,
  Calendar, CheckCircle2, UserPlus, ArrowRight
} from 'lucide-react';
import { StoreContext } from '../context/StoreContext';
import CustomSelect from '../components/CustomSelect';
import DatePicker from '../components/DatePicker';

const STAGES = ['New', 'Contacted', 'Interested', 'Demo Scheduled', 'Won', 'Refused'];

const SOURCES = [
  'Facebook Ad',
  'Instagram Ad',
  'WhatsApp',
  'Google Ad',
  'TikTok Ad',
  'Referral',
  'Walk-in',
].map((s) => ({ value: s, label: s }));

const NEXT_GOALS = [
  'Initial outreach / qualification call',
  'Send pricing & brochure (WhatsApp)',
  'Schedule live system demo',
  'Conduct site visit / hardware check',
  'Prepare & send quotation',
  'Follow up on sent quotation',
  'Handle pricing / feature objections',
  'Confirm installation date',
  'Send invoice & collect advance',
  'Final onboarding / handover',
  'Re-engage cold prospect',
].map((g) => ({ value: g, label: g }));

const STAGE_OPTIONS = STAGES.map((s) => ({ value: s, label: s }));

export default function Leads() {
  const {
    leads = [],
    addLead,
    updateLead,
    deleteLead,
    addLeadComment,
    confirmAction,
    showNotification,
  } = useContext(StoreContext) || {};
  const navigate = useNavigate();

  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState('All');

  // 2-step quick ad capture
  const [step, setStep] = useState(1);
  const [qName, setQName] = useState('');
  const [qPhone, setQPhone] = useState('');
  const [qSource, setQSource] = useState('Facebook Ad');
  const [qCreatedId, setQCreatedId] = useState(null);
  const [qCreatedName, setQCreatedName] = useState('');
  const [qFollowUp, setQFollowUp] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLeadForm, setNewLeadForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    source: 'Facebook Ad',
    status: 'New',
    nextActionDate: '',
    nextActionNote: 'Initial outreach / qualification call',
    notes: '',
  });
  const [activeLead, setActiveLead] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [nextGoal, setNextGoal] = useState('Initial outreach / qualification call');

  const liveActiveLead = useMemo(() => {
    if (!activeLead) return null;
    return leads.find((l) => l.id === activeLead.id) || activeLead;
  }, [leads, activeLead]);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((l) => {
      if (!l) return false;
      if (stageFilter !== 'All' && (l.status || 'New') !== stageFilter) return false;
      if (!q) return true;
      return (
        String(l.name || '').toLowerCase().includes(q) ||
        String(l.contactPerson || '').toLowerCase().includes(q) ||
        String(l.phone || '').toLowerCase().includes(q) ||
        String(l.source || '').toLowerCase().includes(q)
      );
    });
  }, [leads, searchTerm, stageFilter]);

  const counts = useMemo(() => {
    const c = { total: leads.length, New: 0, Contacted: 0, Interested: 0, Won: 0 };
    leads.forEach((l) => {
      if (!l) return;
      const st = l.status || 'New';
      if (c[st] !== undefined) c[st] += 1;
    });
    return c;
  }, [leads]);

  const handleQuickSubmit = (e) => {
    e.preventDefault();
    if (step === 1) {
      const name = qName.trim();
      const phone = qPhone.trim();
      if (!name && !phone) {
        showNotification?.('Enter a Name or Phone number.', 'error');
        return;
      }
      const created = addLead?.({
        name: name || phone,
        contactPerson: name,
        phone,
        source: qSource,
        status: 'New',
        notes: `Added from ${qSource}`,
        createdAt: new Date().toISOString(),
      });
      setQCreatedId(created?.id || null);
      setQCreatedName(name || phone);
      setQName('');
      setQPhone('');
      setStep(2);
      showNotification?.(`Registered "${name || phone}". Now add a follow-up.`, 'success');
    } else {
      const text = qFollowUp.trim();
      if (text && qCreatedId && addLeadComment) {
        addLeadComment(qCreatedId, { text, type: 'Follow-up' });
        showNotification?.(`Follow-up saved for "${qCreatedName}"`, 'success');
      }
      setQFollowUp('');
      setQCreatedId(null);
      setQCreatedName('');
      setStep(1);
    }
  };

  const handleAddModalSubmit = (e) => {
    e.preventDefault();
    if (!newLeadForm.name.trim() && !newLeadForm.phone.trim()) {
      showNotification?.('Enter a Name or Phone number.', 'error');
      return;
    }
    addLead?.({
      ...newLeadForm,
      name: newLeadForm.name.trim() || newLeadForm.phone.trim(),
      createdAt: new Date().toISOString(),
    });
    setNewLeadForm({
      name: '',
      contactPerson: '',
      phone: '',
      source: 'Facebook Ad',
      status: 'New',
      nextActionDate: '',
      nextActionNote: 'Initial outreach / qualification call',
      notes: '',
    });
    setShowAddModal(false);
    showNotification?.('Prospect added!', 'success');
  };

  const handleSaveFollowUp = (e) => {
    e.preventDefault();
    if (!liveActiveLead || !commentText.trim()) return;
    addLeadComment?.(liveActiveLead.id, {
      text: commentText.trim(),
      type: 'Follow-up',
      nextActionDate: nextDate || undefined,
      nextActionNote: nextGoal || undefined,
    });
    updateLead?.(liveActiveLead.id, {
      nextActionDate: nextDate || liveActiveLead.nextActionDate,
      nextActionNote: nextGoal || liveActiveLead.nextActionNote,
    });
    setCommentText('');
    showNotification?.('Follow-up saved!', 'success');
  };

  const handleDelete = (lead) => {
    const doDelete = () => deleteLead?.(lead.id);
    if (confirmAction) {
      confirmAction({
        title: 'Delete Prospect',
        message: `Are you sure you want to delete "${lead.name || 'this prospect'}"?`,
        onConfirm: doDelete,
      });
    } else if (window.confirm(`Delete prospect "${lead.name}"?`)) {
      doDelete();
    }
  };

  return (
    <div style={{ padding: '20px 16px', maxWidth: '1320px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>Leads Pipeline</h1>
          <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-muted, #94a3b8)' }}>
            Simple prospect registration &amp; follow-up tracking
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowAddModal(true)}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}
        >
          <Plus size={16} /> New Prospect
        </button>
      </div>

      {/* Simple KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginBottom: '16px' }}>
        {[
          { label: 'Total', value: counts.total, color: 'var(--text-primary)' },
          { label: 'New', value: counts.New, color: '#60a5fa' },
          { label: 'Interested', value: counts.Interested, color: '#fbbf24' },
          { label: 'Won', value: counts.Won, color: '#22c55e' },
        ].map((k) => (
          <div key={k.label} className="glass-panel" style={{ padding: '12px 14px', borderRadius: '12px' }}>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, color: 'var(--text-muted, #94a3b8)' }}>{k.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* 2-Step Quick Ad Capture */}
      <form
        onSubmit={handleQuickSubmit}
        className="glass-panel"
        style={{ padding: '14px 16px', borderRadius: '14px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 700 }}>
          <UserPlus size={14} />
          <span style={{ color: step === 1 ? 'var(--accent-primary, #60a5fa)' : '#22c55e' }}>
            {step === 1 ? '1. Register Prospect' : '1. Registered ✓'}
          </span>
          <ArrowRight size={13} style={{ color: 'var(--text-muted, #94a3b8)' }} />
          <span style={{ color: step === 2 ? 'var(--accent-primary, #60a5fa)' : 'var(--text-muted, #94a3b8)' }}>
            2. Add Follow-up
          </span>
        </div>

        {step === 1 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', alignItems: 'center' }}>
            <input
              type="text"
              className="form-input"
              placeholder="Name / Business"
              value={qName}
              onChange={(e) => setQName(e.target.value)}
              style={{ height: '38px', fontSize: '13px' }}
            />
            <input
              type="text"
              className="form-input"
              placeholder="Phone / WhatsApp"
              value={qPhone}
              onChange={(e) => setQPhone(e.target.value)}
              style={{ height: '38px', fontSize: '13px' }}
            />
            <CustomSelect value={qSource} onChange={setQSource} options={SOURCES} />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ height: '38px', fontSize: '13px', fontWeight: 700, borderRadius: '10px' }}
            >
              Next: Follow-up →
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`Follow-up comment for ${qCreatedName}...`}
              value={qFollowUp}
              onChange={(e) => setQFollowUp(e.target.value)}
              autoFocus
              style={{ flex: '1 1 240px', height: '38px', fontSize: '13px' }}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setQFollowUp(''); setQCreatedId(null); setQCreatedName(''); setStep(1); }}
              style={{ height: '38px', padding: '0 14px', borderRadius: '10px', fontSize: '13px' }}
            >
              Skip
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ height: '38px', padding: '0 16px', borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}
            >
              Save Follow-up
            </button>
          </div>
        )}
      </form>

      {/* Search & Stage Filter */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '16px' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '360px' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, #94a3b8)' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search name, phone, source..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', paddingLeft: '34px', height: '38px', fontSize: '13px' }}
          />
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {['All', ...STAGES].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                border: '1px solid var(--panel-border, #334155)',
                background: stageFilter === st ? 'var(--accent-primary, #3b82f6)' : 'transparent',
                color: stageFilter === st ? '#fff' : 'inherit',
              }}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Simple Prospects Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '14px' }}>
        {filteredLeads.map((lead) => {
          const comments = Array.isArray(lead.comments) ? lead.comments : [];
          return (
            <div
              key={lead.id}
              className="glass-panel hover-lift"
              style={{ padding: '16px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 700 }}>{lead.name || 'Unnamed'}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #94a3b8)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                    <Phone size={12} /> {lead.phone || 'No phone'}
                  </div>
                </div>
                <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'rgba(99,102,241,0.12)', color: 'var(--accent-primary, #818cf8)' }}>
                  {lead.source || 'Lead'}
                </span>
              </div>

              <CustomSelect
                value={lead.status || 'New'}
                onChange={(val) => updateLead?.(lead.id, { status: val })}
                options={STAGE_OPTIONS}
              />

              {lead.nextActionDate && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Calendar size={12} /> {lead.nextActionDate} {lead.nextActionNote ? `• ${lead.nextActionNote}` : ''}
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--panel-border, rgba(148,163,184,0.15))' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setActiveLead(lead);
                    setNextDate(lead.nextActionDate || '');
                    setNextGoal(lead.nextActionNote || 'Initial outreach / qualification call');
                  }}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                >
                  <MessageSquare size={13} /> Follow-up ({comments.length})
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate('/quotations', { state: { prefillClient: lead } })}
                  title="Create Quote"
                  style={{ padding: '7px 10px', borderRadius: '8px', fontSize: '12px' }}
                >
                  <FileText size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleDelete(lead)}
                  title="Delete"
                  style={{ padding: '7px 10px', borderRadius: '8px', fontSize: '12px', color: '#ef4444' }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredLeads.length === 0 && (
        <div className="glass-panel" style={{ padding: '32px', textAlign: 'center', borderRadius: '14px', color: 'var(--text-muted, #94a3b8)' }}>
          No prospects found. Use the quick bar above to register one!
        </div>
      )}

      {/* New Prospect Modal */}
      {showAddModal && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleAddModalSubmit}
            className="glass-panel"
            style={{ width: '100%', maxWidth: '480px', padding: '22px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>New Prospect</h2>
              <button type="button" onClick={() => setShowAddModal(false)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <input className="form-input" placeholder="Business / Gym Name *" value={newLeadForm.name} onChange={(e) => setNewLeadForm({ ...newLeadForm, name: e.target.value })} />
            <input className="form-input" placeholder="Phone / WhatsApp *" value={newLeadForm.phone} onChange={(e) => setNewLeadForm({ ...newLeadForm, phone: e.target.value })} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <CustomSelect value={newLeadForm.source} onChange={(v) => setNewLeadForm({ ...newLeadForm, source: v })} options={SOURCES} />
              <CustomSelect value={newLeadForm.status} onChange={(v) => setNewLeadForm({ ...newLeadForm, status: v })} options={STAGE_OPTIONS} />
            </div>
            <CustomSelect value={newLeadForm.nextActionNote} onChange={(v) => setNewLeadForm({ ...newLeadForm, nextActionNote: v })} options={NEXT_GOALS} />
            <DatePicker value={newLeadForm.nextActionDate} onChange={(v) => setNewLeadForm({ ...newLeadForm, nextActionDate: v })} placeholder="Next follow-up date" />
            <textarea className="form-input" rows={2} placeholder="Notes..." value={newLeadForm.notes} onChange={(e) => setNewLeadForm({ ...newLeadForm, notes: e.target.value })} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Prospect</button>
            </div>
          </form>
        </div>
      )}

      {/* Follow-up Modal */}
      {liveActiveLead && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}
          onClick={() => setActiveLead(null)}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: '520px', padding: '22px', borderRadius: '16px', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>{liveActiveLead.name}</h2>
                <div style={{ fontSize: '12px', color: 'var(--text-muted, #94a3b8)' }}>{liveActiveLead.phone} • {liveActiveLead.source}</div>
              </div>
              <button type="button" onClick={() => setActiveLead(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveFollowUp} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <textarea
                className="form-input"
                rows={3}
                placeholder="Write follow-up comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <DatePicker value={nextDate} onChange={setNextDate} placeholder="Next action date" />
                <CustomSelect value={nextGoal} onChange={setNextGoal} options={NEXT_GOALS} />
              </div>
              <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-end', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={15} /> Save Follow-up
              </button>
            </form>

            <div style={{ borderTop: '1px solid var(--panel-border, rgba(148,163,184,0.2))', paddingTop: '12px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
                Follow-up History ({(liveActiveLead.comments || []).length})
              </div>
              {(liveActiveLead.comments || []).length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--text-muted, #94a3b8)' }}>No follow-ups logged yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(liveActiveLead.comments || []).map((c, idx) => (
                    <div key={c.id || idx} style={{ padding: '10px', borderRadius: '10px', background: 'rgba(148,163,184,0.08)', fontSize: '13px' }}>
                      <div>{c.text}</div>
                      {c.createdAt && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)', marginTop: '4px' }}>
                          {new Date(c.createdAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
