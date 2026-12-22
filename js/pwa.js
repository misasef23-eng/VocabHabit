let deferredPrompt = null;

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function showInstallGuide() {
  const infoModal = document.getElementById('info-modal');
  const infoTitle = document.getElementById('info-modal-title');
  const infoBody = document.getElementById('info-modal-body');
  if (!infoModal || !infoTitle || !infoBody) return;

  infoTitle.textContent = 'Cài SAMEE Quiz như một ứng dụng';
  infoBody.innerHTML = isIos()
    ? `
      <ol style="padding-left:20px; margin:8px 0;">
        <li style="margin-bottom:8px;">Mở trang này bằng trình duyệt <strong>Safari</strong> trên iPhone / iPad.</li>
        <li style="margin-bottom:8px;">Bấm biểu tượng <strong>Chia sẻ (Share)</strong> ở thanh công cụ phía dưới.</li>
        <li style="margin-bottom:8px;">Chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.</li>
        <li>Bấm <strong>Thêm</strong> để mở nhanh SAMEE Quiz ngay từ màn hình chính.</li>
      </ol>
    `
    : `
      <ol style="padding-left:20px; margin:8px 0;">
        <li style="margin-bottom:8px;">Mở trang này bằng trình duyệt <strong>Chrome</strong> hoặc <strong>Edge</strong>.</li>
        <li style="margin-bottom:8px;">Bấm biểu tượng <strong>Cài đặt</strong> trên thanh địa chỉ (hoặc menu <strong>⋮ → Cài đặt ứng dụng</strong> trên điện thoại Android).</li>
        <li>Xác nhận <strong>Cài đặt</strong> để sử dụng thuận tiện ngay trên màn hình chính.</li>
      </ol>
    `;
  infoModal.classList.remove('hidden');
}

export function initPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('[SAMEE Quiz] Service Worker registration failed:', err);
      });
    });
  }

  const installBtn = document.getElementById('pwa-install-btn');
  const footerInstallBtn = document.getElementById('footer-install-btn');

  if (footerInstallBtn) {
    footerInstallBtn.addEventListener('click', async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        if (installBtn) installBtn.classList.add('hidden');
        return;
      }
      showInstallGuide();
    });
  }

  if (!installBtn || isStandalone()) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.classList.add('hidden');
  });

  if (isIos()) {
    installBtn.classList.remove('hidden');
  }

  installBtn.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        installBtn.classList.add('hidden');
      }
      deferredPrompt = null;
      return;
    }
    showInstallGuide();
  });
}
