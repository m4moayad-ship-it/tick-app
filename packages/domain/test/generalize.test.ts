import { describe, expect, it } from 'vitest';
import {
  chainProblem,
  chainProgress,
  chainStageState,
  fitWithin,
  modulesValid,
  moduleOn,
  normalizeModules,
  retentionValid,
} from '../src/index.ts';

const c = (total: number, done = 0, active = 0, blocked = 0, late = 0) => ({
  total,
  done,
  active,
  blocked,
  late,
});

describe('modules', () => {
  it('treats a missing module as on, like app.module_enabled', () => {
    expect(moduleOn({}, 'readiness')).toBe(true);
    expect(moduleOn({ readiness: false }, 'readiness')).toBe(false);
    expect(normalizeModules({ shifts: false }).shifts).toBe(false);
    expect(Object.keys(normalizeModules(null))).toHaveLength(8);
  });
  it('accepts known keys with booleans only', () => {
    expect(modulesValid({ inventory: false, readings: true })).toBe(true);
    expect(modulesValid({ rockets: true })).toBe(false);
    expect(modulesValid({ inventory: 'no' })).toBe(false);
    expect(modulesValid([])).toBe(false);
  });
});

describe('chain stage state (mirror of app.chain_stage_state)', () => {
  it('follows the same priority as the database', () => {
    expect(chainStageState(c(0), false)).toBe('none');
    expect(chainStageState(c(3, 3), true)).toBe('done');
    expect(chainStageState(c(3, 1, 1, 1, 1), false)).toBe('blocked');
    expect(chainStageState(c(3, 0, 0, 0, 1), true)).toBe('late');
    expect(chainStageState(c(3, 1), true)).toBe('active');
    expect(chainStageState(c(3), true)).toBe('waiting');
    expect(chainStageState(c(3), false)).toBe('pending');
  });
  it('shows where the chain has reached', () => {
    const p = chainProgress([c(2, 2), c(1, 0, 0, 1), c(4)]);
    expect(p.states).toEqual(['done', 'blocked', 'waiting']);
    expect(p.reached).toBe(1);
    expect(chainProgress([c(1, 1), c(0), c(2, 2)]).reached).toBeNull();
  });
  it('validates a chain before saving', () => {
    expect(chainProblem(' ', ['a', 'b'])).toBe('name');
    expect(chainProblem('Day', ['a'])).toBe('stages');
    expect(chainProblem('Day', ['a', 'a'])).toBe('stages');
    expect(chainProblem('Day', ['a', 'b'])).toBeNull();
  });
});

describe('image compression size', () => {
  it('scales the long edge down and keeps the ratio', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(1080, 1920, 720)).toEqual({ width: 405, height: 720 });
  });
  it('never enlarges a small image', () => {
    expect(fitWithin(640, 480, 1280)).toEqual({ width: 640, height: 480 });
  });
});

describe('retention', () => {
  it('allows a week to ten years', () => {
    expect(retentionValid(90)).toBe(true);
    expect(retentionValid(6)).toBe(false);
    expect(retentionValid(3651)).toBe(false);
    expect(retentionValid(30.5)).toBe(false);
  });
});
