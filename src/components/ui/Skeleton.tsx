import type { HTMLAttributes } from 'react';

interface SkeletonBlockProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function SkeletonBlock({ className = '', ...rest }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-fc-divider/80 ${className}`}
      {...rest}
    />
  );
}

export function PortalShellSkeleton({ label = 'Đang tải không gian học tập...' }: { label?: string }) {
  return (
    <div className="min-h-screen bg-[#f5f8fc] flex flex-col" role="status" aria-live="polite" aria-label={label}>
      <header className="h-16 bg-white border-b border-fc-divider/80 px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-9 w-9 rounded-xl bg-fc-selected" />
          <div className="space-y-1.5">
            <SkeletonBlock className="h-4 w-36" />
            <SkeletonBlock className="h-3 w-24 bg-fc-workspace" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-9 w-24 rounded-full" />
          <SkeletonBlock className="h-9 w-9 rounded-full" />
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonBlock className="h-28 rounded-2xl bg-white border border-fc-divider/70" />
          <SkeletonBlock className="h-28 rounded-2xl bg-white border border-fc-divider/70" />
          <SkeletonBlock className="h-28 rounded-2xl bg-white border border-fc-divider/70" />
        </div>
        <div className="bg-white rounded-3xl border border-fc-divider/70 p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <SkeletonBlock className="h-6 w-52" />
            <SkeletonBlock className="h-9 w-32 rounded-full" />
          </div>
          <SkeletonBlock className="h-44 w-full rounded-2xl bg-fc-workspace" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SkeletonBlock className="h-24 rounded-2xl bg-fc-workspace" />
            <SkeletonBlock className="h-24 rounded-2xl bg-fc-workspace" />
          </div>
        </div>
      </main>
    </div>
  );
}

export function WorkspacePanelSkeleton({ title = 'Đang tải phân hệ...' }: { title?: string }) {
  return (
    <div
      className="bg-white rounded-3xl border border-fc-divider/80 p-5 sm:p-6 space-y-5 shadow-xs"
      role="status"
      aria-live="polite"
      aria-label={title}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full space-y-2">
          <SkeletonBlock className="h-6 w-56 max-w-full" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full bg-fc-workspace" />
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <SkeletonBlock className="h-9 w-28 rounded-xl" />
          <SkeletonBlock className="h-9 w-32 rounded-xl bg-fc-selected" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SkeletonBlock className="h-20 rounded-2xl bg-fc-workspace" />
        <SkeletonBlock className="h-20 rounded-2xl bg-fc-workspace" />
        <SkeletonBlock className="h-20 rounded-2xl bg-fc-workspace" />
        <SkeletonBlock className="h-20 rounded-2xl bg-fc-workspace" />
      </div>
      <div className="space-y-3 pt-1">
        <SkeletonBlock className="h-16 w-full rounded-2xl bg-fc-workspace" />
        <SkeletonBlock className="h-16 w-full rounded-2xl bg-fc-workspace" />
        <SkeletonBlock className="h-16 w-full rounded-2xl bg-fc-workspace" />
      </div>
    </div>
  );
}

export function ModalLoadingSkeleton({ label = 'Đang mở cửa sổ...' }: { label?: string }) {
  return (
    <div
      className="fixed inset-0 z-50 bg-fc-rail/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-fc-divider p-6 space-y-4">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-6 w-52" />
          <SkeletonBlock className="h-8 w-8 rounded-full" />
        </div>
        <SkeletonBlock className="h-10 w-full rounded-xl bg-fc-workspace" />
        <SkeletonBlock className="h-44 w-full rounded-2xl bg-fc-workspace" />
        <div className="flex justify-end gap-2 pt-2">
          <SkeletonBlock className="h-10 w-24 rounded-xl" />
          <SkeletonBlock className="h-10 w-32 rounded-xl bg-fc-selected" />
        </div>
      </div>
    </div>
  );
}
