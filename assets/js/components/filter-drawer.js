export function filterDrawer() {
  const panel = document.querySelector('.filter-panel');
  const opener = document.getElementById('filter-open');
  if (!panel || !opener || typeof HTMLDialogElement === 'undefined') return () => {};
  const anchor = document.createComment('Original filter location');
  panel.style.removeProperty('display'); opener.setAttribute('aria-expanded', 'false');
  panel.before(anchor);
  const dialog = document.createElement('dialog');
  dialog.id = 'filters-dialog'; opener.setAttribute('aria-controls', dialog.id);
  dialog.className = 'filter-drawer'; dialog.setAttribute('aria-labelledby', 'filter-drawer-title');
  dialog.innerHTML = '<div class="drawer-toolbar"><h2 id="filter-drawer-title">Bộ lọc</h2><button type="button" aria-label="Đóng bộ lọc">×</button></div>';
  document.body.append(dialog);
  opener.hidden = false; document.body.classList.add('filter-enhanced');
  const controller = new AbortController(); const opts = { signal: controller.signal };
  opener.addEventListener('click', () => { dialog.append(panel); dialog.showModal(); opener.setAttribute('aria-expanded', 'true'); }, opts);
  dialog.querySelector('button').addEventListener('click', () => dialog.close(), opts);
  dialog.addEventListener('click', event => { if (event.target === dialog && event.offsetX < 0) dialog.close(); }, opts);
  dialog.addEventListener('close', () => { anchor.after(panel); opener.setAttribute('aria-expanded', 'false'); opener.focus({ preventScroll:true }); }, opts);
  panel.querySelector('#btn-apply')?.addEventListener('click', () => {
    if (dialog.open && !document.getElementById('filter-error')?.textContent) dialog.close();
  }, opts);
  const wide = matchMedia('(min-width: 901px)');
  const resize = () => { if (wide.matches && dialog.open) dialog.close(); };
  wide.addEventListener('change', resize);
  return () => { if (dialog.open) dialog.close(); anchor.after(panel); controller.abort(); wide.removeEventListener('change', resize); dialog.remove(); anchor.remove(); document.body.classList.remove('filter-enhanced'); opener.hidden = true; };
}
