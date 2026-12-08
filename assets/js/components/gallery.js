export function roomGallery() {
  const hero = document.getElementById('hero-img');
  const thumbs = document.getElementById('thumbs');
  if (!hero || !thumbs || typeof HTMLDialogElement === 'undefined') return () => {};
  const controller = new AbortController(); const opts = { signal: controller.signal };
  const opener = document.createElement('button');
  opener.type = 'button'; opener.className = 'gallery-open'; opener.textContent = 'Xem bộ ảnh ↗'; opener.hidden = true; opener.setAttribute('aria-haspopup','dialog');
  hero.after(opener); hero.parentElement.style.position = 'relative';
  // Keep the trigger with the image when the existing thumbnail handler replaces its content.
  function mount() { if (hero.querySelector('img')) { hero.append(opener); opener.hidden = false; } }
  const updates = new MutationObserver(() => { if (!hero.contains(opener)) mount(); });
  updates.observe(hero, { childList: true }); mount();
  const dialog = document.createElement('dialog');
  dialog.className = 'room-viewer'; dialog.setAttribute('aria-label', 'Bộ ảnh homestay');
  dialog.innerHTML = '<div class="viewer-toolbar"><span id="viewer-count" role="status"></span><div><button type="button" data-zoom aria-pressed="false">Phóng to</button> <button type="button" data-full>Toàn màn hình</button> <button type="button" data-close aria-label="Đóng bộ ảnh">×</button></div></div><figure class="viewer-stage"><img alt=""></figure><div class="viewer-controls"><button type="button" data-prev aria-label="Ảnh trước">←</button><p id="viewer-caption"></p><button type="button" data-next aria-label="Ảnh tiếp theo">→</button></div>';
  document.body.append(dialog);
  const stage = dialog.querySelector('.viewer-stage'); const image = stage.querySelector('img');
  stage.tabIndex = 0; stage.setAttribute('role','region');
  stage.setAttribute('aria-label','Ảnh homestay. Khi phóng to, dùng phím mũi tên để cuộn xem ảnh.');
  let index = 0; let photos = []; let pointerX = null;
  function show(next) {
    if (!photos.length) return;
    index = (next + photos.length) % photos.length;
    stage.classList.remove('is-zoomed'); stage.scrollTop = stage.scrollLeft = 0;
    dialog.querySelector('[data-zoom]').setAttribute('aria-pressed','false'); dialog.querySelector('[data-zoom]').textContent = 'Phóng to';
    image.onerror = () => { image.onerror = null; image.src = window.assetUrl('assets/images/homestays/fallback/unit-fallback.jpg'); };
    image.src = photos[index].src; image.alt = photos[index].caption;
    document.getElementById('viewer-caption').textContent = photos[index].caption;
    document.getElementById('viewer-count').textContent = (index + 1) + ' / ' + photos.length;
    dialog.querySelectorAll('[data-prev],[data-next]').forEach(button => { button.disabled = photos.length < 2; });
  }
  opener.addEventListener('click', () => {
    photos = [...thumbs.querySelectorAll('[data-img]')].map(el => ({ src:el.dataset.img, caption:el.dataset.caption || '' }));
    if (!photos.length) { const first = hero.querySelector('img'); if (first) photos = [{ src:first.src, caption:first.alt }]; }
    const active = thumbs.querySelector('.active'); index = active ? [...thumbs.children].indexOf(active) : 0;
    show(index); dialog.showModal(); dialog.querySelector('[data-close]').focus();
  }, opts);
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close(), opts);
  dialog.querySelector('[data-prev]').addEventListener('click', () => show(index - 1), opts);
  dialog.querySelector('[data-next]').addEventListener('click', () => show(index + 1), opts);
  dialog.querySelector('[data-zoom]').addEventListener('click', event => {
    const zoomed = stage.classList.toggle('is-zoomed'); event.currentTarget.setAttribute('aria-pressed', String(zoomed));
    event.currentTarget.textContent = zoomed ? 'Thu gọn' : 'Phóng to';
    if (zoomed) stage.focus();
  }, opts);
  const full = dialog.querySelector('[data-full]');
  if (!dialog.requestFullscreen) full.hidden = true;
  full.addEventListener('click', () => { const task = document.fullscreenElement ? document.exitFullscreen() : dialog.requestFullscreen(); task?.catch(() => { full.hidden = true; }); }, opts);
  dialog.addEventListener('keydown', event => {
    if (stage.classList.contains('is-zoomed') && event.target === stage) return;
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: photos.length - 1 };
    if (Object.hasOwn(moves, event.key)) { event.preventDefault(); show(moves[event.key]); }
  }, opts);
  stage.addEventListener('pointerdown', event => { pointerX = event.clientX; }, opts);
  stage.addEventListener('pointerup', event => { const distance = pointerX === null ? 0 : event.clientX - pointerX; pointerX = null; if (Math.abs(distance) > 45 && !stage.classList.contains('is-zoomed')) show(index + (distance < 0 ? 1 : -1)); }, opts);
  dialog.addEventListener('close', () => { if (document.fullscreenElement === dialog) document.exitFullscreen()?.catch(() => {}); opener.focus({ preventScroll:true }); }, opts);
  return () => { updates.disconnect(); controller.abort(); if (dialog.open) dialog.close(); dialog.remove(); opener.remove(); };
}
