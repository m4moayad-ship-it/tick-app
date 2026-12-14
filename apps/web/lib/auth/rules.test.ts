import { describe, expect, it } from 'vitest';
import { authErrorCode, isUnknownEmailOnSend, oauthErrorCode } from './errors';
import {
  deviceLabel,
  homeFor,
  normalizeEmail,
  passwordProblem,
  routeAfterSignIn,
  safeNext,
} from './rules';

describe('normalizeEmail', () => {
  it.each([
    ['  Sara@Company.SA ', 'sara@company.sa'],
    ['a.b+tick@mail.example.com', 'a.b+tick@mail.example.com'],
  ])('%s → %s', (input, out) => expect(normalizeEmail(input)).toBe(out));

  it.each(['', 'sara', 'sara@', '@company.sa', 'sara@company', 'sa ra@company.sa', 'a@b..sa'])(
    'rejects %s',
    (input) => expect(normalizeEmail(input)).toBeNull(),
  );
});

describe('passwordProblem', () => {
  it('asks only for length, no symbol rules', () => {
    expect(passwordProblem('short')).toBe('short');
    expect(passwordProblem('ثمانية أحرف')).toBeNull();
    expect(passwordProblem('abcdefgh')).toBeNull();
  });
  it('rejects passwords longer than bcrypt keeps (72 bytes)', () => {
    expect(passwordProblem('a'.repeat(72))).toBeNull();
    expect(passwordProblem('ك'.repeat(37))).toBe('long');
  });
});

describe('safeNext', () => {
  it.each([
    ['/ar/m/tasks', '/m/tasks'],
    ['/m/tasks/abc?tab=steps', '/m/tasks/abc?tab=steps'],
    ['/en/console/overview', '/console/overview'],
    ['/arena', '/arena'],
  ])('keeps the in-app path %s → %s', (input, out) => expect(safeNext(input)).toBe(out));

  it.each([
    null,
    '',
    'https://evil.example/m',
    '//evil.example/m',
    '/\\evil.example',
    'javascript:alert(1)',
    '/ar',
    '/ar/login?next=/m',
  ])('drops %s', (input) => expect(safeNext(input)).toBeNull());

  it('never leaves the site', () => {
    for (const input of ['/%2F%2Fevil.example', '/./%2e/evil', '/ar/../..//evil.example']) {
      const out = safeNext(input);
      if (out) expect(new URL(out, 'https://tick.app').origin).toBe('https://tick.app');
    }
  });
});

describe('homeFor', () => {
  it('sends each role to its first screen', () => {
    expect(homeFor('supervisor')).toBe('/m/team');
    expect(homeFor(null)).toBe('/m/tasks');
    expect(homeFor('unknown_role')).toBe('/m/tasks');
  });
});

describe('authErrorCode', () => {
  it('says the same thing for an unknown email and a wrong password', () => {
    expect(authErrorCode({ code: 'invalid_credentials', status: 400 })).toBe('wrong_password');
    expect(authErrorCode({ code: 'user_not_found', status: 404 })).toBe('wrong_password');
  });
  it('maps codes, limits and password rules', () => {
    expect(authErrorCode({ code: 'otp_expired', status: 403 })).toBe('wrong_code');
    expect(authErrorCode({ code: 'over_email_send_rate_limit', status: 429 })).toBe('rate_limited');
    expect(authErrorCode({ status: 429 })).toBe('rate_limited');
    expect(authErrorCode({ code: 'weak_password', status: 422 })).toBe('weak_password');
    expect(authErrorCode({ code: 'same_password', status: 422 })).toBe('same_password');
    expect(authErrorCode({ name: 'AuthRetryableFetchError', status: 0 })).toBe('unavailable');
    expect(authErrorCode(null)).toBeNull();
  });
  it('treats a code request for an unregistered email as sent', () => {
    expect(isUnknownEmailOnSend({ code: 'otp_disabled', status: 422 })).toBe(true);
    expect(isUnknownEmailOnSend({ code: 'over_email_send_rate_limit', status: 429 })).toBe(false);
  });
  it('explains a Google email with no Tick account', () => {
    expect(oauthErrorCode('signup_disabled', null)).toBe('google_no_account');
    expect(oauthErrorCode(null, 'Signups not allowed for this instance')).toBe('google_no_account');
    expect(oauthErrorCode(null, 'access_denied')).toBe('google_failed');
  });
});

describe('deviceLabel', () => {
  it('summarises common devices', () => {
    expect(
      deviceLabel(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit Chrome/131 Mobile Safari/537',
      ),
    ).toBe('Android · Chrome');
    expect(
      deviceLabel(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Version/18 Mobile Safari/604',
      ),
    ).toBe('iOS · Safari');
  });
});

describe('routeAfterSignIn', () => {
  const s = { role: null, demoPerson: null, needsConsent: false, needsProfile: false };

  it('asks the profile questions first and keeps where the person was going', () => {
    expect(routeAfterSignIn({ ...s, needsProfile: true }, null)).toBe('/start/profile');
    expect(routeAfterSignIn({ ...s, needsProfile: true }, '/join/ABC23X')).toBe(
      '/start/profile?next=%2Fjoin%2FABC23X',
    );
  });

  it('sends an account with no company to Start, unless it came from an invite link', () => {
    expect(routeAfterSignIn(s, null)).toBe('/start');
    expect(routeAfterSignIn(s, '/m/tasks')).toBe('/start');
    expect(routeAfterSignIn(s, '/join/ABC23X')).toBe('/join/ABC23X');
  });

  it('sends members to their home or next, through the permissions primer when needed', () => {
    expect(routeAfterSignIn({ ...s, role: 'worker' }, null)).toBe('/m/tasks');
    expect(routeAfterSignIn({ ...s, role: 'owner' }, '/console/people')).toBe('/console/people');
    expect(routeAfterSignIn({ ...s, role: 'supervisor', needsConsent: true }, null)).toBe(
      '/welcome?next=%2Fm%2Fteam',
    );
  });
});
