// Email providers anyone can get an address at. The wizard never suggests one as an allowed domain: people at an allowed
// domain join without approval, so it would open the server to everyone with such an address. Not a complete list; an
// admin can still type any domain.
const publicEmailDomains: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'rocketmail.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'web.de',
  'mail.com',
  'mail.ru',
  'yandex.com',
  'yandex.ru',
  'zoho.com',
  'fastmail.com',
  'hey.com',
  'tutanota.com',
  'tuta.com',
  'qq.com',
  '163.com',
  '126.com',
  'naver.com',
]);

// Providers with one domain per country, such as yahoo.co.uk or hotmail.fr.
const perCountry = /^(yahoo|hotmail|outlook|live)\.([a-z]{2}|com?\.[a-z]{2})$/;

export function isPublicEmailDomain(domain: string): boolean {
  const name = domain.trim().toLowerCase();
  return publicEmailDomains.has(name) || perCountry.test(name);
}
