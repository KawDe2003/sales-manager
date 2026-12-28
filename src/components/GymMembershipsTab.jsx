import React, { useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, RefreshCw, Pencil, Trash2, X, Users, Calendar, Save, History, Download } from 'lucide-react';
import CustomSelect from './CustomSelect';
import { downloadFriendlyCSV, excelPhone, prettyDate } from '../utils/csvExport';
import { StoreContext } from '../context/StoreContext';
import { appConfirm } from '../utils/appDialog';

const toDateInput = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
};

export default function GymMembershipsTab() {
  const { showNotification } = useContext(StoreContext);
  const [gyms, setGyms] = useState([]);
  const [selectedGym, setSelectedGym] = useState('');
  const [packages, setPackages] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'expired_monthly'

  // Edit modal
  const [editing, setEditing] = useState(null);
  const [formPkgId, setFormPkgId] = useState('');
  const [formPurchased, setFormPurchased] = useState('');
  const [formExpires, setFormExpires] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Member profile & full history modal
  const [profileMember, setProfileMember] = useState(null);
  const [profileHistory, setProfileHistory] = useState([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileJoining, setProfileJoining] = useState('');
  const [profileActive, setProfileActive] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingRowId, setSavingRowId] = useState(null);

  const fetchMemberships = async (subdomain = selectedGym) => {
    setLoading(true);
    setError('');
    try {
      const qs = subdomain ? `?subdomain=${encodeURIComponent(subdomain)}` : '';
      const res = await fetch(`/api/gym-memberships${qs}`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to load memberships');
      setGyms(data.gyms || []);
      if (!subdomain && data.selectedSubdomain) setSelectedGym(data.selectedSubdomain);
      setPackages(data.packages || []);
      setMemberships(data.memberships || []);
    } catch (err) {
      setError(err.message || 'Unable to load memberships');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMemberships(selectedGym);
  }, [selectedGym]);

  const gymOptions = useMemo(
    () => gyms.map(g => ({ value: g.subdomain, label: `${g.name} (${g.subdomain})` })),
    [gyms]
  );

  const packageOptions = useMemo(
    () => packages.map(p => ({ value: String(p.packageId), label: `${p.name} (${p.duration} ${p.durationType})` })),
    [packages]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowMs = Date.now();
    return memberships.filter(m => {
      const expMs = m.expiresAt ? new Date(m.expiresAt).getTime() : 0;
      const isExpired = expMs > 0 && expMs < nowMs;
      const isActiveMem = Boolean(m.isActive) && expMs >= nowMs;
      if (statusFilter === 'active' && !isActiveMem) return false;
      if (statusFilter === 'expired_monthly' && !isExpired) return false;
      if (!q) return true;
      return (
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.phone || '').toLowerCase().includes(q) ||
        String(m.email || '').toLowerCase().includes(q) ||
        String(m.packageName || '').toLowerCase().includes(q)
      );
    });
  }, [memberships, search, statusFilter]);

  const expiredByMonth = useMemo(() => {
    const map = new Map();
    for (const m of filtered) {
      if (!m.expiresAt) continue;
      const d = new Date(m.expiresAt);
      if (isNaN(d.getTime())) continue;
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      if (!map.has(monthKey)) {
        map.set(monthKey, { key: monthKey, label, items: [] });
      }
      map.get(monthKey).items.push(m);
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [filtered]);

  const handleExportExpiredCSV = () => {
    const gymLabel = (gyms.find(g => g.subdomain === selectedGym)?.name || selectedGym || 'Gym').replace(/[^a-zA-Z0-9]+/g, '_');
    const rows = [];
    let idx = 1;
    for (const group of expiredByMonth) {
      for (const m of group.items) {
        rows.push([
          idx++,
          group.label,
          m.memberId,
          m.name || 'Unnamed',
          excelPhone(m.phone),
          m.packageName || 'None',
          prettyDate(m.purchasedAt),
          prettyDate(m.expiresAt),
          m.isActive ? 'Expired' : 'Inactive'
        ]);
      }
    }
    downloadFriendlyCSV({
      filename: `${gymLabel}_Expired_Members_Monthwise.csv`,
      headers: ['#', 'Expiry Month', 'Member ID', 'Member Name', 'Phone Number', 'Package', 'Start Date', 'Expired On', 'Status'],
      rows,
      footerRows: [
        ['Total Expired Members', rows.length],
        ['Months Covered', expiredByMonth.length]
      ]
    });
  };

  const openProfile = async (m) => {
    setProfileMember(m);
    setProfileHistory([]);
    setProfileJoining(toDateInput(m.joiningDate));
    setProfileActive(Boolean(m.isActive));
    setProfileLoading(true);
    try {
      const res = await fetch(`/api/gym-memberships?subdomain=${encodeURIComponent(selectedGym)}&memberId=${encodeURIComponent(m.memberId)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to load member history');
      setProfileJoining(toDateInput(data.member?.joiningDate));
      setProfileActive(Boolean(data.member?.isActive));
      setProfileHistory(
        (data.history || []).map(row => ({
          ...row,
          editPkgId: row.packageId ? String(row.packageId) : '',
          editPurchased: toDateInput(row.purchasedAt),
          editExpires: toDateInput(row.expiresAt)
        }))
      );
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleSaveProfileMeta = async () => {
    if (!profileMember) return;
    setSavingProfile(true);
    try {
      const res = await fetch('/api/gym-memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_member_profile',
          subdomain: selectedGym,
          memberId: profileMember.memberId,
          joiningDate: profileJoining || null,
          isActive: profileActive
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Profile update failed');
      showNotification(`Updated profile for ${profileMember.name}`, 'success');
      await fetchMemberships(selectedGym);
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveHistoryRow = async (row) => {
    setSavingRowId(row.memberPackageId);
    try {
      const res = await fetch('/api/gym-memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_member_package',
          subdomain: selectedGym,
          memberPackageId: row.memberPackageId,
          packageId: row.editPkgId ? Number(row.editPkgId) : null,
          purchasedAt: row.editPurchased || null,
          expiresAt: row.editExpires || null
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Update failed');
      showNotification(`Saved membership #${row.memberPackageId}`, 'success');
      await fetchMemberships(selectedGym);
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDeleteHistoryRow = async (row) => {
    const ok = await appConfirm({
      title: 'Delete Membership Record',
      message: `Delete membership record #${row.memberPackageId}?`,
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/gym-memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_member_package',
          subdomain: selectedGym,
          memberPackageId: row.memberPackageId
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Delete failed');
      setProfileHistory(prev => prev.filter(r => r.memberPackageId !== row.memberPackageId));
      showNotification(`Deleted record #${row.memberPackageId}`, 'success');
      await fetchMemberships(selectedGym);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const openEdit = (m) => {
    setEditing(m);
    setFormPkgId(m.packageId ? String(m.packageId) : '');
    setFormPurchased(toDateInput(m.purchasedAt));
    setFormExpires(toDateInput(m.expiresAt));
    setFormActive(Boolean(m.isActive));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch('/api/gym-memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_membership',
          subdomain: selectedGym,
          memberId: editing.memberId,
          memberPackageId: editing.memberPackageId || null,
          packageId: formPkgId ? Number(formPkgId) : null,
          purchasedAt: formPurchased || null,
          expiresAt: formExpires || null,
          isActive: formActive
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Update failed');
      showNotification(`Updated membership for ${editing.name}`, 'success');
      setEditing(null);
      await fetchMemberships(selectedGym);
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = async (m) => {
    if (!m.memberPackageId) return;
    const ok = await appConfirm({
      title: 'Remove Package Record',
      message: `Remove the mistaken package record for ${m.name}?`,
      confirmText: 'Remove',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/gym-memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_member_package',
          subdomain: selectedGym,
          memberPackageId: m.memberPackageId
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Delete failed');
      showNotification(`Removed package record for ${m.name}`, 'success');
      await fetchMemberships(selectedGym);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const now = Date.now();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Filters */}
      <div className="glass-panel" style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'end' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
            SELECT GYM
          </label>
          <CustomSelect value={selectedGym} onChange={setSelectedGym} options={gymOptions} placeholder="Select gym" />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
            SEARCH MEMBER
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Name, phone, package..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fetchMemberships(selectedGym)}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '14px 16px', color: '#ef4444' }}>
          {error}
        </div>
      )}

      {/* Status Filter Pills */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div className="dash-segmented">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`dash-seg-btn ${statusFilter === 'all' ? 'active' : ''}`}
          >
            All Members
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`dash-seg-btn ${statusFilter === 'active' ? 'active' : ''}`}
          >
            Active
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('expired_monthly')}
            className={`dash-seg-btn ${statusFilter === 'expired_monthly' ? 'active' : ''}`}
          >
            Expired (Month-wise)
          </button>
        </div>

        {statusFilter === 'expired_monthly' && expiredByMonth.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportExpiredCSV}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Download size={14} /> Export Expired CSV
          </button>
        )}
      </div>

      {/* Month-wise Expired View OR Standard Table */}
      {statusFilter === 'expired_monthly' ? (
        loading ? (
          <div className="glass-panel" style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading expired members...
          </div>
        ) : expiredByMonth.length === 0 ? (
          <div className="glass-panel" style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
            No expired members found for this gym.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {expiredByMonth.map(group => (
              <div key={group.key} className="glass-panel" style={{ overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-primary)' }}>
                    {group.label}
                  </span>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.16)', color: '#f59e0b' }}>
                    {group.items.length} expired
                  </span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                        <th style={{ padding: '10px 14px' }}>Member</th>
                        <th style={{ padding: '10px 14px' }}>Package</th>
                        <th style={{ padding: '10px 14px' }}>Start Date</th>
                        <th style={{ padding: '10px 14px' }}>Expired On</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map(m => (
                        <tr key={m.memberId} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td
                            style={{ padding: '10px 14px', fontWeight: 600, cursor: 'pointer' }}
                            onClick={() => openProfile(m)}
                            title="Click to view profile & backdate memberships"
                          >
                            <div style={{ color: 'var(--accent)', textDecoration: 'underline', textUnderlineOffset: '3px' }}>
                              {m.name || 'Unnamed'}
                            </div>
                            {m.phone && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.phone}</div>}
                          </td>
                          <td style={{ padding: '10px 14px' }}>{m.packageName || '—'}</td>
                          <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>{toDateInput(m.purchasedAt) || '—'}</td>
                          <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 700, color: '#f59e0b' }}>{toDateInput(m.expiresAt) || '—'}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => openEdit(m)}
                              style={{ padding: '6px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                            >
                              <Pencil size={12} /> Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
      /* Table */
      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.73rem', textTransform: 'uppercase' }}>
              <th style={{ padding: '11px 14px' }}>Member</th>
              <th style={{ padding: '11px 14px' }}>Package</th>
              <th style={{ padding: '11px 14px' }}>Start Date</th>
              <th style={{ padding: '11px 14px' }}>Expiry Date</th>
              <th style={{ padding: '11px 14px' }}>Status</th>
              <th style={{ padding: '11px 14px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading memberships...</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>No members found for this gym.</td>
              </tr>
            ) : (
              filtered.map(m => {
                const expMs = m.expiresAt ? new Date(m.expiresAt).getTime() : 0;
                const isExpired = expMs > 0 && expMs < now;
                const statusLabel = !m.isActive ? 'Inactive' : isExpired ? 'Expired' : expMs ? 'Active' : 'No Package';
                const statusColor = statusLabel === 'Active' ? '#10b981' : statusLabel === 'Expired' ? '#f59e0b' : '#ef4444';
                return (
                  <tr key={m.memberId} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td
                      style={{ padding: '11px 14px', fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => openProfile(m)}
                      title="Click to view profile & backdate all memberships"
                    >
                      <div style={{ color: 'var(--accent)', textDecoration: 'underline', textUnderlineOffset: '3px' }}>
                        {m.name || 'Unnamed'}
                      </div>
                      {m.phone && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.phone}</div>}
                    </td>
                    <td style={{ padding: '11px 14px', color: 'var(--text-primary)' }}>
                      {m.packageName || <span style={{ color: 'var(--text-muted)' }}>None</span>}
                    </td>
                    <td style={{ padding: '11px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {toDateInput(m.purchasedAt) || '—'}
                    </td>
                    <td style={{ padding: '11px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {toDateInput(m.expiresAt) || '—'}
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        background: `color-mix(in srgb, ${statusColor} 16%, transparent)`,
                        color: statusColor
                      }}>
                        {statusLabel}
                      </span>
                    </td>
                    <td style={{ padding: '11px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => openEdit(m)}
                          style={{ padding: '6px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        >
                          <Pencil size={12} /> Edit
                        </button>
                        {m.memberPackageId && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleDeletePackage(m)}
                            title="Delete mistaken package record"
                            style={{ padding: '6px 9px', color: '#ef4444' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Member Profile & Full Backdatable Membership History Modal */}
      {profileMember && createPortal(
        <div className="app-modal-backdrop" onClick={() => setProfileMember(null)} style={{ zIndex: 999999 }}>
          <div
            className="app-modal-dialog"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '720px',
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
                <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <History size={17} color="var(--accent)" />
                  {profileMember.name}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {profileMember.phone || 'No phone'} {profileMember.email ? `• ${profileMember.email}` : ''} • Member #{profileMember.memberId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileMember(null)}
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

            <div style={{ padding: '18px 20px', overflowY: 'auto', flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* Profile Metadata (Joining Date + Active) */}
              <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--surface-2)', border: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'end', justifyContent: 'space-between' }}>
                <div style={{ minWidth: '180px' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
                    JOINING DATE (BACKDATABLE)
                  </label>
                  <input
                    type="date"
                    className="form-input"
                    value={profileJoining}
                    onChange={e => setProfileJoining(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer', paddingBottom: '8px' }}>
                  <input type="checkbox" checked={profileActive} onChange={e => setProfileActive(e.target.checked)} />
                  Active Member
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveProfileMeta}
                  disabled={savingProfile}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Save size={14} /> {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>

              {/* All Membership History Rows */}
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '10px' }}>
                  All Memberships ({profileHistory.length}) — Edit &amp; Backdate Any Record
                </div>

                {profileLoading ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading membership history...</div>
                ) : profileHistory.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--surface-2)', borderRadius: '10px' }}>
                    No membership package records found for this member.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {profileHistory.map(row => (
                      <div
                        key={row.memberPackageId}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '12px',
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                          gap: '10px',
                          alignItems: 'end'
                        }}
                      >
                        <div>
                          <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                            PACKAGE (#{row.memberPackageId})
                          </label>
                          <CustomSelect
                            value={row.editPkgId}
                            onChange={val => setProfileHistory(prev => prev.map(r => r.memberPackageId === row.memberPackageId ? { ...r, editPkgId: val } : r))}
                            options={packageOptions}
                            placeholder="Package"
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                            START DATE
                          </label>
                          <input
                            type="date"
                            className="form-input"
                            value={row.editPurchased}
                            onChange={e => setProfileHistory(prev => prev.map(r => r.memberPackageId === row.memberPackageId ? { ...r, editPurchased: e.target.value } : r))}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                            EXPIRY DATE
                          </label>
                          <input
                            type="date"
                            className="form-input"
                            value={row.editExpires}
                            onChange={e => setProfileHistory(prev => prev.map(r => r.memberPackageId === row.memberPackageId ? { ...r, editExpires: e.target.value } : r))}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={savingRowId === row.memberPackageId}
                            onClick={() => handleSaveHistoryRow(row)}
                            style={{ padding: '7px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Save size={13} /> {savingRowId === row.memberPackageId ? '...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleDeleteHistoryRow(row)}
                            title="Delete record"
                            style={{ padding: '7px 9px', color: '#ef4444' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Membership Modal */}
      {editing && createPortal(
        <div className="app-modal-backdrop" onClick={() => setEditing(null)} style={{ zIndex: 999999 }}>
          <div
            className="app-modal-dialog"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '460px',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Calendar size={16} color="var(--accent)" /> Correct Membership
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {editing.name} {editing.phone ? `• ${editing.phone}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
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

            <form onSubmit={handleSave} style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>PACKAGE</label>
                <CustomSelect value={formPkgId} onChange={setFormPkgId} options={packageOptions} placeholder="Select package" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>START DATE</label>
                  <input type="date" className="form-input" value={formPurchased} onChange={e => setFormPurchased(e.target.value)} style={{ width: '100%' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>EXPIRY DATE</label>
                  <input type="date" className="form-input" value={formExpires} onChange={e => setFormExpires(e.target.value)} style={{ width: '100%' }} />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                <input type="checkbox" checked={formActive} onChange={e => setFormActive(e.target.checked)} />
                Member is Active (allowed access)
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
