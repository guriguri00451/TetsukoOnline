import { describe, expect, it } from 'vitest';
import { validateLobbyForm, type LobbyFormInput } from './lobbyForm';

const valid: LobbyFormInput = {
  role: 'guest',
  recording: 'ok',
  name: 'たろう',
  title: '',
  topic: '',
};

describe('validateLobbyForm', () => {
  it('accepts a minimal valid guest form (title and topic omitted)', () => {
    expect(validateLobbyForm(valid).ok).toBe(true);
  });

  it('rejects an empty name', () => {
    expect(validateLobbyForm({ ...valid, name: '' }).ok).toBe(false);
  });

  it('rejects a whitespace-only name', () => {
    expect(validateLobbyForm({ ...valid, name: ' 　 ' }).ok).toBe(false);
  });

  it('rejects a 21-character name', () => {
    expect(validateLobbyForm({ ...valid, name: 'あ'.repeat(21) }).ok).toBe(false);
  });

  it('accepts a 20-character name', () => {
    expect(validateLobbyForm({ ...valid, name: 'あ'.repeat(20) }).ok).toBe(true);
  });

  it('rejects a 61-character topic', () => {
    expect(validateLobbyForm({ ...valid, topic: 'あ'.repeat(61) }).ok).toBe(false);
  });

  it('accepts a 60-character topic', () => {
    expect(validateLobbyForm({ ...valid, topic: 'あ'.repeat(60) }).ok).toBe(true);
  });

  it('rejects a 21-character title', () => {
    expect(validateLobbyForm({ ...valid, title: 'あ'.repeat(21) }).ok).toBe(false);
  });

  it('rejects an unselected role', () => {
    expect(validateLobbyForm({ ...valid, role: null }).ok).toBe(false);
  });

  it('rejects an unknown role value', () => {
    expect(validateLobbyForm({ ...valid, role: 'admin' }).ok).toBe(false);
  });

  it('rejects an unselected recording choice', () => {
    expect(validateLobbyForm({ ...valid, recording: null }).ok).toBe(false);
  });

  it('trims surrounding whitespace from the profile', () => {
    const result = validateLobbyForm({ ...valid, name: '  たろう ' });
    expect(result.ok && result.value.profile.name).toBe('たろう');
  });

  it('maps recording ng to isRecordingAllowed false', () => {
    const result = validateLobbyForm({ ...valid, recording: 'ng' });
    expect(result.ok && result.value.isRecordingAllowed).toBe(false);
  });
});
