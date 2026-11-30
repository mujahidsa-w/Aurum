import { isNative } from './native';

type Kind = 'tap' | 'press' | 'select' | 'success' | 'warn';
let mod: Promise<typeof import('@capacitor/haptics')> | null = null;

/** A small vibration in the apps, the way native controls feel. Does nothing on the web. */
export function haptic(kind: Kind = 'tap') {
  if (!isNative) return;
  mod ??= import('@capacitor/haptics');
  mod
    .then(({ Haptics, ImpactStyle, NotificationType }) => {
      if (kind === 'select') return Haptics.selectionChanged();
      if (kind === 'success') return Haptics.notification({ type: NotificationType.Success });
      if (kind === 'warn') return Haptics.notification({ type: NotificationType.Warning });
      return Haptics.impact({ style: kind === 'press' ? ImpactStyle.Medium : ImpactStyle.Light });
    })
    .catch(() => {});
}
