import { describe, expect, it } from 'vitest';
import { cleanName, isGoodName } from './names';

describe('cleanName', () => {
  it('removes symbols', () => expect(cleanName('Ra@vi# K$umar!')).toBe('Ravi Kumar'));
  it('removes numbers from the name of a person', () => expect(cleanName('Ravi2 Kumar99')).toBe('Ravi Kumar'));
  it('keeps numbers in the name of a coaching, a program or a batch', () => expect(cleanName('Class 10 (A) #1', 'title')).toBe('Class 10 A 1'));
  it('keeps the signs a name can have, in any language', () => {
    expect(cleanName("D'Souza")).toBe("D'Souza");
    expect(cleanName('Mary-Ann')).toBe('Mary-Ann');
    expect(cleanName('Md. Sahil')).toBe('Md. Sahil');
    expect(cleanName('राहुल शर्मा')).toBe('राहुल शर्मा');
  });
  it('says if a name is good', () => {
    expect(isGoodName('Ravi Kumar')).toBe(true);
    expect(isGoodName('Ravi 2')).toBe(false);
    expect(isGoodName('Batch A1', 'title')).toBe(true);
    expect(isGoodName('Batch @1', 'title')).toBe(false);
  });
});
