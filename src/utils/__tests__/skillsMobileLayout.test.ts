import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

// 1. .no-scrollbar utility exists in src/index.css
{
  const css = read('src/index.css');
  assert.ok(css.includes('.no-scrollbar'), 'Expected .no-scrollbar utility in src/index.css');
  assert.ok(css.includes('.no-scrollbar::-webkit-scrollbar'), 'Expected WebKit scrollbar hiding rule');
}

// 2. FcElasticTabs supports mobileGrid, uses no-scrollbar, and hides desktop track via wrapper
{
  const tsx = read('src/components/ui/patterns/FcElasticTabs.tsx');
  assert.ok(tsx.includes('mobileGrid?: boolean'), 'FcElasticTabs must expose mobileGrid prop');
  assert.ok(tsx.includes('overflow-x-auto no-scrollbar'), 'FcElasticTabs desktop track must use no-scrollbar');
  assert.ok(!tsx.includes('clean-scroll'), 'FcElasticTabs must not render thick gray clean-scroll bar');
  assert.ok(
    tsx.includes('hidden md:block max-w-full'),
    'Desktop .fc-elastic-track must be wrapped in hidden md:block so unlayered display:inline-flex does not defeat hidden'
  );
  assert.ok(
    tsx.includes('grid grid-cols-2'),
    'FcElasticTabs mobileGrid must render a 2x2 grid on mobile'
  );
}

// 3. FcStepper line is position:absolute in unlayered CSS & centered dynamically
{
  const tokens = read('src/styles/patterns.css');
  const lineBlock = tokens.match(/\.fc-stepper-line\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(lineBlock.includes('position: absolute;'), '.fc-stepper-line must use position: absolute in patterns.css');
  assert.ok(!lineBlock.includes('position: relative;'), '.fc-stepper-line must not override Tailwind .absolute with position: relative');

  const tsx = read('src/components/ui/patterns/FcStepper.tsx');
  assert.ok(tsx.includes('overflow-x-clip'), 'FcStepper wrapper must clip any overflow');
  assert.ok(tsx.includes('calc(100% /'), 'FcStepper connector line must use dynamic center-to-center inset');
}

// 4. StudentHub passes mobileGrid and renders StudentWorkspaceNavBar outside keyed error boundary
{
  const tsx = read('src/components/student/StudentHub.tsx');
  assert.ok(tsx.includes('mobileGrid'), 'StudentHub Skills switcher must enable mobileGrid');
  const navIdx = tsx.indexOf('centerSlot={\n                  <FcElasticTabs\n                    mobileGrid');
  const boundaryIdx = tsx.indexOf('<StudentErrorBoundary key={`skills-${activeTab}`}');
  assert.ok(navIdx > -1 && boundaryIdx > -1 && navIdx < boundaryIdx, 'StudentWorkspaceNavBar must stay mounted outside skills StudentErrorBoundary');
}

// 5. StudentWritingTab uses full-width 2-col TabsList on mobile instead of shrink-0 overflow
{
  const tsx = read('src/components/writing/StudentWritingTab.tsx');
  assert.ok(tsx.includes('grid grid-cols-2 w-full'), 'StudentWritingTab TabsList must use full-width 2-col grid on mobile');
  assert.ok(!tsx.includes('className="shrink-0"'), 'StudentWritingTab Tabs must not force shrink-0 overflow on mobile');
}

// 6. StudentSpeakingPortal keeps microphone badge square (shrink-0)
{
  const tsx = read('src/components/speaking/StudentSpeakingPortal.tsx');
  assert.ok(
    tsx.includes('w-11 h-11 rounded-xl bg-[var(--fc-study-error)] text-white flex items-center justify-center shrink-0'),
    'Speaking header microphone badge must include shrink-0 so it never squishes on mobile'
  );
}

// 7. SpeedReadingPlayer prevents mid-word wrapping on Quay lại button
{
  const tsx = read('src/components/speed-reading/SpeedReadingPlayer.tsx');
  assert.ok(
    tsx.includes('min-h-[44px] shrink-0 whitespace-nowrap inline-flex items-center gap-1.5'),
    'SpeedReadingPlayer back button must keep shrink-0 whitespace-nowrap'
  );
}

// 8. Focused exercise-sheet hides StudentWorkspaceNavBar on mobile
{
  const css = read('src/styles/exercise.css');
  assert.ok(
    css.includes('main:has(.exercise-sheet) [data-testid="student-workspace-nav"]'),
    'exercise.css must hide student-workspace-nav on mobile inside focused exercise players'
  );
}

console.log('✓ skillsMobileLayout.test.ts: All mobile Skills tab invariants passed!');
