import React, { useContext, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Send, MessageSquare, Users, AlertCircle, CheckCircle2 } from 'lucide-react';
import CustomSelect from './CustomSelect';
import { StoreContext } from '../context/StoreContext';
import { appConfirm } from '../utils/appDialog';

export default function GymSmsTab() {
  const { showNotification } = useContext(StoreContext);
  const [gyms, setGyms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedGym, setSelectedGym] = useState('');
  const [audience, setAudience] = useState('active');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const fetchBalances = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/gym-sms');
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to load SMS balances');
      const list = data.gyms || [];
      setGyms(list);
      if (!selectedGym) {
        const firstConfigured = list.find(g => g.hasSmsConfig) || list[0];
        if (firstConfigured) setSelectedGym(firstConfigured.subdomain);
      }
    } catch (err) {
      setError(err.message || 'Unable to fetch gym SMS balances');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBalances();
  }, []);

  const configuredGymOptions = useMemo(
    () => gyms.filter(g => g.hasSmsConfig).map(g => ({ value: g.subdomain, label: `${g.name} (Sender: ${g.smsSenderId || 'Default'})` })),
    [gyms]
  );

  const activeGymObj = useMemo(
    () => gyms.find(g => g.subdomain === selectedGym) || null,
    [gyms, selectedGym]
  );

  const audienceCount = useMemo(() => {
    if (!activeGymObj) return 0;
    if (audience === 'active') return activeGymObj.activeMembers;
    if (audience === 'expired') return activeGymObj.expiredMembers;
    return activeGymObj.totalMembers;
  }, [activeGymObj, audience]);

  const smsSegments = Math.max(1, Math.ceil((message.length || 0) / 160));

  const handleSendBulk = async (e) => {
    e.preventDefault();
    if (!activeGymObj) return;
    if (!message.trim()) {
      showNotification('Please enter a message to send.', 'error');
      return;
    }
    const confirmed = await appConfirm({
      title: `Send Bulk SMS (${activeGymObj.name})`,
      message: `Send to ~${audienceCount} ${audience} member(s) (${smsSegments} SMS segment${smsSegments > 1 ? 's' : ''}):\n\n"${message.trim()}"`,
      confirmText: 'Send Bulk SMS'
    });
    if (!confirmed) return;

    setSending(true);
    setLastResult(null);
    try {
      const res = await fetch('/api/gym-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_bulk',
          subdomain: selectedGym,
          audience,
          message: message.trim()
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Bulk SMS failed');
      setLastResult(data);
      showNotification(`Sent ${data.sent} SMS message(s) for ${data.gymName}.`, 'success');
      fetchBalances();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={18} color="var(--accent)" />
            Per-Gym SMS Balances
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Live QuickSend SMS balances fetched securely server-side for each gym.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={fetchBalances}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '14px 16px', color: '#ef4444' }}>
          {error}
        </div>
      )}

      {/* Balance Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '12px' }}>
        {loading && gyms.length === 0 ? (
          <div className="glass-panel" style={{ padding: '20px', color: 'var(--text-muted)' }}>Loading gym SMS balances...</div>
        ) : (
          gyms.map(g => (
            <div
              key={g.subdomain}
              className="glass-panel"
              style={{
                padding: '15px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                borderColor: selectedGym === g.subdomain ? 'var(--accent)' : undefined,
                cursor: g.hasSmsConfig ? 'pointer' : 'default'
              }}
              onClick={() => g.hasSmsConfig && setSelectedGym(g.subdomain)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.94rem', color: 'var(--text-primary)' }}>{g.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Sender: {g.smsSenderId || '—'}
                  </div>
                </div>
                {g.hasSmsConfig ? (
                  <CheckCircle2 size={15} color={g.balanceOk ? '#10b981' : '#f59e0b'} />
                ) : (
                  <AlertCircle size={15} color="var(--text-muted)" />
                )}
              </div>

              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: g.hasSmsConfig && g.balanceOk ? 'var(--accent)' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {g.balance}
              </div>

              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'flex', gap: '10px' }}>
                <span><strong style={{ color: '#10b981' }}>{g.activeMembers}</strong> active</span>
                <span><strong style={{ color: '#f59e0b' }}>{g.expiredMembers}</strong> expired</span>
                <span>{g.totalMembers} total</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bulk SMS Composer */}
      <form onSubmit={handleSendBulk} className="glass-panel" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Send size={16} color="var(--accent)" />
          Send Bulk SMS for Selected Gym
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
              GYM ACCOUNT
            </label>
            <CustomSelect
              value={selectedGym}
              onChange={setSelectedGym}
              options={configuredGymOptions}
              placeholder="Select gym"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
              RECIPIENTS
            </label>
            <CustomSelect
              value={audience}
              onChange={setAudience}
              options={[
                { value: 'active', label: `Active Members (${activeGymObj?.activeMembers || 0})` },
                { value: 'expired', label: `Expired / Inactive (${activeGymObj?.expiredMembers || 0})` },
                { value: 'all', label: `All Members (${activeGymObj?.totalMembers || 0})` }
              ]}
            />
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              SMS MESSAGE
            </label>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {message.length}/480 chars • {smsSegments} SMS segment{smsSegments > 1 ? 's' : ''}
            </span>
          </div>
          <textarea
            className="form-input"
            rows={4}
            maxLength={480}
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="Write the broadcast message for the gym members..."
            style={{ width: '100%', resize: 'vertical' }}
            required
          />
        </div>

        {lastResult && (
          <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'color-mix(in srgb, #10b981 12%, transparent)', color: '#10b981', fontSize: '0.84rem', fontWeight: 600 }}>
            Broadcast complete for {lastResult.gymName}: {lastResult.sent} sent, {lastResult.failed} failed, {lastResult.skippedInvalid} invalid phone numbers skipped.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Users size={14} /> Target: ~<strong>{audienceCount}</strong> member(s)
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !selectedGym || !message.trim()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Send size={14} />
            {sending ? 'Sending...' : 'Send Bulk SMS'}
          </button>
        </div>
      </form>
    </div>
  );
}
