import { Component, type ReactNode } from 'react';
import { recordFailure, downloadDiagnostics } from '../../utils/diagnostics';

export class AppRecovery extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { recordFailure('render', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main role="alert" className="mx-auto max-w-lg p-8 my-12 rounded-2xl bg-white text-slate-900">
      <h1 className="font-bold text-xl">Không thể hiển thị trang này</h1>
      <p className="my-4">Thử mở lại trang. Nếu vẫn gặp lỗi, hãy tải nhật ký để gửi cho người hỗ trợ.</p>
      <button className="bg-indigo-700 text-white px-4 py-3 rounded-xl" onClick={() => location.reload()}>Mở lại</button>
      <button className="underline ml-4" onClick={downloadDiagnostics}>Tải nhật ký lỗi</button>
    </main>;
  }
}
