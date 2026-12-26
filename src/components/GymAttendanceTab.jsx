import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Download, Printer } from 'lucide-react';
import CustomSelect from './CustomSelect';
import { downloadFriendlyCSV, excelPhone, prettyDate, prettyTime } from '../utils/csvExport';

const getToday = () => new Date().toISOString().split('T')[0];
const getDaysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

export default function GymAttendanceTab() {
  const [gyms, setGyms] = useState([]);
  const [selectedGym, setSelectedGym] = useState('');
  const [fromDate, setFromDate] = useState(() => getDaysAgo(7));
  const [toDate, setToDate] = useState(() => getToday());
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ totalCheckIns: 0, uniqueMembers: 0, activeDays: 0 });
  const [viewMode, setViewMode] = useState('summary'); // 'summary' | 'full'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReport = async (sub = selectedGym, from = fromDate, to = toDate) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (sub) qs.set('subdomain', sub);
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await fetch(`/api/gym-attendance?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to load attendance report');
      setGyms(data.gyms || []);
      if (!sub && data.selectedSubdomain) setSelectedGym(data.selectedSubdomain);
      setSummary(data.summary || { totalCheckIns: 0, uniqueMembers: 0, activeDays: 0 });
      setRecords(data.records || []);
    } catch (err) {
      setError(err.message || 'Unable to load attendance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport(selectedGym, fromDate, toDate);
  }, [selectedGym]);

  const gymOptions = useMemo(
    () => gyms.map(g => ({ value: g.subdomain, label: `${g.name} (${g.subdomain})` })),
    [gyms]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(r =>
      String(r.memberName || '').toLowerCase().includes(q) ||
      String(r.memberPhone || '').toLowerCase().includes(q) ||
      String(r.memberId || '').includes(q) ||
      String(r.deviceAttendanceId || '').toLowerCase().includes(q)
    );
  }, [records, search]);

  const toLocalDateKey = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const dailySummaryRows = useMemo(() => {
    const map = new Map();
    for (const r of filtered) {
      if (!r.timestamp) continue;
      const d = new Date(r.timestamp);
      if (isNaN(d.getTime())) continue;
      const dateKey = toLocalDateKey(d);
      const key = `${dateKey}_${r.memberId}`;
      const ms = d.getTime();
      if (!map.has(key)) {
        map.set(key, {
          key,
          date: dateKey,
          memberId: r.memberId,
          memberName: r.memberName || `Member #${r.memberId}`,
          memberPhone: r.memberPhone || '',
          inMs: ms,
          outMs: ms,
          inRef: r.deviceAttendanceId || '',
          outRef: r.deviceAttendanceId || '',
          scans: 1
        });
      } else {
        const entry = map.get(key);
        if (ms < entry.inMs) {
          entry.inMs = ms;
          entry.inRef = r.deviceAttendanceId || '';
        }
        if (ms > entry.outMs) {
          entry.outMs = ms;
          entry.outRef = r.deviceAttendanceId || '';
        }
        entry.scans += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.inMs - a.inMs;
    });
  }, [filtered]);

  const formatTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const formatDuration = (inMs, outMs, scans = 2) => {
    const diffSec = Math.round((outMs - inMs) / 1000);
    if (scans <= 1 || diffSec <= 0) return '-';
    if (diffSec < 60) return `${diffSec}s`;
    const diffMin = Math.floor(diffSec / 60);
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  };

  const handleExportCSV = () => {
    const gymLabel = (gyms.find(g => g.subdomain === selectedGym)?.name || selectedGym || 'Gym').replace(/[^a-zA-Z0-9]+/g, '_');
    if (viewMode === 'summary') {
      downloadFriendlyCSV({
        filename: `${gymLabel}_Attendance_Summary_${fromDate}_to_${toDate}.csv`,
        headers: ['#', 'Date', 'Member ID', 'Member Name', 'Phone Number', 'In Time', 'Out Time', 'Duration', 'Total Punches'],
        rows: dailySummaryRows.map((s, idx) => [
          idx + 1,
          prettyDate(s.date),
          s.memberId || '',
          s.memberName,
          excelPhone(s.memberPhone),
          prettyTime(s.inMs),
          s.scans > 1 ? prettyTime(s.outMs) : 'Single punch',
          s.scans > 1 ? formatDuration(s.inMs, s.outMs, s.scans) : '',
          s.scans
        ]),
        footerRows: [
          ['Report Range', `${prettyDate(fromDate)} to ${prettyDate(toDate)}`],
          ['Total Entries', dailySummaryRows.length],
          ['Total Check-ins', summary.totalCheckIns],
          ['Unique Members', summary.uniqueMembers]
        ]
      });
    } else {
      downloadFriendlyCSV({
        filename: `${gymLabel}_Attendance_Full_Logs_${fromDate}_to_${toDate}.csv`,
        headers: ['#', 'Date', 'Time', 'Member ID', 'Member Name', 'Phone Number', 'Device Ref'],
        rows: filtered.map((r, idx) => [
          idx + 1,
          prettyDate(r.timestamp),
          prettyTime(r.timestamp),
          r.memberId || '',
          r.memberName || `Member #${r.memberId}`,
          excelPhone(r.memberPhone),
          r.deviceAttendanceId || ''
        ]),
        footerRows: [
          ['Report Range', `${prettyDate(fromDate)} to ${prettyDate(toDate)}`],
          ['Total Scans', filtered.length]
        ]
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Filters */}
      <div className="glass-panel" style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', alignItems: 'end' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
            SELECT GYM
          </label>
          <CustomSelect value={selectedGym} onChange={setSelectedGym} options={gymOptions} placeholder="Select gym" />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
            FROM DATE
          </label>
          <input type="date" className="form-input" value={fromDate} onChange={e => setFromDate(e.target.value)} style={{ width: '100%' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
            TO DATE
          </label>
          <input type="date" className="form-input" value={toDate} onChange={e => setToDate(e.target.value)} style={{ width: '100%' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>
            SEARCH
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Name, phone, ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ paddingLeft: '32px', width: '100%' }}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => fetchReport(selectedGym, fromDate, toDate)}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} /> {loading ? 'Loading...' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleExportCSV} disabled={filtered.length === 0} title="Export CSV">
            <Download size={14} /> CSV
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()} disabled={filtered.length === 0} title="Print Report">
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="dash-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <div className="dash-kpi-card">
          <div className="dash-kpi-label">Total Check-ins</div>
          <div className="dash-kpi-value">{summary.totalCheckIns.toLocaleString()}</div>
        </div>
        <div className="dash-kpi-card">
          <div className="dash-kpi-label">Unique Members</div>
          <div className="dash-kpi-value" style={{ color: '#10b981' }}>{summary.uniqueMembers.toLocaleString()}</div>
        </div>
        <div className="dash-kpi-card">
          <div className="dash-kpi-label">Active Days</div>
          <div className="dash-kpi-value" style={{ color: 'var(--accent)' }}>{summary.activeDays}</div>
        </div>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '14px 16px', color: '#ef4444' }}>
          {error}
        </div>
      )}

      {/* View Mode Switcher */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div className="dash-segmented">
          <button
            type="button"
            onClick={() => setViewMode('summary')}
            className={`dash-seg-btn ${viewMode === 'summary' ? 'active' : ''}`}
          >
            Attendance Summary (In / Out)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('full')}
            className={`dash-seg-btn ${viewMode === 'full' ? 'active' : ''}`}
          >
            Full Logs ({filtered.length})
          </button>
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          {viewMode === 'summary'
            ? `${dailySummaryRows.length} member-day entries`
            : `${filtered.length} total scans`}
        </span>
      </div>

      {/* Attendance Table */}
      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        {viewMode === 'summary' ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.73rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '11px 14px' }}>Date</th>
                <th style={{ padding: '11px 14px' }}>Member</th>
                <th style={{ padding: '11px 14px' }}>In Time</th>
                <th style={{ padding: '11px 14px' }}>Out Time</th>
                <th style={{ padding: '11px 14px' }}>Duration</th>
                <th style={{ padding: '11px 14px', textAlign: 'right' }}>Scans</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading attendance summary...</td>
                </tr>
              ) : dailySummaryRows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>No attendance records found in this date range.</td>
                </tr>
              ) : (
                dailySummaryRows.map(s => (
                  <tr key={s.key} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 600 }}>{s.date}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ fontWeight: 600 }}>{s.memberName}</div>
                      {s.memberPhone && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{s.memberPhone}</div>}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 700, color: '#10b981' }}>
                      <div>{formatTime(s.inMs)}</div>
                      {s.inRef && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 500, fontFamily: 'var(--font-mono)' }}>Ref: {s.inRef}</div>}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 700, color: s.scans > 1 ? '#f59e0b' : 'var(--text-muted)' }}>
                      <div>{s.scans > 1 ? formatTime(s.outMs) : '—'}</div>
                      {s.scans > 1 && s.outRef && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 500, fontFamily: 'var(--font-mono)' }}>Ref: {s.outRef}</div>}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {formatDuration(s.inMs, s.outMs, s.scans)}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', color: 'var(--text-muted)' }}>{s.scans}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.73rem', textTransform: 'uppercase' }}>
              <th style={{ padding: '11px 14px' }}>Date &amp; Time</th>
              <th style={{ padding: '11px 14px' }}>Member</th>
              <th style={{ padding: '11px 14px' }}>Phone</th>
              <th style={{ padding: '11px 14px' }}>Member ID</th>
              <th style={{ padding: '11px 14px' }}>Device Ref</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading attendance report...</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>No attendance records found in this date range.</td>
              </tr>
            ) : (
              filtered.map(r => (
                <tr key={r.attendanceId} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 600 }}>
                    {r.timestamp ? new Date(r.timestamp).toLocaleString() : '—'}
                  </td>
                  <td style={{ padding: '10px 14px', fontWeight: 600 }}>{r.memberName || `Member #${r.memberId}`}</td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{r.memberPhone || '—'}</td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>#{r.memberId}</td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                    {r.deviceAttendanceId || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        )}
      </div>
    </div>
  );
}
