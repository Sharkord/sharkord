import { SoundType } from '@/features/server/types';
import {
  getCustomSound,
  getCustomSounds,
  isValidCustomSoundFile,
  MAX_CUSTOM_SOUND_BYTES,
  parseCustomSounds,
  removeCustomSound,
  setCustomSound
} from '@/helpers/custom-sounds';
import { LocalStorageKey } from '@/helpers/storage';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

const originalLocalStorage = globalThis.localStorage;

const installFakeStorage = () => {
  const values = new Map<string, string>();

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      }
    }
  });
};

beforeEach(() => {
  installFakeStorage();
  localStorage.removeItem(LocalStorageKey.CUSTOM_SOUNDS);
});

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: originalLocalStorage,
    writable: true
  });
});

describe('custom sounds', () => {
  it('has no custom sounds by default', () => {
    expect(getCustomSounds()).toEqual({});
    expect(getCustomSound(SoundType.OWN_USER_MUTED_MIC)).toBeUndefined();
  });

  it('stores, reads and removes a custom sound', () => {
    expect(
      setCustomSound(
        SoundType.OWN_USER_MUTED_MIC,
        'data:audio/mpeg;base64,AAAA'
      )
    ).toBe(true);
    expect(getCustomSound(SoundType.OWN_USER_MUTED_MIC)).toBe(
      'data:audio/mpeg;base64,AAAA'
    );

    removeCustomSound(SoundType.OWN_USER_MUTED_MIC);

    expect(getCustomSound(SoundType.OWN_USER_MUTED_MIC)).toBeUndefined();
    expect(getCustomSounds()).toEqual({});
  });

  it('drops unknown types and non-string values when parsing', () => {
    expect(
      parseCustomSounds({
        [SoundType.OWN_USER_MUTED_MIC]: 'data:audio/mpeg;base64,AAAA',
        not_a_sound: 'data:audio/mpeg;base64,BBBB',
        [SoundType.OWN_USER_UNMUTED_MIC]: 42,
        [SoundType.OWN_USER_MUTED_SOUND]: ''
      })
    ).toEqual({
      [SoundType.OWN_USER_MUTED_MIC]: 'data:audio/mpeg;base64,AAAA'
    });
    expect(parseCustomSounds(null)).toEqual({});
    expect(parseCustomSounds('junk')).toEqual({});
    expect(parseCustomSounds([])).toEqual({});
  });

  it('accepts only audio files within the size cap', () => {
    const small = new File(['x'], 'mute.mp3', { type: 'audio/mpeg' });
    const image = new File(['x'], 'mute.png', { type: 'image/png' });
    const tooBig = new File(
      [new Uint8Array(MAX_CUSTOM_SOUND_BYTES + 1)],
      'mute.wav',
      { type: 'audio/wav' }
    );

    expect(isValidCustomSoundFile(small)).toBe(true);
    expect(isValidCustomSoundFile(image)).toBe(false);
    expect(isValidCustomSoundFile(tooBig)).toBe(false);
  });
});
