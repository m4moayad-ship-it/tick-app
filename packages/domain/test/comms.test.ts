import { describe, expect, it } from 'vitest';
import {
  announcementValid,
  applyMention,
  canRemind,
  commentProblem,
  completedOnTime,
  compliance,
  countReasons,
  dailyReportDue,
  DELAY_REASONS,
  mentionQuery,
  mergeTimeline,
  performanceLevel,
  pickVoiceMime,
  readStats,
  summarizeDay,
  validMentions,
  voiceSeconds,
} from '../src/comms.ts';

const WH = { days: [0, 1, 2, 3, 4], start: '08:00', end: '17:00' };

describe('comments', () => {
  it('has the six ready-made delay reasons, "other" last', () => {
    expect(DELAY_REASONS).toHaveLength(6);
    expect(DELAY_REASONS.at(-1)).toBe('other');
  });

  it('mirrors the database checks', () => {
    expect(commentProblem({})).toBe('comment_empty');
    expect(commentProblem({ body: '   ' })).toBe('comment_empty');
    expect(commentProblem({ photo: true })).toBeNull();
    expect(commentProblem({ delayReason: 'materials' })).toBeNull();
    expect(commentProblem({ delayReason: 'other' })).toBe('reason_note_required');
    expect(commentProblem({ delayReason: 'other', body: 'مطر' })).toBeNull();
    expect(commentProblem({ delayReason: 'staff', taskStatus: 'completed' })).toBe('task_closed');
    expect(commentProblem({ body: 'تم', taskStatus: 'completed' })).toBeNull();
    expect(commentProblem({ body: 'x'.repeat(1001) })).toBe('too_long');
  });

  it('finds the mention being typed and completes it', () => {
    expect(mentionQuery('المواد ناقصة يا @مش')).toBe('مش');
    expect(mentionQuery('@')).toBe('');
    expect(mentionQuery('email a@b')).toBeNull();
    expect(mentionQuery('@أحمد تم')).toBeNull();
    expect(applyMention('يا @مش', 'مشرف الموقع')).toBe('يا @مشرف_الموقع ');
  });

  it('keeps mentions to people who see tasks, once, never self', () => {
    expect(validMentions(['a', 'b', 'a', 'me', 'x'], 'me', (id) => id !== 'x')).toEqual(['a', 'b']);
  });

  it('merges events and comments in time order', () => {
    const t = mergeTimeline(
      [
        { id: 1, at: '2026-12-05T08:00:00Z' },
        { id: 2, at: '2026-12-05T09:00:00Z' },
      ],
      [
        { id: 10, created_at: '2026-12-05T08:30:00Z' },
        { id: 11, created_at: '2026-12-05T09:00:00Z' },
      ],
    );
    expect(t.map((x) => `${x.type}:${x.item.id}`)).toEqual([
      'event:1',
      'comment:10',
      'event:2',
      'comment:11',
    ]);
  });
});

describe('voice notes', () => {
  it('accepts up to 60 seconds, rounded up', () => {
    expect(voiceSeconds(12.3)).toBe(13);
    expect(voiceSeconds(0.2)).toBe(1);
    expect(voiceSeconds(60.4)).toBe(60);
    expect(voiceSeconds(61)).toBeNull();
    expect(voiceSeconds(0)).toBeNull();
    expect(voiceSeconds(Number.NaN)).toBeNull();
  });

  it('prefers Opus and falls back to mp4 on Safari', () => {
    expect(pickVoiceMime(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickVoiceMime((m) => m === 'audio/mp4')).toBe('audio/mp4');
    expect(pickVoiceMime(() => false)).toBeNull();
  });
});

describe('announcements', () => {
  it('needs a title and a body within limits', () => {
    expect(announcementValid('اجتماع', 'الساعة 9')).toBe(true);
    expect(announcementValid(' ', 'نص')).toBe(false);
    expect(announcementValid('x'.repeat(121), 'نص')).toBe(false);
    expect(announcementValid('عنوان', 'x'.repeat(2001))).toBe(false);
  });

  it('counts who has read', () => {
    expect(readStats(10, 7)).toEqual({ total: 10, read: 7, unread: 3, pct: 70 });
    expect(readStats(0, 0)).toEqual({ total: 0, read: 0, unread: 0, pct: null });
  });

  it('reminds at most once an hour', () => {
    const now = new Date('2026-12-05T10:00:00Z');
    expect(canRemind(null, now)).toBe(true);
    expect(canRemind('2026-12-05T09:30:00Z', now)).toBe(false);
    expect(canRemind('2026-12-05T09:00:00Z', now)).toBe(true);
  });
});

describe('daily report', () => {
  it('is due after the end of a working day (mirror of daily_report_due_day)', () => {
    expect(dailyReportDue(WH, '2026-12-06T17:05')).toBe('2026-12-06');
    expect(dailyReportDue(WH, '2026-12-06T16:59')).toBeNull();
    expect(dailyReportDue(WH, '2026-12-05T18:00')).toBeNull(); // السبت إجازة
    expect(dailyReportDue(WH, '2026-12-07T09:00')).toBe('2026-12-06'); // لم يُنشأ أمس بعد
  });

  it('reports a night shift on the day it started', () => {
    const night = { days: [0], start: '22:00', end: '06:00' };
    expect(dailyReportDue(night, '2026-12-07T06:30')).toBe('2026-12-06');
    expect(dailyReportDue(night, '2026-12-07T05:59')).toBeNull();
  });

  it('summarizes the day like the database', () => {
    const due = new Date('2026-12-05T08:00:00Z');
    const s = summarizeDay([
      { status: 'completed', dueAt: due, startedAt: new Date('2026-12-05T08:03:00Z') },
      { status: 'in_progress', dueAt: due, startedAt: new Date('2026-12-05T08:40:00Z') },
      { status: 'blocked', dueAt: due, startedAt: null },
      { status: 'cancelled', dueAt: due, startedAt: null },
    ]);
    expect(s).toEqual({
      due: 3,
      completed: 1,
      on_time: 1,
      late: 1,
      not_started: 1,
      blocked: 1,
      in_progress: 1,
      cancelled: 1,
    });
    expect(compliance(s)).toBe(33);
  });

  it('counts delay reasons, most first', () => {
    expect(countReasons(['staff', 'materials', 'materials', null])).toEqual([
      { reason: 'materials', count: 2 },
      { reason: 'staff', count: 1 },
    ]);
  });
});

describe('my card', () => {
  it('counts a task done in time within its expected minutes plus 5', () => {
    const dueAt = new Date('2026-12-05T08:00:00Z');
    expect(
      completedOnTime({
        dueAt,
        expectedMinutes: 30,
        completedAt: new Date('2026-12-05T08:35:00Z'),
      }),
    ).toBe(true);
    expect(
      completedOnTime({
        dueAt,
        expectedMinutes: 30,
        completedAt: new Date('2026-12-05T08:36:00Z'),
      }),
    ).toBe(false);
    expect(completedOnTime({ dueAt, expectedMinutes: 30, completedAt: null })).toBe(false);
  });

  it('labels the level', () => {
    expect(performanceLevel(95)).toBe('great');
    expect(performanceLevel(70)).toBe('good');
    expect(performanceLevel(40)).toBe('improve');
    expect(performanceLevel(null)).toBe('none');
  });
});
