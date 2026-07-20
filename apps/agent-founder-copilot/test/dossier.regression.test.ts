/**
 * Regression tests for two bugs found while running the app:
 *  1. /generate crashed (500 "Cannot read properties of undefined (reading 'name')")
 *     when handed an empty/partial dossier → fixed by normalizeDossier at the boundary.
 *  2. extractParams read "I am building NovaPay" as the founder's name → fixed by
 *     requiring Capitalized name parts.
 */
import { describe, expect, it } from 'vitest';
import { generateDeliverables, normalizeDossier, scoreCompleteness } from '../src/agent/dossier';
import { extractParams } from '../src/agent/founder-copilot';

describe('dossier normalization (API-boundary guard)', () => {
  it('generateDeliverables does not crash on an empty dossier', () => {
    expect(() => generateDeliverables(normalizeDossier({}))).not.toThrow();
  });

  it('generateDeliverables works on a partial dossier and surfaces stated fields', () => {
    const d = generateDeliverables(normalizeDossier({ project: { name: 'NovaPay' } }));
    expect(d.projectSheet).toContain('NovaPay');
  });

  it('normalizeDossier fills missing blocks, ignores junk, validates provenance', () => {
    const d = normalizeDossier({ project: { sector: 'fintech' }, bogus: 1, provenance: { x: 'nope' } });
    expect(d.project.sector).toBe('fintech');
    expect(d.founder.name).toBe('');
    expect(d.provenance).toEqual({});
  });

  it('scoreCompleteness handles a normalized empty/undefined dossier', () => {
    expect(() => scoreCompleteness(normalizeDossier(undefined))).not.toThrow();
  });
});

describe('founder param extraction', () => {
  it('does not treat "I am building X" as a person name', () => {
    expect(extractParams('I am building NovaPay in fintech').firstName).toBeUndefined();
  });

  it('extracts a real capitalized name', () => {
    const p = extractParams('I am John Smith, building NovaPay');
    expect(p.firstName).toBe('John');
    expect(p.lastName).toBe('Smith');
  });
});
