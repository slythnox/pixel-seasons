/**
 * Minimal, dark, unobtrusive UI controller for season selection, playback,
 * pixel density, halftone intensity/radius, quality preset, and fullscreen mode.
 */

export function initControls(callbacks) {
  const hud = document.getElementById('hud');
  const showHudPill = document.getElementById('btn-show-hud');
  const seasonButtons = Array.from(document.querySelectorAll('.season-btn'));
  const playPauseBtn = document.getElementById('btn-play-pause');
  const settingsBtn = document.getElementById('btn-settings');
  const settingsPopover = document.getElementById('settings-popover');
  const fullscreenBtn = document.getElementById('btn-fullscreen');
  const hideHudBtn = document.getElementById('btn-hide-hud');

  const speedInput = document.getElementById('ctrl-speed');
  const speedOut = document.getElementById('out-speed');

  const pixelInput = document.getElementById('ctrl-pixel');
  const pixelOut = document.getElementById('out-pixel');

  const halftoneInput = document.getElementById('ctrl-halftone');
  const halftoneOut = document.getElementById('out-halftone');

  const dotRadiusInput = document.getElementById('ctrl-dot-radius');
  const dotRadiusOut = document.getElementById('out-dot-radius');

  const qualitySelect = document.getElementById('ctrl-quality');

  let paused = false;

  function selectSeason(seasonId) {
    seasonButtons.forEach((btn) => {
      const active = btn.dataset.season === seasonId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    callbacks.onSeasonChange(seasonId);
  }

  function togglePlayPause() {
    paused = !paused;
    playPauseBtn.classList.toggle('is-paused', paused);
    playPauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    playPauseBtn.setAttribute('aria-label', paused ? 'Resume animation' : 'Pause animation');
    callbacks.onPauseChange(paused);
  }

  function toggleSettings() {
    const isOpen = !settingsPopover.hidden;
    settingsPopover.hidden = isOpen;
    settingsBtn.classList.toggle('is-active', !isOpen);
    settingsBtn.setAttribute('aria-expanded', !isOpen ? 'true' : 'false');
  }

  function setHudHidden(hidden) {
    hud.classList.toggle('is-hidden', hidden);
    showHudPill.hidden = !hidden;
    if (hidden) {
      settingsPopover.hidden = true;
      settingsBtn.classList.remove('is-active');
      settingsBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      }
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  document.addEventListener('fullscreenchange', () => {
    const isFs = Boolean(document.fullscreenElement);
    fullscreenBtn.classList.toggle('is-fullscreen', isFs);
    fullscreenBtn.classList.toggle('is-active', isFs);
  });

  seasonButtons.forEach((btn) => {
    btn.addEventListener('click', () => selectSeason(btn.dataset.season));
  });

  playPauseBtn.addEventListener('click', togglePlayPause);
  settingsBtn.addEventListener('click', toggleSettings);
  fullscreenBtn.addEventListener('click', toggleFullscreen);
  hideHudBtn.addEventListener('click', () => setHudHidden(true));
  showHudPill.addEventListener('click', () => setHudHidden(false));

  speedInput.addEventListener('input', () => {
    const val = parseFloat(speedInput.value);
    speedOut.textContent = `${val.toFixed(2).replace(/0$/, '')}x`;
    callbacks.onSpeedChange(val);
  });

  pixelInput.addEventListener('input', () => {
    const val = parseInt(pixelInput.value, 10);
    pixelOut.textContent = `${val}px`;
    callbacks.onPixelSizeChange(val);
  });

  halftoneInput.addEventListener('input', () => {
    const val = parseFloat(halftoneInput.value);
    halftoneOut.textContent = `${Math.round(val * 100)}%`;
    callbacks.onHalftoneChange(val);
  });

  dotRadiusInput.addEventListener('input', () => {
    const val = parseFloat(dotRadiusInput.value);
    dotRadiusOut.textContent = val.toFixed(2);
    callbacks.onDotRadiusChange(val);
  });

  qualitySelect.addEventListener('change', () => {
    callbacks.onQualityChange(qualitySelect.value);
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === '1') {
      selectSeason('autumn');
    } else if (e.key === '2') {
      selectSeason('summer');
    } else if (e.key === '3') {
      selectSeason('winter');
    } else if (e.key === 'f' || e.key === 'F') {
      toggleFullscreen();
    } else if (e.key === 'h' || e.key === 'H') {
      setHudHidden(!hud.classList.contains('is-hidden'));
    }
  });

  if (window.matchMedia('(max-width: 768px)').matches) {
    qualitySelect.value = 'balanced';
    callbacks.onQualityChange('balanced');
  }
}
