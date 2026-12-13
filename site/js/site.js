const WEBAPP_URL = 'https://hisaab-lyart-two.vercel.app';
const FALLBACK_APK_URL = 'https://github.com/Meghraj-6093/Hisaab/releases/latest/download/hisaab.apk';

(function () {
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  const cards = document.getElementById('cards');
  const androidCard = document.getElementById('android-card');
  const iphoneCard = document.getElementById('iphone-card');
  const apkBtn = document.getElementById('apk-btn');
  const iphoneBtn = document.getElementById('iphone-btn');
  const versionLine = document.getElementById('version-line');
  const footerVersion = document.getElementById('footer-version');

  if (iphoneBtn) {
    iphoneBtn.setAttribute('href', WEBAPP_URL);
  }
  if (apkBtn) {
    apkBtn.setAttribute('href', FALLBACK_APK_URL);
  }

  if (cards && androidCard && iphoneCard) {
    if (isIOS) {
      iphoneCard.classList.add('highlight');
      cards.insertBefore(iphoneCard, androidCard);
    } else if (isAndroid) {
      androidCard.classList.add('highlight');
    }
  }

  fetch('/latest.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      if (data.apk_url && apkBtn) {
        apkBtn.setAttribute('href', data.apk_url);
      }
      if (data.versionName && versionLine) {
        versionLine.textContent = 'Version ' + data.versionName;
      }
      if (data.versionName && footerVersion) {
        footerVersion.textContent = 'Version ' + data.versionName;
      }
    })
    .catch(() => {});
})();
