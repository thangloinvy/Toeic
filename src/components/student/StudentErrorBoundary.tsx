import { recordFailure, downloadDiagnostics } from '../../utils/diagnostics';
import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { clearStudentSessionSync } from '../../utils/studentSessionStorage';
import { isChunkLoadError, purgePwaCaches } from '../../utils/lazyWithRetry';

interface StudentErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
  compact?: boolean;
  onGoHome?: () => void;
}

interface StudentErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
}

export class StudentErrorBoundary extends React.Component<
  StudentErrorBoundaryProps,
  StudentErrorBoundaryState
> {
  constructor(props: StudentErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<StudentErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    recordFailure('render', error);
    console.error(`[StudentErrorBoundary:${this.props.scope ?? 'Cổng Học sinh'}]`, error, info);
    this.setState({
      componentStack: info.componentStack ?? '',
    });
  }

  private handleReloadKeepSession = (): void => {
    if (typeof window !== 'undefined') {
      void purgePwaCaches().finally(() => {
        window.location.reload();
      });
    }
  };

  private handleResetSessionAndReload = (): void => {
    try {
      clearStudentSessionSync();
      if (typeof window !== 'undefined') {
        void purgePwaCaches().finally(() => {
          window.location.reload();
        });
      }
    } catch {
      if (typeof window !== 'undefined') {
        void purgePwaCaches().finally(() => {
          window.location.reload();
        });
      }
    }
  };

  private handleRetrySection = (): void => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: '',
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { scope, compact = false, onGoHome } = this.props;
    const { error, componentStack } = this.state;
    const isStaleBundleError = isChunkLoadError(error);
    const stackPreview = componentStack
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6)
      .join('\n');

    return (
      <div
        className={
          compact
            ? 'w-full py-4'
            : 'min-h-screen bg-[var(--fc-ui-paper)] flex items-center justify-center p-4 sm:p-6'
        }
      >
        <div className="max-w-lg w-full bg-white border border-fc-error/30 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-fc-error-bg border border-fc-error/30 text-fc-error flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-extrabold text-fc-text">
                {isStaleBundleError
                  ? 'Hệ thống vừa cập nhật phiên bản mới'
                  : `Đã xảy ra sự cố hiển thị tại ${scope ?? 'Cổng Học sinh'}`}
              </h2>
              <p className="text-xs text-fc-muted leading-relaxed">
                {isStaleBundleError
                  ? 'Trình duyệt đang giữ tệp bộ nhớ tạm của bản cũ nên chưa mở được giao diện mới. Hãy bấm "Tải lại trang (Giữ nguyên phiên)" để đồng bộ bản mới nhất.'
                  : 'Dữ liệu học tập và kết quả bài làm của em trên hệ thống vẫn an toàn. Em có thể bấm thử tải lại khung này hoặc làm mới phiên đăng nhập bên dưới.'}
              </p>
            </div>
          </div>

          <details className="rounded-xl bg-fc-workspace border border-fc-divider p-3 text-xs text-fc-text">
            <summary className="cursor-pointer font-bold text-fc-text select-none">
              Xem chi tiết mã lỗi kỹ thuật
            </summary>
            <div className="mt-2 font-mono text-[11px] text-fc-error whitespace-pre-wrap break-words space-y-1">
              <div>
                {error?.name ?? 'Error'}: {error?.message || 'Lỗi không xác định khi dựng giao diện.'}
              </div>
              {stackPreview ? (
                <div className="text-fc-muted pt-1 border-t border-fc-divider">{stackPreview}</div>
              ) : null}
            </div>
            <button type="button" className="mt-3 underline" onClick={downloadDiagnostics}>Tải nhật ký lỗi</button>
          </details>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReloadKeepSession}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tải lại trang (Giữ nguyên phiên)</span>
            </button>

            <button
              type="button"
              onClick={this.handleRetrySection}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-fc-workspace text-fc-text border border-fc-divider text-xs font-bold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Thử tải lại khung này</span>
            </button>

            <button
              type="button"
              onClick={this.handleResetSessionAndReload}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-fc-error hover:bg-fc-error-bg text-xs font-semibold transition-colors"
            >
              <span>Đăng xuất &amp; nhập lại PIN</span>
            </button>

            {onGoHome ? (
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-fc-muted hover:text-fc-text text-xs font-semibold"
              >
                ← Về Cổng Học sinh
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
}
