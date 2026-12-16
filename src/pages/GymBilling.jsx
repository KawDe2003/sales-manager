import React, { useState, useEffect, useContext, useMemo } from 'react';
import {
  Dumbbell, Users, UserCheck, RefreshCw, Send, CheckCircle2,
  AlertCircle, DollarSign, Phone, Calendar, Building2
} from 'lucide-react';
import { StoreContext } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';

const RATE_STORAGE_KEY = 'gym_billing_rate_per_user';
const CYCLE_STORAGE_KEY = 'gym_billing_cycles';
const PHONE_STORAGE_KEY = 'gym_billing_phones';

function formatPhoneForSms(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('94') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '94' + digits.slice(1);
  if (digits.length === 9) return '94' + digits;
  return digits;
}

export default function GymBilling() {
  const { showToast, smsConfig } = useContext(StoreContext);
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
  const [customPhones, setCustomPhones] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PHONE_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [sendingId, setSendingId] = useState(null);
  const [sentStatus, setSentStatus] = useState({});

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

  const handlePhoneChange = (gymId, phone) => {
    const next = { ...customPhones, [gymId]: phone };
    setCustomPhones(next);
    localStorage.setItem(PHONE_STORAGE_KEY, JSON.stringify(next));
  };

  const getCycle = (gymId) => gymCycles[gymId] || globalCycle;
  const getPhone = (gym) =>
    customPhones[gym.gymId] !== undefined ? customPhones[gym.gymId] : gym.phone || '';

  const calculateBill = (activeUsers, cycle) => {
    const base = activeUsers * ratePerUser;
    return cycle === 'annual' ? base * 12 : base;
  };

  const totals = useMemo(() => {
    return gyms.reduce(
      (acc, g) => {
        const cycle = getCycle(g.gymId);
        acc.activeMembers += g.activeMembers || 0;
        acc.activeTrainers += g.activeTrainers || 0;
        acc.activeUsers += g.activeUsers || 0;
        acc.totalBill += calculateBill(g.activeUsers || 0, cycle);
        return acc;
      },
      { activeMembers: 0, activeTrainers: 0, activeUsers: 0, totalBill: 0 }
    );
  }, [gyms, ratePerUser, globalCycle, gymCycles]);

  const handleSendSms = async (gym) => {
    const rawPhone = getPhone(gym);
    const formattedPhone = formatPhoneForSms(rawPhone);
    if (!formattedPhone || formattedPhone.length < 9) {
      showToast?.('Please enter a valid phone number for this gym first.', 'error');
      return;
    }

    const cycle = getCycle(gym.gymId);
    const amount = calculateBill(gym.activeUsers || 0, cycle);
    const cycleLabel = cycle === 'annual' ? 'Annual' : 'Monthly';
    const senderId = smsConfig?.senderId || 'Seynex';
    const message = `Dear ${gym.name}, your ${cycleLabel} Gym System bill is LKR ${amount.toLocaleString()} (${gym.activeMembers} active members + ${gym.activeTrainers} active trainers = ${gym.activeUsers} active users). Thank you!`;

    setSendingId(gym.gymId);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      if (smsConfig?.apiUser && smsConfig?.apiKey) {
        headers['x-quicksend-auth'] = btoa(`${smsConfig.apiUser}:${smsConfig.apiKey}`);
      }

      const res = await fetch('/api/quicksend?FUN=SEND_SMS', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          senderID: senderId,
          to: formattedPhone,
          msg: message,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.message || 'SMS gateway returned an error');
      }

      setSentStatus((prev) => ({
        ...prev,
        [gym.gymId]: { ok: true, time: new Date().toLocaleTimeString() },
      }));
      showToast?.(`SMS sent to ${gym.name} (${formattedPhone})`, 'success');
    } catch (err) {
      setSentStatus((prev) => ({
        ...prev,
        [gym.gymId]: { ok: false, error: err.message },
      }));
      showToast?.(`Failed to send SMS to ${gym.name}: ${err.message}`, 'error');
    } finally {
      setSendingId(null);
    }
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
            <DollarSign size={16} /> Total Calculated Bill
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700 }}>LKR {totals.totalBill.toLocaleString()}</div>
        </div>
      </div>

      {/* Billing Controls */}
      <div className="card" style={{ padding: '18px', borderRadius: '14px', marginBottom: '24px', display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, opacity: 0.8 }}>
            Monthly Rate per Active User (LKR)
          </label>
          <input
            type="number"
            min="0"
            value={ratePerUser}
            onChange={(e) => handleRateChange(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-color, #334155)', width: '180px', background: 'transparent', color: 'inherit' }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, opacity: 0.8 }}>
            Default Billing Cycle
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setGlobalCycle('monthly')}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color, #334155)',
                background: globalCycle === 'monthly' ? 'var(--primary, #3b82f6)' : 'transparent',
                color: globalCycle === 'monthly' ? '#fff' : 'inherit',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Monthly (×1)
            </button>
            <button
              type="button"
              onClick={() => setGlobalCycle('annual')}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color, #334155)',
                background: globalCycle === 'annual' ? 'var(--primary, #3b82f6)' : 'transparent',
                color: globalCycle === 'annual' ? '#fff' : 'inherit',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Annual (×12)
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px 18px', borderRadius: '12px', background: 'rgba(239,68,68,0.12)', color: '#ef4444', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Gyms Table */}
      <div className="card" style={{ borderRadius: '14px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color, #334155)', opacity: 0.8 }}>
              <th style={{ padding: '14px 16px' }}>Gym</th>
              <th style={{ padding: '14px 16px' }}>Phone (SMS)</th>
              <th style={{ padding: '14px 16px' }}>Active Members</th>
              <th style={{ padding: '14px 16px' }}>Active Trainers</th>
              <th style={{ padding: '14px 16px' }}>Total Active Users</th>
              <th style={{ padding: '14px 16px' }}>Billing Basis</th>
              <th style={{ padding: '14px 16px' }}>Bill Amount</th>
              <th style={{ padding: '14px 16px' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {gyms.map((gym) => {
              const cycle = getCycle(gym.gymId);
              const bill = calculateBill(gym.activeUsers || 0, cycle);
              const phoneVal = getPhone(gym);
              const status = sentStatus[gym.gymId];

              return (
                <tr key={gym.gymId} style={{ borderBottom: '1px solid var(--border-color, rgba(148,163,184,0.15))' }}>
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 600 }}>{gym.name}</div>
                    <div style={{ fontSize: '12px', opacity: 0.65 }}>{gym.schema || gym.subdomain}</div>
                  </td>
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Phone size={14} style={{ opacity: 0.6 }} />
                      <input
                        type="text"
                        placeholder="07XXXXXXXX"
                        value={phoneVal}
                        onChange={(e) => handlePhoneChange(gym.gymId, e.target.value)}
                        style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border-color, #334155)', width: '130px', background: 'transparent', color: 'inherit', fontSize: '13px' }}
                      />
                    </div>
                  </td>
                  <td style={{ padding: '14px 16px', fontWeight: 600 }}>{gym.activeMembers}</td>
                  <td style={{ padding: '14px 16px', fontWeight: 600 }}>{gym.activeTrainers}</td>
                  <td style={{ padding: '14px 16px', fontWeight: 700, color: 'var(--primary, #3b82f6)' }}>{gym.activeUsers}</td>
                  <td style={{ padding: '14px 16px' }}>
                    <select
                      value={cycle}
                      onChange={(e) => handleCycleChange(gym.gymId, e.target.value)}
                      style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border-color, #334155)', background: 'transparent', color: 'inherit', fontSize: '13px' }}
                    >
                      <option value="monthly">Monthly</option>
                      <option value="annual">Annual</option>
                    </select>
                  </td>
                  <td style={{ padding: '14px 16px', fontWeight: 700 }}>
                    LKR {bill.toLocaleString()}
                  </td>
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleSendSms(gym)}
                        disabled={sendingId === gym.gymId}
                        className="btn btn-primary"
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                      >
                        <Send size={14} />
                        {sendingId === gym.gymId ? 'Sending...' : 'Send SMS'}
                      </button>
                      {status?.ok && (
                        <span title={`Sent at ${status.time}`} style={{ color: '#22c55e', display: 'flex', alignItems: 'center' }}>
                          <CheckCircle2 size={16} />
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && gyms.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: '24px', textAlign: 'center', opacity: 0.7 }}>
                  No gyms found in Railway database.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
