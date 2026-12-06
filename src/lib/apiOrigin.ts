const firebaseHosts = new Set(['crmosone-dev.web.app', 'crmosone-dev.firebaseapp.com']);

export const apiOrigin =
  typeof window !== 'undefined' && firebaseHosts.has(window.location.hostname)
    ? 'https://crmos.pages.dev'
    : '';
