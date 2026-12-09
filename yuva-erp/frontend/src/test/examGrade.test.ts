import { describe, expect, it } from 'vitest';
import { examResult } from '../components/utils/helpers';

describe('Result of a mark', () => {
  it('Pass only with the pass marks or more, and a grade for those who passed', () => {
    expect(examResult(180, 180, 72)).toEqual({ percent: 100, pass: true, grade: 'A' });
    expect(examResult(120, 180, 72)).toMatchObject({ pass: true, grade: 'B' }); // 67%
    expect(examResult(80, 180, 72)).toMatchObject({ pass: true, grade: 'C' }); // 44%
    expect(examResult(72, 180, 72)).toMatchObject({ pass: true, grade: 'C' }); // exactly the pass marks
    expect(examResult(71, 180, 72)).toEqual({ percent: 39, pass: false, grade: '' }); // one mark less: Fail, no grade
    expect(examResult(35, 100, 35)).toMatchObject({ pass: true, grade: 'D' });
    expect(examResult(34, 100, 35)).toMatchObject({ pass: false, grade: '' });
    expect(examResult(0, 0, 0).percent).toBe(0);
  });
});
