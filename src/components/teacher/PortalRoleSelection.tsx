import type { Ref } from 'react';
import './portalRoleSelection.css';

const orbitParts = [
  [174.62, 220.762, 108.62, 'imgQuDo'], [139.33, 291.333, 73.33, 'imgQuDo1'],
  [87.76, 394.476, 21.76, 'imgQuDo2'], [20.81, 528.381, -45.19, 'imgQuDo3'],
  [60.62, 5.429, 140.29, 'imgQuDo4'], [107.21, 8.143, 81.02, 'imgQuDo5'],
  [364.62, 10.857, 94.14, 'imgQuDo6'], [392.67, 5.429, 216.29, 'imgQuDo4'],
  [149.74, 8.143, 278.26, 'imgQuDo5'], [453.29, 10.857, 305.86, 'imgQuDo6'],
  [313.5, 6.333, 357.88, 'imgQuDo7'], [35.74, 4.524, 266.5, 'imgQuDo8'],
  [494.45, 6.333, 116.31, 'imgQuDo7'],
] as const;

export function PortalRoleSelection({ onStudent, onTeacher, headingRef }: {
  onStudent: () => void;
  onTeacher: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <main className="portal-role-select" data-testid="portal-role-select">
      <aside className="portal-role-ident" aria-label="Fluency Coach">
        <div className="portal-role-brand">
          <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="Fluency Coach" />
        </div>
        <div className="portal-role-art" aria-hidden="true">
          {orbitParts.map(([left, size, top, asset], index) => (
            <img key={index} alt="" src={`/auth-design/role-${asset}.svg`} style={{ left: `${left / 570 * 100}%`, top: `${top / 438 * 100}%`, width: `${size / 570 * 100}%` }} />
          ))}
          <span className="portal-role-orb portal-role-orb--book"><img alt="" src="/auth-design/role-imgIconBookOpen.svg" width="26" height="26" /></span>
          <span className="portal-role-orb portal-role-orb--sparkle"><img alt="" src="/auth-design/role-imgIconSparkles.svg" width="26" height="26" /></span>
          <span className="portal-role-center"><strong>Fluency</strong><small>COACH</small></span>
        </div>
        <div className="portal-role-welcome"><p>Cùng học, cùng tiến bộ.</p><span>Từ một đoạn đọc ngắn đến cả một tủ sách. Mỗi buổi học đều bắt đầu từ đây.</span></div>
      </aside>
      <div className="portal-role-shell">
        <div className="portal-role-heading">
          <p>CHÀO MỪNG EM VÀ THẦY CÔ</p>
          <h1 ref={headingRef} tabIndex={-1}>Chọn vai trò</h1>
          <span>Chọn không gian phù hợp để bắt đầu.</span>
        </div>
        <div className="portal-role-choices">
          <button type="button" className="portal-role-button portal-role-button--student" onClick={onStudent}>
            <span className="portal-role-icon"><img alt="" src="/auth-design/role-imgIconBookOpen1.svg" width="26" height="26" /></span>
            <span className="portal-role-text"><strong>Học sinh</strong><small>Vào bằng mã PIN</small></span>
            <img alt="" className="portal-role-arrow" src="/auth-design/role-imgIconArrowRight.svg" width="20" height="20" />
          </button>
          <button type="button" className="portal-role-button" onClick={onTeacher}>
            <span className="portal-role-icon"><img alt="" src="/auth-design/role-imgIconPenTool.svg" width="26" height="26" /></span>
            <span className="portal-role-text"><strong>Giáo viên</strong><small>Vào bằng email và mật khẩu</small></span>
            <img alt="" className="portal-role-arrow" src="/auth-design/role-imgIconArrowRight.svg" width="20" height="20" />
          </button>
        </div>
        <div className="portal-role-footer">Em có mã PIN từ giáo viên? Hãy chọn Học sinh.</div>
      </div>
    </main>
  );
}
