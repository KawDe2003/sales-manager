import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  UploadCloud, Download, Trash2, RefreshCw, ExternalLink,
  FileText, Image as ImageIcon, File, AlertCircle
} from 'lucide-react';
import { supabase, CANONICAL_SUPABASE_URL, CANONICAL_SUPABASE_ANON_KEY } from '../lib/supabase';
import { StoreContext } from '../context/StoreContext';
import { appConfirm } from '../utils/appDialog';

const BUCKET = 'temp-uploads';
const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const formatBytes = (bytes) => {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const isImageFile = (name = '') => /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(name);
const isPdfFile = (name = '') => /\.pdf$/i.test(name);

export default function TempFiles() {
  const { showNotification } = useContext(StoreContext);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // { fileName, current, total, percent, loaded, size }
  const [error, setError] = useState('');
  const [bucketMissing, setBucketMissing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef(null);

  const loadFiles = async () => {
    setLoading(true);
    setError('');
    setBucketMissing(false);
    try {
      const { data, error: listErr } = await supabase.storage
        .from(BUCKET)
        .list('', { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });

      if (listErr) {
        if (/bucket not found|does not exist/i.test(listErr.message)) {
          setBucketMissing(true);
        }
        throw listErr;
      }

      const items = (data || [])
        .filter(f => f.name && f.name !== '.emptyFolderPlaceholder')
        .map(f => {
          const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(f.name);
          return {
            name: f.name,
            displayName: f.name.replace(/^\d+_/, ''),
            size: f.metadata?.size || 0,
            createdAt: f.created_at || f.updated_at || null,
            url: pub?.publicUrl || ''
          };
        });
      setFiles(items);
    } catch (err) {
      setError(err.message || 'Unable to load temporary files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
  }, []);

  const uploadSingleWithProgress = async (file, path, current, total) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token || CANONICAL_SUPABASE_ANON_KEY;
    const url = `${CANONICAL_SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURIComponent(path)}`;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('apikey', CANONICAL_SUPABASE_ANON_KEY);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('x-upsert', 'false');
      if (file.type) xhr.setRequestHeader('Content-Type', file.type);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) {
          const percent = Math.round((evt.loaded / evt.total) * 100);
          setUploadProgress({
            fileName: file.name,
            current,
            total,
            percent,
            loaded: evt.loaded,
            size: evt.total
          });
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          let msg = `Upload failed (${xhr.status})`;
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (parsed?.message || parsed?.error) msg = parsed.message || parsed.error;
          } catch {}
          reject(new Error(msg));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.send(file);
    });
  };

  const uploadFiles = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (selected.length === 0) return;

    setUploading(true);
    setError('');
    let uploaded = 0;
    try {
      for (let i = 0; i < selected.length; i++) {
        const file = selected[i];
        if (file.size > MAX_SIZE_BYTES) {
          showNotification(`${file.name} exceeds 25 MB limit.`, 'error');
          continue;
        }
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${Date.now()}_${safeName}`;
        setUploadProgress({
          fileName: file.name,
          current: i + 1,
          total: selected.length,
          percent: 0,
          loaded: 0,
          size: file.size
        });
        try {
          await uploadSingleWithProgress(file, path, i + 1, selected.length);
        } catch (upErr) {
          if (/bucket not found|does not exist/i.test(upErr.message)) {
            setBucketMissing(true);
          }
          throw upErr;
        }
        uploaded += 1;
      }
      if (uploaded > 0) {
        showNotification(`Uploaded ${uploaded} file${uploaded > 1 ? 's' : ''}!`, 'success');
        await loadFiles();
      }
    } catch (err) {
      setError(err.message || 'Upload failed.');
      showNotification(err.message || 'Upload failed.', 'error');
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDownload = async (file) => {
    try {
      const { data, error: dlErr } = await supabase.storage.from(BUCKET).download(file.name);
      if (dlErr) throw dlErr;
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.displayName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      showNotification(err.message || 'Download failed.', 'error');
    }
  };

  const handleDelete = async (file) => {
    const ok = await appConfirm({
      title: 'Delete Temporary File',
      message: `Delete "${file.displayName}" permanently?`,
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      const { error: delErr } = await supabase.storage.from(BUCKET).remove([file.name]);
      if (delErr) throw delErr;
      setFiles(prev => prev.filter(f => f.name !== file.name));
      showNotification(`Deleted ${file.displayName}`, 'success');
    } catch (err) {
      showNotification(err.message || 'Delete failed.', 'error');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    uploadFiles(e.dataTransfer.files);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <UploadCloud size={22} color="var(--accent)" />
            Temp Files
          </h1>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Upload photos or documents from your phone and download them directly on Windows.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadFiles}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Dropzone */}
      <div
        className="glass-panel"
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        style={{
          padding: '28px 20px',
          textAlign: 'center',
          cursor: uploading ? 'wait' : 'pointer',
          borderStyle: 'dashed',
          borderWidth: '2px',
          borderColor: dragActive ? 'var(--accent)' : 'var(--border)',
          background: dragActive ? 'color-mix(in srgb, var(--accent) 8%, var(--surface))' : 'var(--surface)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px'
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => uploadFiles(e.target.files)}
        />
        <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'color-mix(in srgb, var(--accent) 14%, transparent)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <UploadCloud size={24} />
        </div>
        <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)' }}>
          {uploading ? 'Uploading...' : 'Tap to upload from phone or drop files here'}
        </div>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          Any file type (Photos, PDFs, Excel, Docs) • Max 25 MB per file
        </div>

        {uploadProgress && (
          <div style={{ width: '100%', maxWidth: '420px', marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-primary)', fontWeight: 600 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '70%' }}>
                {uploadProgress.total > 1 ? `(${uploadProgress.current}/${uploadProgress.total}) ` : ''}
                {uploadProgress.fileName}
              </span>
              <span style={{ color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                {uploadProgress.percent}%
              </span>
            </div>
            <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--surface-2)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${uploadProgress.percent}%`,
                  height: '100%',
                  borderRadius: '999px',
                  background: 'var(--accent)',
                  transition: 'width 0.12s linear'
                }}
              />
            </div>
            <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
              {formatBytes(uploadProgress.loaded)} / {formatBytes(uploadProgress.size)}
            </div>
          </div>
        )}
      </div>

      {/* Bucket Missing Setup Guide */}
      {bucketMissing && (
        <div className="glass-panel" style={{ padding: '16px', borderColor: 'rgba(245, 158, 11, 0.4)', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
          <AlertCircle size={18} color="#f59e0b" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
            <strong>One-time Supabase setup needed:</strong>
            <br />
            1. Open <strong>Supabase → Storage → New bucket</strong>
            <br />
            2. Name it <code>temp-uploads</code> and turn <strong>Public bucket</strong> ON
            <br />
            3. Add a policy allowing <code>anon</code> &amp; <code>authenticated</code> to <code>SELECT</code>, <code>INSERT</code>, and <code>DELETE</code> objects in <code>temp-uploads</code>, then tap <strong>Refresh</strong>.
          </div>
        </div>
      )}

      {error && !bucketMissing && (
        <div className="glass-panel" style={{ padding: '14px 16px', color: '#ef4444', fontSize: '0.84rem' }}>
          {error}
        </div>
      )}

      {/* Files Grid */}
      {loading ? (
        <div className="glass-panel" style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading uploaded files...
        </div>
      ) : files.length === 0 ? (
        <div className="glass-panel" style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
          No temporary files uploaded yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '12px' }}>
          {files.map(file => {
            const isImg = isImageFile(file.displayName);
            const isPdf = isPdfFile(file.displayName);
            return (
              <div key={file.name} className="glass-panel" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ height: '130px', background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottom: '1px solid var(--border)' }}>
                  {isImg && file.url ? (
                    <img src={file.url} alt={file.displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : isPdf ? (
                    <FileText size={38} color="#ef4444" />
                  ) : isImg ? (
                    <ImageIcon size={38} color="var(--accent)" />
                  ) : (
                    <File size={38} color="var(--text-muted)" />
                  )}
                </div>

                <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                    {file.displayName}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {formatBytes(file.size)}
                    {file.createdAt ? ` • ${new Date(file.createdAt).toLocaleString()}` : ''}
                  </div>

                  <div style={{ display: 'flex', gap: '6px', marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleDownload(file)}
                      style={{ flex: 1, padding: '6px 10px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                    >
                      <Download size={13} /> Download
                    </button>
                    {file.url && (
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                        title="Open in new tab"
                        aria-label="Open in new tab"
                        style={{ padding: '6px 9px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleDelete(file)}
                      title="Delete file"
                      aria-label="Delete file"
                      style={{ padding: '6px 9px', color: '#ef4444' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
