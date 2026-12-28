import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  KeyRound, RefreshCw, Search, ShieldCheck, UserCheck, UserX,
  Eye, EyeOff, Sparkles, Copy, Check, X, Lock, Mail, UserPlus, Trash2,
  Users, CalendarCheck, MessageSquare
} from 'lucide-react';
import CustomSelect from '../components/CustomSelect';
import GymMembershipsTab from '../components/GymMembershipsTab';
import GymAttendanceTab from '../components/GymAttendanceTab';
import GymSmsTab from '../components/GymSmsTab';
import { StoreContext } from '../context/StoreContext';
import { appConfirm } from '../utils/appDialog';

export default function GymAccess() {
  const { showNotification } = useContext(StoreContext);
  const [activeTab, setActiveTab] = useState('accounts');
  const [gyms, setGyms] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedGym, setSelectedGym] = useState('ALL');
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [search, setSearch] = useState('');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);

  // Change Email Modal
  const [emailTarget, setEmailTarget] = useState(null);
  const [newEmail, setNewEmail] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  // Add Account Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addGym, setAddGym] = useState('');
  const [addRole, setAddRole] = useState('Trainer');
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  const [togglingKey, setTogglingKey] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/gym-access');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to load gym accounts');
      }
      setGyms(data.gyms || []);
      setAccounts(data.accounts || []);
    } catch (err) {
      setError(err.message || 'Unable to connect to Railway database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const gymOptions = useMemo(() => ([
    { value: 'ALL', label: 'All Gyms' },
    ...gyms.map(g => ({ value: g.subdomain, label: `${g.name} (${g.subdomain})` }))
  ]), [gyms]);

  const roleOptions = [
    { value: 'ALL', label: 'All Roles (Admins & Trainers)' },
    { value: 'Superadmin', label: 'Superadmin' },
    { value: 'Admin', label: 'Admin' },
    { value: 'Trainer', label: 'Trainer' }
  ];

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter(acc => {
      if (selectedGym !== 'ALL' && acc.subdomain !== selectedGym) return false;
      if (selectedRole !== 'ALL' && acc.role !== selectedRole) return false;
      if (!q) return true;
      return (
        String(acc.name || '').toLowerCase().includes(q) ||
        String(acc.email || '').toLowerCase().includes(q) ||
        String(acc.phone || '').toLowerCase().includes(q) ||
        String(acc.gymName || '').toLowerCase().includes(q)
      );
    });
  }, [accounts, selectedGym, selectedRole, search]);

  const stats = useMemo(() => {
    const total = filteredAccounts.length;
    const active = filteredAccounts.filter(a => a.isActive).length;
    const blocked = total - active;
    const admins = filteredAccounts.filter(a => a.role === 'Admin' || a.role === 'Superadmin').length;
    const trainers = filteredAccounts.filter(a => a.role === 'Trainer').length;
    return { total, active, blocked, admins, trainers };
  }, [filteredAccounts]);

  const groupedByGym = useMemo(() => {
    const map = new Map();
    for (const acc of filteredAccounts) {
      const key = acc.subdomain || acc.gymName;
      if (!map.has(key)) {
        map.set(key, {
          subdomain: acc.subdomain,
          gymName: acc.gymName,
          accounts: []
        });
      }
      map.get(key).accounts.push(acc);
    }
    return Array.from(map.values());
  }, [filteredAccounts]);

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
    let pw = '';
    for (let i = 0; i < 10; i++) {
      pw += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(pw);
    setShowPassword(true);
  };

  const handleCopyPassword = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      showNotification('Password must be at least 6 characters.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch('/api/gym-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_password',
          subdomain: resetTarget.subdomain,
          userId: resetTarget.userId,
          newPassword
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update password');
      }
      showNotification(`Password updated for ${resetTarget.name} (${resetTarget.gymName})`, 'success');
      setResetTarget(null);
      setNewPassword('');
      setShowPassword(false);
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleToggleActive = async (acc) => {
    const key = `${acc.subdomain}:${acc.userId}`;
    setTogglingKey(key);
    try {
      const nextState = !acc.isActive;
      const res = await fetch('/api/gym-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_active',
          subdomain: acc.subdomain,
          userId: acc.userId,
          isActive: nextState
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update status');
      }
      setAccounts(prev =>
        prev.map(item =>
          item.subdomain === acc.subdomain && item.userId === acc.userId
            ? { ...item, isActive: nextState }
            : item
        )
      );
      showNotification(`${acc.name} is now ${nextState ? 'Active' : 'Blocked'}.`, 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setTogglingKey(null);
    }
  };

  const handleUpdateEmail = async (e) => {
    e.preventDefault();
    if (!emailTarget) return;
    const trimmed = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      showNotification('Please enter a valid email address.', 'error');
      return;
    }

    setSavingEmail(true);
    try {
      const res = await fetch('/api/gym-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_email',
          subdomain: emailTarget.subdomain,
          userId: emailTarget.userId,
          newEmail: trimmed
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update email');
      }
      setAccounts(prev =>
        prev.map(item =>
          item.subdomain === emailTarget.subdomain && item.userId === emailTarget.userId
            ? { ...item, email: trimmed }
            : item
        )
      );
      showNotification(`Email updated to ${trimmed}`, 'success');
      setEmailTarget(null);
      setNewEmail('');
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    const targetSub = addGym || gyms[0]?.subdomain || '';
    if (!targetSub) {
      showNotification('Please select a gym.', 'error');
      return;
    }
    setCreatingUser(true);
    try {
      const res = await fetch('/api/gym-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_user',
          subdomain: targetSub,
          role: addRole,
          name: addName.trim(),
          email: addEmail.trim().toLowerCase(),
          password: addPassword
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to create account');
      showNotification(`${addRole} account created for ${addName.trim()}`, 'success');
      setShowAddModal(false);
      setAddName('');
      setAddEmail('');
      setAddPassword('');
      await fetchData();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleDeleteUser = async (acc) => {
    const ok = await appConfirm({
      title: 'Remove Login Access',
      message: `Permanently remove login access for ${acc.name} (${acc.role}) from ${acc.gymName}?`,
      confirmText: 'Remove Access',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/gym-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_user',
          subdomain: acc.subdomain,
          userId: acc.userId
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to remove access');
      setAccounts(prev => prev.filter(item => !(item.subdomain === acc.subdomain && item.userId === acc.userId)));
      showNotification(`Removed login access for ${acc.name}`, 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.45rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <KeyRound size={22} color="var(--accent-primary)" />
            Gym Access &amp; Password Control
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Reset passwords and enable/block login access for gym admins &amp; trainers across all gyms.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="dash-segmented">
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className={`dash-seg-btn ${activeTab === 'accounts' ? 'active' : ''}`}
            >
              <KeyRound size={13} /> Admins &amp; Trainers
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('memberships')}
              className={`dash-seg-btn ${activeTab === 'memberships' ? 'active' : ''}`}
            >
              <Users size={13} /> Memberships
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className={`dash-seg-btn ${activeTab === 'attendance' ? 'active' : ''}`}
            >
              <CalendarCheck size={13} /> Attendance
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sms')}
              className={`dash-seg-btn ${activeTab === 'sms' ? 'active' : ''}`}
            >
              <MessageSquare size={13} /> Bulk SMS
            </button>
          </div>
          {activeTab === 'accounts' && (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setAddGym(selectedGym !== 'ALL' ? selectedGym : (gyms[0]?.subdomain || ''));
                  setShowAddModal(true);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <UserPlus size={15} />
                Add Admin / Trainer
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={fetchData}
                disabled={loading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                <RefreshCw size={15} className={loading ? 'spin' : ''} />
                {loading ? 'Refreshing...' : 'Refresh'}
              </button>
            </>
          )}
        </div>
      </div>

      {activeTab === 'memberships' ? (
        <GymMembershipsTab />
      ) : activeTab === 'attendance' ? (
        <GymAttendanceTab />
      ) : activeTab === 'sms' ? (
        <GymSmsTab />
      ) : (
        <>

      {/* Unified Hairline Stat Strip (Zero Orphan Cards on Mobile) */}
      <div className="gym-stat-strip">
        {[
          { label: 'Total', value: stats.total, color: 'var(--accent)' },
          { label: 'Active', value: stats.active, color: '#10b981' },
          { label: 'Blocked', value: stats.blocked, color: '#ef4444' },
          { label: 'Admins', value: stats.admins, color: '#8b5cf6' },
          { label: 'Trainers', value: stats.trainers, color: '#3b82f6' }
        ].map(stat => (
          <div key={stat.label} className="gym-stat-cell">
            <div className="gym-stat-label">{stat.label}</div>
            <div className="gym-stat-value" style={{ color: stat.color }}>{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="glass-panel" style={{ padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'end' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
            GYM
          </label>
          <CustomSelect
            value={selectedGym}
            onChange={setSelectedGym}
            options={gymOptions}
            placeholder="All Gyms"
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
            ROLE
          </label>
          <CustomSelect
            value={selectedRole}
            onChange={setSelectedRole}
            options={roleOptions}
            placeholder="All Roles"
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
            SEARCH
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Name, email, phone, gym..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="glass-panel" style={{ padding: '16px', borderColor: 'rgba(239,68,68,0.4)', color: '#ef4444' }}>
          {error}
        </div>
      )}

      {/* Accounts Grouped by Gym */}
      {loading ? (
        <div className="glass-panel" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading gym accounts...
        </div>
      ) : groupedByGym.length === 0 ? (
        <div className="glass-panel" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
          No matching trainer or admin accounts found.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {groupedByGym.map(group => (
            <div key={group.subdomain} className="glass-panel" style={{ overflow: 'hidden' }}>
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--panel-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  background: 'rgba(255,255,255,0.02)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {group.gymName}
                  </span>
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      padding: '3px 9px',
                      borderRadius: '999px',
                      background: 'rgba(99, 102, 241, 0.14)',
                      color: 'var(--accent-primary)'
                    }}
                  >
                    {group.subdomain}
                  </span>
                </div>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {group.accounts.length} {group.accounts.length === 1 ? 'account' : 'accounts'}
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--panel-border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px 14px' }}>Name</th>
                      <th style={{ padding: '10px 14px' }}>Email</th>
                      <th style={{ padding: '10px 14px' }}>Role</th>
                      <th style={{ padding: '10px 14px' }}>Status</th>
                      <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.accounts.map(acc => {
                      const key = `${acc.subdomain}:${acc.userId}`;
                      const isAdmin = acc.role === 'Admin' || acc.role === 'Superadmin';
                      return (
                        <tr key={key} style={{ borderBottom: '1px solid var(--panel-border)' }}>
                          <td style={{ padding: '12px 14px', fontWeight: 600 }}>
                            <div>{acc.name}</div>
                            {acc.phone && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{acc.phone}</div>}
                          </td>
                          <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>{acc.email}</td>
                          <td style={{ padding: '12px 14px' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 10px',
                                borderRadius: '999px',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                background: isAdmin ? 'rgba(168, 85, 247, 0.16)' : 'rgba(59, 130, 246, 0.16)',
                                color: isAdmin ? '#c084fc' : '#60a5fa'
                              }}
                            >
                              <ShieldCheck size={12} />
                              {acc.role}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 10px',
                                borderRadius: '999px',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                background: acc.isActive ? 'rgba(34, 197, 94, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                                color: acc.isActive ? '#4ade80' : '#f87171'
                              }}
                            >
                              {acc.isActive ? <UserCheck size={12} /> : <UserX size={12} />}
                              {acc.isActive ? 'Active' : 'Blocked'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '6px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                onClick={() => {
                                  setEmailTarget(acc);
                                  setNewEmail(acc.email || '');
                                }}
                              >
                                <Mail size={13} />
                                Edit Email
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '6px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                onClick={() => {
                                  setResetTarget(acc);
                                  setNewPassword('');
                                  setShowPassword(true);
                                }}
                              >
                                <KeyRound size={13} />
                                Reset Password
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={togglingKey === key}
                                onClick={() => handleToggleActive(acc)}
                                style={{
                                  padding: '6px 12px',
                                  fontSize: '0.78rem',
                                  color: acc.isActive ? '#f87171' : '#4ade80',
                                  borderColor: acc.isActive ? 'rgba(239,68,68,0.35)' : 'rgba(34,197,94,0.35)'
                                }}
                              >
                                {togglingKey === key ? 'Saving...' : acc.isActive ? 'Block' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleDeleteUser(acc)}
                                title="Remove login access"
                                style={{ padding: '6px 9px', color: '#ef4444' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Admin / Trainer Modal */}
      {showAddModal && (
        <div
          className="app-modal-backdrop"
          onClick={() => setShowAddModal(false)}
          style={{ zIndex: 999999 }}
        >
          <div
            className="app-modal-dialog"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '460px',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: '22px',
              position: 'relative'
            }}
          >
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              aria-label="Close"
              style={{
                position: 'absolute', right: '16px', top: '16px',
                width: '32px', height: '32px', borderRadius: '8px',
                border: '1px solid var(--border)', background: 'var(--surface-2)',
                color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
              }}
            >
              <X size={16} />
            </button>

            <h2 style={{ margin: '0 0 14px', fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)' }}>
              <UserPlus size={18} color="var(--accent)" />
              Add Admin / Trainer Access
            </h2>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>GYM</label>
                <CustomSelect
                  value={addGym}
                  onChange={setAddGym}
                  options={gyms.map(g => ({ value: g.subdomain, label: `${g.name} (${g.subdomain})` }))}
                  placeholder="Select gym"
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>ROLE</label>
                <CustomSelect
                  value={addRole}
                  onChange={setAddRole}
                  options={[
                    { value: 'Trainer', label: 'Trainer' },
                    { value: 'Admin', label: 'Admin' },
                    { value: 'Superadmin', label: 'Superadmin' }
                  ]}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>FULL NAME</label>
                <input type="text" className="form-input" value={addName} onChange={e => setAddName(e.target.value)} required placeholder="e.g. Kamal Perera" style={{ width: '100%' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>LOGIN EMAIL</label>
                <input type="email" className="form-input" value={addEmail} onChange={e => setAddEmail(e.target.value)} required placeholder="name@example.com" style={{ width: '100%' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>PASSWORD (MIN 6 CHARS)</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input type="text" className="form-input" value={addPassword} onChange={e => setAddPassword(e.target.value)} required minLength={6} placeholder="Enter password..." style={{ flex: 1 }} />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
                      let pw = '';
                      for (let i = 0; i < 10; i++) pw += chars.charAt(Math.floor(Math.random() * chars.length));
                      setAddPassword(pw);
                    }}
                  >
                    <Sparkles size={14} /> Generate
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={creatingUser}>
                  {creatingUser ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Email Modal */}
      {emailTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px'
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '24px', position: 'relative' }}>
            <button
              type="button"
              onClick={() => setEmailTarget(null)}
              style={{ position: 'absolute', right: '16px', top: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>

            <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Mail size={18} color="var(--accent-primary)" />
              Change Email
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              <strong>{emailTarget.name}</strong> ({emailTarget.role}) &bull; {emailTarget.gymName}
            </p>

            <form onSubmit={handleUpdateEmail} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                  NEW EMAIL ADDRESS
                </label>
                <input
                  type="email"
                  className="form-input"
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  placeholder="Enter new email..."
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEmailTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEmail}>
                  {savingEmail ? 'Saving...' : 'Update Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px'
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '24px', position: 'relative' }}>
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              style={{ position: 'absolute', right: '16px', top: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>

            <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Lock size={18} color="var(--accent-primary)" />
              Reset Password
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              <strong>{resetTarget.name}</strong> ({resetTarget.role}) &bull; {resetTarget.gymName}
              <br />
              <span>{resetTarget.email}</span>
            </p>

            <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                  NEW PASSWORD (MIN 6 CHARS)
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-input"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="Enter new password..."
                      required
                      minLength={6}
                      style={{ width: '100%', paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(s => !s)}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={generatePassword}
                    title="Generate strong password"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}
                  >
                    <Sparkles size={14} /> Generate
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleCopyPassword}
                    disabled={!newPassword}
                    title="Copy password"
                  >
                    {copiedPw ? <Check size={14} color="#22c55e" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingPassword}>
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
