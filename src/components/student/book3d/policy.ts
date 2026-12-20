export function sceneForTitle(title: string) {
  if (/\b(ellis island|the red sketchbook)\b/i.test(title)) return 'harbor';
  if (/\b(robin hood|sherwood)\b/i.test(title)) return 'forest';
  return 'mountains';
}

export interface DeviceHints {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

export function canRenderBook(device: DeviceHints) {
  return !device.connection?.saveData &&
    !['slow-2g', '2g', '3g'].includes(device.connection?.effectiveType ?? '') &&
    (device.hardwareConcurrency ?? 4) >= 4 && (device.deviceMemory ?? 4) >= 4;
}
