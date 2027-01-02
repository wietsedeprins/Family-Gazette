import { describe, expect, it } from 'vitest';
import {
  canAdvance,
  canCancelPrintOrder,
  canFail,
  canRunProduction,
  editionStatusFor,
  printOrderStatuses,
  printReference,
  printSteps,
  readPrintReference,
  tenantRoles,
  tenantTypes,
} from './index.js';

describe('the states of a print order', () => {
  it('only move forward, and may skip steps', () => {
    expect(canAdvance('queued', 'submitted')).toBe(true);
    expect(canAdvance('submitted', 'shipped')).toBe(true);
    expect(canAdvance('shipped', 'printing')).toBe(false);
    expect(canAdvance('printing', 'printing')).toBe(false);
  });

  it('end with delivered, cancelled, or a person who looks at a failure', () => {
    for (const from of ['delivered', 'cancelled', 'failed'] as const) {
      expect(printSteps.filter((to) => canAdvance(from, to))).toEqual([]);
    }
    expect(printOrderStatuses.filter(canFail)).toEqual([
      'queued',
      'submitted',
      'printing',
      'printed',
    ]);
  });

  it('can be cancelled until someone starts', () => {
    const can = (mode: 'in_house' | 'external') =>
      printOrderStatuses.filter((status) => canCancelPrintOrder(status, mode));
    expect(can('in_house')).toEqual(['queued', 'submitted', 'failed']);
    expect(can('external')).toEqual(['queued', 'failed']);
  });

  it('give the edition the state of its furthest order', () => {
    expect(editionStatusFor([])).toBe('rendered');
    expect(editionStatusFor(['cancelled'])).toBe('rendered');
    expect(editionStatusFor(['failed', 'cancelled'])).toBe('queued_for_print');
    expect(editionStatusFor(['queued', 'printed'])).toBe('printing');
    expect(editionStatusFor(['delivered', 'queued'])).toBe('delivered');
  });
});

it('lets only the company itself run production', () => {
  const allowed = tenantTypes.flatMap((type) =>
    tenantRoles.filter((role) => canRunProduction(role, type)).map((role) => `${type}:${role}`),
  );
  expect(allowed).toEqual(['platform:owner', 'platform:admin', 'platform:editor']);
});

it('reads back the reference that a printer gets', () => {
  const orderId = '0b6f8a2c-4b1d-4c3e-9f70-2a5b6c7d8e9f';
  expect(readPrintReference(printReference(orderId, 3))).toEqual({ orderId, submission: 3 });
  for (const wrong of ['', orderId, `${orderId}-x`, `x${orderId}-1`]) {
    expect(readPrintReference(wrong)).toBeUndefined();
  }
});
