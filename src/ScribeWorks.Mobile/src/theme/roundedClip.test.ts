import { describe, expect, it } from 'vitest';
import { isRounded, splitRoundedStyle } from './roundedClip';

describe('roundedClip', () => {
  it('isRounded: any corner radius above zero', () => {
    expect(isRounded({ borderRadius: 30 })).toBe(true);
    expect(isRounded({ borderTopLeftRadius: 4 })).toBe(true);
    expect(isRounded({ borderRadius: 0 })).toBe(false);
    expect(isRounded({ padding: 4 })).toBe(false);
  });

  it('splitRoundedStyle: the round Record button clips its ripple to the circle (SCR-1203)', () => {
    const { outer, inner } = splitRoundedStyle({
      width: 60,
      height: 60,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#c8401e',
      marginLeft: 8,
    });
    expect(outer).toEqual({
      overflow: 'hidden',
      width: 60,
      height: 60,
      borderRadius: 999,
      marginLeft: 8,
    });
    expect(inner).toEqual({
      flexGrow: 1,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#c8401e',
    });
  });
});
