import { ArrowUpRight, GraduationCap, Presentation } from 'lucide-react';
import { useState, type Ref } from 'react';
import { MascotMotion } from '../mascots/MascotMotion';
import mascotHeroWelcome from '../mascots/mascot-hero-welcome.webp';
import './portalRoleSelection.css';

export function PortalRoleSelection({ onStudent, onTeacher, headingRef }: {
  onStudent: () => void;
  onTeacher: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const [roleIntent, setRoleIntent] = useState(0);
  const reactToRole = () => setRoleIntent(value => value + 1);
  return (
    <main className="portal-role-select" data-testid="portal-role-select">
      <div className="portal-role-shell">
        <div className="portal-role-brand">
          <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="Fluency Coach" className="h-[3.6rem] w-auto shrink-0 object-contain" />
        </div>
        <div className="portal-role-hero">
          <div className="portal-role-heading">
            <p>CỔNG ĐĂNG NHẬP</p>
            <h1 ref={headingRef} tabIndex={-1}>Bạn đăng nhập với<br className="portal-role-linebreak" /> vai trò nào?</h1>
            <span>Chọn cổng dành cho bạn để tiếp tục.</span>
          </div>
          <div className="portal-role-mascot" aria-hidden="true">
            <img src={mascotHeroWelcome} alt="" width={600} height={600} decoding="async" draggable={false} />
            <MascotMotion articulated url={mascotHeroWelcome} width={600} height={600} gesture="welcome" signal={roleIntent} />
          </div>
        </div>
        <div className="portal-role-choices">
          <button type="button" className="portal-role-button" onFocus={reactToRole} onPointerEnter={reactToRole} onClick={onStudent}>
            <span className="portal-role-icon"><GraduationCap aria-hidden size={27} /></span>
            <span className="portal-role-text"><strong>Học sinh</strong><small>Nhập mã PIN do giáo viên cấp</small></span>
            <ArrowUpRight aria-hidden className="portal-role-arrow" size={21} />
          </button>
          <button type="button" className="portal-role-button" onFocus={reactToRole} onPointerEnter={reactToRole} onClick={onTeacher}>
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
