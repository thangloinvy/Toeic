import React, { useState } from 'react';
import { CheckCircle2, Database, Trash2 } from 'lucide-react';
import {
  clearSupabaseConfig,
  getSupabaseConfig,
  isSupabaseConfigured,
  saveSupabaseConfig,
} from '../../services/supabaseClient';
import { Modal } from '../ui/Modal';

interface SupabaseSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onConfigChanged: (msg: string) => void;
}

export const SupabaseSettingsModal: React.FC<SupabaseSettingsModalProps> = ({
  open,
  onClose,
  onConfigChanged,
}) => {
  const current = getSupabaseConfig();
  const [url, setUrl] = useState(current.url);
  const [anonKey, setAnonKey] = useState(current.anonKey);
  const hasEnv = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || !anonKey.trim()) return;
    saveSupabaseConfig(url, anonKey);
    onConfigChanged('Đã lưu cấu hình Supabase Live! Hệ thống đang chuyển sang Supabase.');
    onClose();
  };

  const handleSwitchDemo = () => {
    clearSupabaseConfig();
    setUrl('');
    setAnonKey('');
    onConfigChanged('Đã chuyển về Chế độ Demo cục bộ.');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kết nối cơ sở dữ liệu Supabase"
      subtitle="Chạy ngay bằng Demo cục bộ hoặc kết nối Supabase Project thực tế"
    >
      <div className="space-y-4">
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            isSupabaseConfigured()
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          {isSupabaseConfigured() ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <Database className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-semibold">
              Trạng thái:{' '}
              {isSupabaseConfigured() ? 'Đang kết nối Supabase Live' : 'Đang chạy Demo cục bộ (Local Sandbox)'}
            </div>
            <p className="mt-0.5 opacity-90">
              {isSupabaseConfigured()
                ? 'Dữ liệu Auth, bài nộp học sinh và Kho Câu yếu đồng bộ trực tiếp với PostgreSQL trên Supabase.'
                : 'Toàn bộ bảng Supabase (students, assignments, questions, submissions, error_bank, vocab_cards) đang được mô phỏng đầy đủ trên trình duyệt.'}
            </p>
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1">
          <div className="font-semibold text-slate-800">
            Hướng dẫn chạy Online (Supabase + Vercel/Netlify):
          </div>
          <ol className="list-decimal pl-4 space-y-0.5">
            <li>
              Mở Supabase Dashboard → <b>SQL Editor</b>, chạy toàn bộ file{' '}
              <code className="font-mono bg-white px-1 rounded border border-slate-200">
                supabase/schema.sql
              </code>{' '}
              (đã bật sẵn RLS + Realtime).
            </li>
            <li>
              Tạo tài khoản giáo viên trong <b>Authentication → Users</b> (hoặc bật Email Sign-up).
            </li>
            <li>
              Khi deploy lên Vercel/Netlify, thêm 2 biến môi trường{' '}
              <code className="font-mono bg-white px-1 rounded border border-slate-200">
                VITE_SUPABASE_URL
              </code>{' '}
              và{' '}
              <code className="font-mono bg-white px-1 rounded border border-slate-200">
                VITE_SUPABASE_ANON_KEY
              </code>{' '}
              (hoặc nhập trực tiếp bên dưới để thử ngay).
            </li>
            <li>
              Đăng nhập vào web và bấm <b>"Khởi tạo dữ liệu mẫu lên Supabase"</b> ở màn hình chính.
            </li>
          </ol>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supabase Project URL
            </label>
            <input
              type="url"
              required
              disabled={hasEnv}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://your-project-id.supabase.co"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supabase Anon Public Key
            </label>
            <input
              type="text"
              required
              disabled={hasEnv}
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            {isSupabaseConfigured() && !hasEnv ? (
              <button
                type="button"
                onClick={handleSwitchDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ngắt kết nối & Về Demo</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Đóng
              </button>
              {!hasEnv ? (
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  Kết nối Supabase Live
                </button>
              ) : null}
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};
