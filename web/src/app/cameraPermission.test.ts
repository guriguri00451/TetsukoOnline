import { describe, expect, it, vi } from 'vitest';
import { onCameraPermissionGranted } from './cameraPermission';

function createStatus(
  state: PermissionState,
): PermissionStatus & { change: (next: PermissionState) => void } {
  const status = Object.assign(new EventTarget(), { state }) as PermissionStatus & {
    change: (next: PermissionState) => void;
  };
  status.change = (next) => {
    Object.assign(status, { state: next });
    status.dispatchEvent(new Event('change'));
  };
  return status;
}

describe('onCameraPermissionGranted', () => {
  it('calls the handler when the camera permission turns to granted', async () => {
    const status = createStatus('denied');
    const handler = vi.fn();
    await onCameraPermissionGranted(
      { query: async () => status } as unknown as Permissions,
      handler,
    );

    status.change('granted');

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('ignores changes to anything other than granted', async () => {
    const status = createStatus('prompt');
    const handler = vi.fn();
    await onCameraPermissionGranted(
      { query: async () => status } as unknown as Permissions,
      handler,
    );

    status.change('denied');

    expect(handler).not.toHaveBeenCalled();
  });

  it('does nothing when the browser cannot query the camera permission', async () => {
    const permissions = {
      query: async () => {
        throw new TypeError("'camera' is not a valid enum value");
      },
    } as unknown as Permissions;

    await expect(onCameraPermissionGranted(permissions, vi.fn())).resolves.toBeUndefined();
  });

  it('does nothing without the Permissions API', async () => {
    await expect(onCameraPermissionGranted(undefined, vi.fn())).resolves.toBeUndefined();
  });
});
