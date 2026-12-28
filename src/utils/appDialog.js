/**
 * Theme-matched in-app confirmation modal (replaces native browser window.confirm).
 * Works cleanly inside both React components and async context helpers.
 */
export function appConfirm({
  title = 'Please Confirm',
  message = 'Are you sure you want to continue?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = false
} = {}) {
  return new Promise((resolve) => {
    const existing = document.getElementById('seynex-app-confirm-root');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'seynex-app-confirm-root';
    backdrop.className = 'app-modal-backdrop';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:2000000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,10,16,0.72);';

    const dialog = document.createElement('div');
    dialog.className = 'app-modal-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.style.cssText = [
      'width:100%',
      'max-width:440px',
      'background:var(--surface, #1c212c)',
      'border:1px solid var(--border, rgba(255,255,255,0.12))',
      'border-radius:16px',
      'overflow:hidden',
      'box-shadow:0 24px 60px -12px rgba(0,0,0,0.55)',
      'display:flex',
      'flex-direction:column',
      'font-family:var(--font-sans, sans-serif)'
    ].join(';');

    const header = document.createElement('div');
    header.style.cssText = 'padding:16px 20px;border-bottom:1px solid var(--border, rgba(255,255,255,0.1));background:var(--surface-2, #242a38);font-weight:800;font-size:1.02rem;color:var(--text-primary, #f8fafc);';
    header.textContent = title;

    const body = document.createElement('div');
    body.style.cssText = 'padding:18px 20px;font-size:0.88rem;line-height:1.55;color:var(--text-secondary, #b0b8c8);white-space:pre-wrap;word-break:break-word;max-height:55vh;overflow-y:auto;';
    body.textContent = message;

    const footer = document.createElement('div');
    footer.style.cssText = 'padding:12px 20px;border-top:1px solid var(--border, rgba(255,255,255,0.1));background:var(--surface-2, #242a38);display:flex;justify-content:flex-end;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = cancelText;
    cancelBtn.style.cssText = 'padding:8px 16px;font-size:0.84rem;font-weight:700;border-radius:10px;cursor:pointer;';

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    okBtn.textContent = confirmText;
    okBtn.style.cssText = `padding:8px 18px;font-size:0.84rem;font-weight:700;border-radius:10px;cursor:pointer;border:none;color:#fff;background:${danger ? '#ef4444' : 'var(--accent, #0284c7)'};`;

    const cleanup = (result) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(result);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') cleanup(false);
      if (e.key === 'Enter') cleanup(true);
    };

    cancelBtn.onclick = () => cleanup(false);
    okBtn.onclick = () => cleanup(true);
    backdrop.onclick = (e) => { if (e.target === backdrop) cleanup(false); };
    document.addEventListener('keydown', onKey);

    footer.appendChild(cancelBtn);
    footer.appendChild(okBtn);
    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    okBtn.focus();
  });
}
