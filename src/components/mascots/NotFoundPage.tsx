import { RecoveryFirefly } from './RecoveryFirefly';
import { buttonVariants } from '../ui/button';

export function NotFoundPage() {
  return (
    <main className="atelier-entry firefly-not-found grid min-h-screen place-items-center px-5 py-12">
      <div className="max-w-lg space-y-4 text-center">
        <RecoveryFirefly kind="not-found" />
        <p className="text-sm font-bold tracking-widest text-[var(--atelier-accent)]">404</p>
        <h1 className="atelier-display">Không tìm thấy trang</h1>
        <p className="text-sm leading-relaxed text-[var(--atelier-muted)]">
          Liên kết có thể đã thay đổi hoặc địa chỉ không đúng.
        </p>
        <a className={buttonVariants()} href="/">Về trang chủ</a>
      </div>
    </main>
  );
}
