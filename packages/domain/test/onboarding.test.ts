import { describe, expect, it } from 'vitest';
import {
  BUSINESS_DEFAULTS,
  BUSINESS_TYPES,
  INVITE_CODE_ALPHABET,
  companyProblem,
  firstDayItems,
  firstDayOpen,
  formatInviteCode,
  inviteCodeFrom,
  inviteStatus,
  isOvernight,
  normalizeInviteCode,
  normalizePhone,
  profileProblem,
  shiftMinutes,
  workHoursValid,
} from '../src/onboarding.ts';

describe('invite codes (mirror of app.new_invite_code / app.normalize_code)', () => {
  it('uses 31 characters with no look-alikes', () => {
    expect(INVITE_CODE_ALPHABET).toHaveLength(31);
    expect(INVITE_CODE_ALPHABET).not.toMatch(/[ILO01]/);
  });

  it('normalizes spaces, dashes and case', () => {
    expect(normalizeInviteCode(' abc-23x ')).toBe('ABC23X');
    expect(formatInviteCode('abc23x')).toBe('ABC 23X');
  });

  it('reads a code typed, or from a join link or QR', () => {
    expect(inviteCodeFrom('abc 23x')).toBe('ABC23X');
    expect(inviteCodeFrom('https://tick.example/ar/join/ABC23X')).toBe('ABC23X');
    expect(inviteCodeFrom('https://tick.example/join/abc23x/')).toBe('ABC23X');
    expect(inviteCodeFrom('https://tick.example/ar/join/ABC23X', 'https://tick.example')).toBe(
      'ABC23X',
    );
  });

  it('refuses other links, other sites and ambiguous characters', () => {
    expect(inviteCodeFrom('https://evil.example/ar/join/ABC23X', 'https://tick.example')).toBe(
      null,
    );
    expect(inviteCodeFrom('https://tick.example/ar/login')).toBe(null);
    expect(inviteCodeFrom('ABCD10')).toBe(null);
    expect(inviteCodeFrom('ABC23')).toBe(null);
    expect(inviteCodeFrom('javascript:alert(1)')).toBe(null);
  });

  it('shows the state of an invite', () => {
    const now = new Date('2026-11-18T10:00:00Z');
    const base = {
      kind: 'team' as const,
      expires_at: '2026-11-20T00:00:00Z',
      revoked_at: null,
      used_at: null,
      uses: 0,
      max_uses: 2,
    };
    expect(inviteStatus(base, now)).toBe('active');
    expect(inviteStatus({ ...base, uses: 2 }, now)).toBe('full');
    expect(inviteStatus({ ...base, expires_at: '2026-11-18T09:00:00Z' }, now)).toBe('expired');
    expect(inviteStatus({ ...base, revoked_at: '2026-11-18T09:00:00Z' }, now)).toBe('revoked');
    expect(
      inviteStatus(
        { ...base, kind: 'personal', max_uses: null, used_at: '2026-11-18T09:00:00Z' },
        now,
      ),
    ).toBe('used');
  });
});

describe('work hours (mirror of app.work_hours_valid)', () => {
  it('accepts a normal week and a night shift', () => {
    expect(workHoursValid({ days: [0, 1, 2, 3, 4], start: '08:00', end: '17:00' })).toBe(true);
    const night = { days: [5], start: '22:00', end: '06:00' };
    expect(workHoursValid(night)).toBe(true);
    expect(isOvernight(night)).toBe(true);
    expect(shiftMinutes(night)).toBe(480);
  });

  it('refuses empty, repeated or out-of-range days and equal times', () => {
    expect(workHoursValid({ days: [], start: '08:00', end: '17:00' })).toBe(false);
    expect(workHoursValid({ days: [1, 1], start: '08:00', end: '17:00' })).toBe(false);
    expect(workHoursValid({ days: [7], start: '08:00', end: '17:00' })).toBe(false);
    expect(workHoursValid({ days: [1], start: '08:00', end: '08:00' })).toBe(false);
    expect(workHoursValid({ days: [1], start: '24:00', end: '08:00' })).toBe(false);
  });
});

describe('company wizard', () => {
  const draft = {
    name: 'مؤسسة النور',
    businessType: 'logistics' as const,
    sites: [{ name: 'المستودع', kind: 'depot' as const }],
    hours: { days: [0], start: '08:00', end: '16:00' },
  };

  it('has a suggested pack and site for every business type', () => {
    for (const b of BUSINESS_TYPES) expect(BUSINESS_DEFAULTS[b]).toBeTruthy();
    expect(BUSINESS_DEFAULTS.kitchens.pack).toBe('catering');
  });

  it('finds the first problem before sending', () => {
    expect(companyProblem(draft)).toBe(null);
    expect(companyProblem({ ...draft, name: ' ن ' })).toBe('name');
    expect(companyProblem({ ...draft, sites: [] })).toBe('sites');
    expect(companyProblem({ ...draft, sites: [{ name: ' ', kind: 'other' }] })).toBe('sites');
    expect(companyProblem({ ...draft, hours: { days: [], start: '08:00', end: '16:00' } })).toBe(
      'hours',
    );
  });
});

describe('profile questions', () => {
  it('stores any international phone, and reads local Saudi numbers as before', () => {
    expect(normalizePhone('+20 100 123 4567')).toBe('+201001234567');
    expect(normalizePhone('00923001234567')).toBe('+923001234567');
    expect(normalizePhone('050 123 4567')).toBe('+966501234567');
    expect(normalizePhone('12345')).toBe(null);
    expect(normalizePhone('+0123456789')).toBe(null);
    expect(normalizePhone('')).toBe(null);
  });

  it('needs a name and, the first time, the privacy consent', () => {
    const d = { name: 'سالم', phone: '', jobTitle: '', privacy: true, first: true };
    expect(profileProblem(d)).toBe(null);
    expect(profileProblem({ ...d, name: 'س' })).toBe('name');
    expect(profileProblem({ ...d, phone: '123' })).toBe('phone');
    expect(profileProblem({ ...d, privacy: false })).toBe('privacy');
    expect(profileProblem({ ...d, privacy: false, first: false })).toBe(null);
  });
});

describe('first-day checklist', () => {
  const base = {
    read_note_at: null,
    met_supervisor_at: null,
    dismissed_at: null,
    welcome_note: { ar: 'أهلاً' },
    intro_task: { id: 't', code: 'T-0001', status: 'new' },
  };

  it('lists the note, the supervisor and the intro task', () => {
    expect(firstDayItems(base).map((i) => i.item)).toEqual(['note', 'supervisor', 'intro']);
    expect(firstDayItems({ ...base, welcome_note: null, intro_task: null })).toEqual([
      { item: 'supervisor', done: false },
    ]);
  });

  it('closes when everything is done or the person hides it', () => {
    expect(firstDayOpen(base)).toBe(true);
    expect(
      firstDayOpen({
        ...base,
        read_note_at: 'x',
        met_supervisor_at: 'x',
        intro_task: { id: 't', code: 'T-1', status: 'completed' },
      }),
    ).toBe(false);
    expect(firstDayOpen({ ...base, dismissed_at: 'x' })).toBe(false);
    expect(firstDayOpen(null)).toBe(false);
  });
});
