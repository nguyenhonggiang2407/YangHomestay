(function () {
  'use strict';
  window.YangGallery = {
    mount: function (gallery, name) {
      var UI = window.YangUI;
      if (!gallery.length || !window.HTMLDialogElement) return;
      var index = 0;
      var trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'gallery-open btn btn-light';
      trigger.textContent = 'Xem bộ ảnh · ' + gallery.length;
      trigger.setAttribute('aria-haspopup', 'dialog');
      document.getElementById('hero-img').after(trigger);
      var dialog = document.createElement('dialog');
      dialog.className = 'tour-dialog';
      dialog.setAttribute('aria-labelledby', 'tour-title');
      dialog.innerHTML = '<div class="tour-top"><div><span class="tour-kicker">YANG / KHÔNG GIAN LƯU TRÚ</span><h2 id="tour-title">' + UI.esc(name) + '</h2></div><button type="button" class="tour-close" aria-label="Đóng bộ ảnh">Đóng ×</button></div><div class="tour-stage"><img id="tour-image" alt=""></div><div class="tour-bottom"><button type="button" class="tour-prev" aria-label="Ảnh trước">←</button><div class="tour-description" aria-live="polite" aria-atomic="true"><span id="tour-count"></span><p id="tour-caption"></p></div><button type="button" class="tour-next" aria-label="Ảnh tiếp theo">→</button><button type="button" class="tour-zoom" aria-pressed="false">Phóng to</button></div>';
      document.body.appendChild(dialog);
      var image = dialog.querySelector('#tour-image');
      image.src = window.assetUrl(gallery[0].image_url);
      image.alt = gallery[0].caption || name;
      var stage = dialog.querySelector('.tour-stage');
      stage.tabIndex = 0;
      stage.setAttribute('role', 'region');
      stage.setAttribute('aria-label', 'Ảnh homestay. Khi phóng to, dùng phím mũi tên để cuộn xem ảnh.');
      var zoom = dialog.querySelector('.tour-zoom');
      var before = dialog.querySelector('.tour-prev');
      var next = dialog.querySelector('.tour-next');
      before.disabled = next.disabled = gallery.length < 2;
      function resetZoom() {
        stage.classList.remove('zoomed');
        stage.scrollTop = stage.scrollLeft = 0;
        zoom.setAttribute('aria-pressed', 'false');
        zoom.textContent = 'Phóng to';
      }
      function show(value) {
        index = (value + gallery.length) % gallery.length;
        resetZoom();
        var photo = gallery[index];
        image.src = window.assetUrl(photo.image_url);
        image.alt = photo.caption || name;
        image.onerror = function () { image.onerror = null; image.src = window.assetUrl('assets/images/homestays/fallback/unit-fallback.jpg'); };
        dialog.querySelector('#tour-count').textContent = 'Ảnh ' + (index + 1) + ' / ' + gallery.length;
        dialog.querySelector('#tour-caption').textContent = photo.caption || name;
      }
      trigger.addEventListener('click', function () {
        show(index);
        dialog.showModal();
        document.body.classList.add('tour-is-open');
        dialog.querySelector('.tour-close').focus();
      });
      function closeGallery() {
        dialog.close();
        trigger.focus({ preventScroll: true });
      }
      dialog.querySelector('.tour-close').addEventListener('click', closeGallery);
      dialog.addEventListener('close', function () {
        document.body.classList.remove('tour-is-open');
        trigger.focus({ preventScroll: true });
      });
      before.addEventListener('click', function () { show(index - 1); });
      next.addEventListener('click', function () { show(index + 1); });
      dialog.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { event.preventDefault(); closeGallery(); return; }
        if (stage.classList.contains('zoomed') && event.target === stage) return;
        if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); }
        if (event.key === 'Home') { event.preventDefault(); show(0); }
        if (event.key === 'End') { event.preventDefault(); show(gallery.length - 1); }
      });
      zoom.addEventListener('click', function () {
        var enlarged = stage.classList.toggle('zoomed');
        zoom.setAttribute('aria-pressed', String(enlarged));
        zoom.textContent = enlarged ? 'Thu gọn' : 'Phóng to';
        if (enlarged) stage.focus();
      });
    }
  };
})();
