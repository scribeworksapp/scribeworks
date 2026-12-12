import { describe, expect, it } from 'vitest';
import { isPublicEmailDomain } from './publicEmailDomains';

describe('isPublicEmailDomain', () => {
  it.each([
    'gmail.com',
    'GMAIL.com',
    'outlook.com',
    'icloud.com',
    'yahoo.co.uk',
    'yahoo.com.au',
    'hotmail.fr',
  ])('%s is public', (domain) => expect(isPublicEmailDomain(domain)).toBe(true));

  it.each(['acme.example', 'example.com', 'mail.acme.example', 'notgmail.com', 'yahoo.acme.com'])(
    '%s is not',
    (domain) => expect(isPublicEmailDomain(domain)).toBe(false),
  );
});
