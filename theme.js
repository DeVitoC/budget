// Color scheme for this phone only. Runs before the page draws, so it never flashes the wrong colors.
(() => {
  const bars = { forest:'#173f35', ocean:'#123a5c', plum:'#43265f', graphite:'#2b2f33' };
  globalThis.setTheme = t => {
    if (!bars[t]) t = 'forest';
    document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]').content = bars[t];
    try { localStorage.setItem('theme', t); } catch {}
  };
  let t; try { t = localStorage.getItem('theme'); } catch {}
  setTheme(t);
})();
