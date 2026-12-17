import { ArrowUpRight, BookOpen, GraduationCap, Presentation } from 'lucide-react';
import type { Ref } from 'react';
import './portalRoleSelection.css';

export function PortalRoleSelection({ onStudent, onTeacher, headingRef }: {
  onStudent: () => void;
  onTeacher: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <main className="portal-role-select" data-testid="portal-role-select">
      <div className="portal-role-shell">
        <div className="portal-role-brand">
          <span className="portal-role-logo"><BookOpen aria-hidden size={20} /></span>
          <span>Fluency Coach<span className="portal-role-brand-note">KHÔNG GIAN HỌC &amp; DẠY</span></span>
        </div>
        <div className="portal-role-heading">
          <p>CỔNG ĐĂNG NHẬP</p>
          <h1 ref={headingRef} tabIndex={-1}>Bạn đăng nhập với<br className="portal-role-linebreak" /> vai trò nào?</h1>
          <span>Chọn cổng dành cho bạn để tiếp tục.</span>
        </div>
        <div className="portal-role-choices">
          <button type="button" className="portal-role-button" onClick={onStudent}>
            <span className="portal-role-icon"><GraduationCap aria-hidden size={27} /></span>
            <span className="portal-role-text"><strong>Học sinh</strong><small>Nhập mã PIN do giáo viên cấp</small></span>
            <ArrowUpRight aria-hidden className="portal-role-arrow" size={21} />
          </button>
          <button type="button" className="portal-role-button" onClick={onTeacher}>
            <span className="portal-role-icon"><Presentation aria-hidden size={27} /></span>
            <span className="portal-role-text"><strong>Giáo viên</strong><small>Đăng nhập bằng tài khoản giáo viên</small></span>
            <ArrowUpRight aria-hidden className="portal-role-arrow" size={21} />
          </button>
        </div>
        <div className="portal-role-footer" aria-hidden><span />FLUENCY COACH<span /></div>
      </div>
    </main>
  );
}
