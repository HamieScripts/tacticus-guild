(function () {
  function initialize() {
    const host = window.location.hostname.toLowerCase();
    const isLocal = window.location.protocol === 'file:' || !host
      || ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'].includes(host)
      || host.endsWith('.local');
    document.querySelectorAll('[data-prod-hidden]').forEach(element => {
      element.hidden = !isLocal;
      element.style.display = isLocal ? '' : 'none';
      if (isLocal) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', 'true');
    });

    const overlay = document.getElementById('mobile-nav-overlay') || (() => {
      const element = document.createElement('div');
      element.id = 'mobile-nav-overlay';
      element.className = 'fixed inset-0 z-50 hidden bg-slate-950/60 md:hidden';
      document.body.appendChild(element);
      return element;
    })();
    const buttons = document.querySelectorAll('.site-header-menu-button');
    const navs = document.querySelectorAll('.site-header-nav');
    function setOpen(open) {
      buttons.forEach(button => button.setAttribute('aria-expanded', String(open)));
      navs.forEach(nav => nav.classList.toggle('is-open', open));
      overlay.classList.toggle('hidden', !open);
      overlay.classList.toggle('is-visible', open);
    }
    buttons.forEach(button => {
      const nav = document.getElementById(button.getAttribute('aria-controls'));
      if (!nav) return;
      button.addEventListener('click', event => {
        event.stopPropagation();
        setOpen(!nav.classList.contains('is-open'));
      });
    });
    overlay.addEventListener('click', () => setOpen(false));
    document.addEventListener('click', event => {
      if (!event.target.closest('.site-header-nav') && !event.target.closest('.site-header-menu-button')) {
        setOpen(false);
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') setOpen(false);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
