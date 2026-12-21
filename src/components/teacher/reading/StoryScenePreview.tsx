import { useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import type { StorySceneMode } from '../../../types/reading';
import { StoryScene, type StorySceneProps } from '../../student/StoryScene';
import type { PreviewStatus } from '../../student/book3d/BookOpening';

const choices = {
  auto: ['Tự động', 'Ưu tiên bộ ảnh nhiều lớp, sau đó đến ảnh đơn. Nếu chưa có ảnh riêng, sách sẽ mở 3D trên thiết bị phù hợp.'],
  hybrid: ['Mở sách 3D + StoryScene nhiều lớp', 'Bìa mở ra, từng lớp cảnh hiện lên rồi chuyển động nhẹ.'],
  book3d: ['Chỉ mở sách 3D', 'Dùng bìa sách và mô hình giấy có sẵn. Dừng ở trang sách đã mở.'],
  layered: ['StoryScene nhiều lớp', 'Hiện cảnh ngay với ánh sáng, mây và tiền cảnh chuyển động nhẹ.'],
  static: ['Ảnh tĩnh', 'Ưu tiên ảnh đơn, sau đó đến bộ ảnh nhiều lớp hoặc bìa. Tắt chuyển động.'],
} as const;

const messages: Record<PreviewStatus, string> = {
  playing: 'Đang mở sách…',
  finished: 'Đã phát xong.',
  reduced: 'Đang bật Giảm chuyển động. Chỉ hiển thị ảnh tĩnh.',
  unsupported: 'Thiết bị hoặc kết nối hiện tại không hỗ trợ xem 3D. Đang dùng ảnh tĩnh.',
  'image-error': 'Có ảnh tải không thành công. Hãy kiểm tra lại liên kết.',
};

type Props = StorySceneProps & { onMode: (mode?: StorySceneMode) => void };

export function StoryScenePreview({ onMode, ...scene }: Props) {
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState<PreviewStatus>();
  const mode = scene.storySceneLayers?.mode ?? 'auto';
  const custom = !!scene.storySceneLayers?.base_url;
  const multi = mode === 'hybrid' || mode === 'layered';
  const play = mode === 'hybrid' || mode === 'book3d' ||
    (mode === 'auto' && !custom && !scene.storySceneUrl?.trim());
  const Icon = run ? RotateCcw : Play;

  return (
    <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center rounded-xl bg-[var(--fc-explore-canvas)] px-3 py-2">
        <StoryScene key={run} {...scene} size="preview" onPreview={run ? setStatus : undefined} />
      </div>
      <div className="min-w-0 space-y-2">
        <label className="block text-xs font-semibold text-fc-text">
          Chế độ hiển thị
          <select
            className="mt-1 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2 py-2.5 text-sm"
            value={mode}
            onChange={e => {
              setRun(0);
              setStatus(undefined);
              onMode(e.target.value === 'auto' ? undefined : e.target.value as StorySceneMode);
            }}
          >
            {Object.entries(choices).map(([key, [label]]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </label>
        <p className="text-xs leading-relaxed text-fc-muted">
          {choices[mode][1]} {multi && (custom ? 'Đang dùng bộ ảnh của bạn.' : 'Đang dùng cảnh mẫu Hải đăng. Thêm lớp 3 bên dưới để dùng cảnh riêng.')}
        </p>
        {play && (
          <>
            <button
              type="button"
              onClick={() => { setStatus('playing'); setRun(n => n + 1); }}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--fc-study-primary)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--fc-study-hover)]"
            >
              <Icon className="h-4 w-4" /> {run ? 'Phát lại' : 'Xem trước 3D'}
            </button>
            <p role="status" className="text-xs leading-relaxed text-fc-muted">
              {status ? messages[status] : 'Học sinh dùng màn hình nhỏ hoặc bật Giảm chuyển động sẽ thấy ảnh tĩnh.'}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
