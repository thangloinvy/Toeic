/** A UI deadline as well as a fetch abort. Token lookup or a wrapped client may ignore the signal. */
export class TeacherVideoRequestStopped extends Error {
  constructor() {
    super('Yêu cầu mất quá nhiều thời gian. Kiểm tra kết nối rồi thử lại.');
  }
}

export function startTeacherVideoRequest<T>(run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = window.setTimeout(stop, 12000);
  const abandoned = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(new TeacherVideoRequestStopped()), { once: true });
  });
  const request = Promise.resolve().then(() => {
    if (controller.signal.aborted) throw new TeacherVideoRequestStopped();
    return run(controller.signal);
  });
  const result = Promise.race([abandoned, request]).finally(() => window.clearTimeout(timer));
  return { stop, result };
}
