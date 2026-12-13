const WEBAPP_URL = 'https://hisaab-lyart-two.vercel.app';
const FALLBACK_APK_URL = 'https://github.com/Meghraj-6093/Hisaab/releases/latest/download/hisaab.apk';
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

(function () {
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);

  const raw = new URLSearchParams(location.search).get('code') || '';
  const code = raw.replace(/\s/g, '').toUpperCase();
  const valid = CODE_RE.test(code);

  const codeDisplay = document.getElementById('code-display');
  const brokenMsg = document.getElementById('broken-msg');
  const validSection = document.getElementById('valid-section');
  const invalidSection = document.getElementById('invalid-section');
  const copyBtn = document.getElementById('copy-btn');
  const copyToast = document.getElementById('copy-toast');
  const openAndroidBtn = document.getElementById('open-android-btn');
  const downloadApkLink = document.getElementById('download-apk-link');
  const openWebBtn = document.getElementById('open-web-btn');
  const manualInput = document.getElementById('manual-code');
  const manualGoBtn = document.getElementById('manual-go-btn');

  function applyCode(c) {
    if (codeDisplay) codeDisplay.textContent = c;
    if (openAndroidBtn) {
      const intent =
        'intent://join?code=' +
        encodeURIComponent(c) +
        '#Intent;scheme=hisaab;package=com.meghraj.hisaab;end';
      openAndroidBtn.setAttribute('href', intent);
    }
    if (openWebBtn) {
      openWebBtn.setAttribute('href', WEBAPP_URL + '/join?code=' + encodeURIComponent(c));
    }
  }

  if (downloadApkLink) {
    downloadApkLink.setAttribute('href', FALLBACK_APK_URL);
    fetch('/latest.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.apk_url) {
          downloadApkLink.setAttribute('href', data.apk_url);
        }
      })
      .catch(() => {});
  }

  if (valid) {
    applyCode(code);
    if (validSection) validSection.classList.remove('hidden');
    if (invalidSection) invalidSection.classList.add('hidden');
    if (isAndroid && openAndroidBtn && openWebBtn) {
      openAndroidBtn.classList.remove('hidden');
      openWebBtn.classList.remove('btn-primary');
      openWebBtn.classList.add('btn-secondary');
    } else if (openAndroidBtn) {
      openAndroidBtn.classList.add('hidden');
    }
  } else {
    if (validSection) validSection.classList.add('hidden');
    if (invalidSection) invalidSection.classList.remove('hidden');
    if (brokenMsg) {
      brokenMsg.textContent = raw
        ? 'This invite link looks broken. Ask for the 6-character code.'
        : 'Enter the 6-character room code from your friend.';
    }
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      if (!valid) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => {
          if (copyToast) copyToast.textContent = 'Code copied';
        }).catch(() => {});
      }
    });
  }

  if (manualInput && manualGoBtn) {
    manualInput.addEventListener('input', () => {
      manualInput.value = manualInput.value
        .replace(/\s/g, '')
        .toUpperCase()
        .replace(/[^A-HJ-NP-Z2-9]/g, '')
        .slice(0, 6);
    });

    manualGoBtn.addEventListener('click', () => {
      const next = (manualInput.value || '').replace(/\s/g, '').toUpperCase();
      if (!CODE_RE.test(next)) {
        if (brokenMsg) brokenMsg.textContent = 'Enter a valid 6-character code.';
        return;
      }
      location.search = '?code=' + encodeURIComponent(next);
    });
  }
})();
