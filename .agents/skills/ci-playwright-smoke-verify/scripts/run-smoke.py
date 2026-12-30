"""Run scoped browser checks with private builds, bounded output and no package installs."""
import argparse
from contextlib import contextmanager, ExitStack
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[4]
VITE = ROOT / 'node_modules/.bin/vite'
MAC_PY = Path('/usr/local/opt/python@3.11/bin/python3.11')
PYTHON = os.getenv('SMOKE_PYTHON') or (str(MAC_PY) if MAC_PY.exists() else sys.executable)
# Arguments are relative to a fresh temporary working directory.
CI = {
    'exam': ('exam', '--check-submission-alert', '--configured-build', 'configured'),
    'teacher-video': ('teacher_video_worksheet', 'dist'),
    'inbox': ('teacher_work_center', 'dist'),
    'patterns': ('teacher_lucian_patterns', 'dist'),
    'student-video': ('student_video_worksheet', 'configured'),
    'markdown': ('student_video_worksheet_live_markdown', 'configured'),
    'recovery': ('student_firefly_recovery', 'configured'),
    'today': ('student_today_editorial', 'configured'),
    'ripple': ('student_today_editorial', 'configured', '--check-ripple'),
    'session': ('student_assignment_session', '--build', 'configured'),
}
CHECKS = {**CI, 'capture': ('teacher_capture',), 'reading': ('student_reading_practice',),
          'progress': ('student_progress_periods', 'dist')}
RULES = [
    (r'paraphrase|quickaddvocab|highlightvocab|vocabselection|vocab/(?:teacher|capture)|studycapture|selectiontoolbar|vocabsrsdomain', ['capture']),
    (r'teachervideo|teacher/video/', ['teacher-video']),
    (r'studentvideo|student-video|videoworksheet', ['student-video', 'markdown']),
    (r'teacherreadinggradingmodal|teachergradingdesk', ['inbox', 'exam']),
    (r'teacherreading|teacher/reading/|gradinginbox|teacher/inbox/', ['inbox']),
    (r'studentreading|components/reading/|readingpractice', ['reading']),
    (r'studenthub|src/app\.tsx', ['today', 'student-video']),
    (r'today|dailyguidedsession|storyscene|fcnotchedtab|fcslidingpill', ['today', 'ripple']),
    (r'firefly|recovery', ['recovery']),
    (r'assignment.?session|studententry', ['session']),
    (r'studentexam|components/exam/|submissionreport', ['exam']),
    (r'student.*progress', ['progress']),
    (r'ui/patterns/|patterns\.css', ['patterns']),
]


def changed():
    paths = []
    for args in [('diff', '--name-only', '-z', 'HEAD'), ('ls-files', '--others', '--exclude-standard', '-z')]:
        output = subprocess.check_output(['git', *args], cwd=ROOT)
        paths.extend(os.fsdecode(p) for p in output.split(b'\0') if p)
    return paths


def select(paths):
    groups, skipped = [], []
    for path in paths:
        original = path.removeprefix(str(ROOT) + '/').removeprefix('./')
        path = original.lower()
        matches = [k for k, cmd in CHECKS.items() if path == f'scripts/{cmd[0]}_smoke.py']
        if not matches and path.startswith('src/'):
            matches = next((names for pattern, names in RULES if re.search(pattern, path)), [])
        if matches:
            groups.append(matches)
        else:
            skipped.append(original)
    # Give separate flows priority over variants of the first flow.
    names = list(dict.fromkeys(g[i] for i in range(2) for g in groups if len(g) > i))
    return names, skipped


def excerpt(log):
    lines = log.read_text(errors='replace').splitlines()
    start = next((i for i, line in enumerate(lines) if re.search(
        r'AssertionError|TimeoutError|Error:|error TS\d+', line)), max(0, len(lines) - 20))
    sample = lines[start:start+14] + lines[max(start+14, len(lines)-6):]
    return '\n'.join(line if len(line) <= 119 else line[:64] + ' … ' + line[-52:] for line in sample)


class Failure(Exception):
    pass


def run(name, command, folder, env, cwd=None):
    log = folder / (name + '.log')
    started = time.monotonic()
    with log.open('w') as out:
        try:
            result = subprocess.run(command, cwd=cwd or folder, env=env, stdout=out,
                                    stderr=subprocess.STDOUT, timeout=360)
        except subprocess.TimeoutExpired:
            raise Failure(f'{name} timed out after 360s') from None
    if result.returncode:
        raise Failure(f'{name} exited {result.returncode}')
    print(f'PASS {name} ({time.monotonic()-started:.1f}s)', flush=True)


@contextmanager
def serve(folder, env, mode):
    # Reading imports /src/services/demoStore.ts. Exam checks the production JS budget.
    port = '4726' if mode == 'dev' else '4277'
    args = ['dev'] if mode == 'dev' else ['preview', '--outDir', str(folder / 'dist')]
    log = folder / (mode + '.log')
    with log.open('w') as out:
        proc = subprocess.Popen([VITE, *args, '--host', '127.0.0.1', '--port', port, '--strictPort'],
                                cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT)
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    raise Failure(f'{mode} failed to start')
                if f'127.0.0.1:{port}' in log.read_text():
                    try:
                        with urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=1):
                            break
                    except urllib.error.URLError:
                        pass
                time.sleep(.15)
            else:
                raise Failure(f'{mode} unavailable')
            yield
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()


def execute(names):
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', READING_PRACTICE_ORIGIN='http://127.0.0.1:4726')
    for key in ('VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
                'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_DIAGNOSTICS_PATH'):
        env[key] = ''
    with tempfile.TemporaryDirectory(prefix='toeic-smoke-') as temp:
        folder = Path(temp)
        step = 'environment'
        try:
            run(step, [PYTHON, '-c', 'import playwright.sync_api'], folder, env)
            builds = set()
            for name in names:
                if name in ('exam', 'capture') or 'dist' in CHECKS[name]:
                    builds.add('dist')
                if 'configured' in CHECKS[name]:
                    builds.add('configured')
            for build in sorted(builds):
                settings = env.copy()
                if build == 'configured':
                    settings.update(VITE_SUPABASE_URL='http://127.0.0.1:54321',
                                    VITE_SUPABASE_ANON_KEY='local-fixture', VITE_DIAGNOSTICS_PATH='/api/diagnostics')
                step = 'build-' + build
                run(step, [VITE, 'build', '--outDir', folder / build], folder, settings, ROOT)
            with ExitStack() as servers:
                for name, step in [('exam', 'preview'), ('reading', 'dev')]:
                    if name in names:
                        servers.enter_context(serve(folder, env, step))
                for step in names:
                    script, *args = CHECKS[step]
                    run(step, [PYTHON, '-u', ROOT / 'scripts' / f'{script}_smoke.py', *args], folder, env)
        except (OSError, Failure) as error:
            print('FAIL', error, file=sys.stderr)
            log = folder / (step + '.log')
            if log.exists():
                saved = Path(tempfile.mkdtemp(prefix='toeic-failure-')) / log.name
                shutil.copyfile(log, saved)
                print(excerpt(saved), f'\nFull log: {saved}', file=sys.stderr)
            return 1
    return 0


def main():
    parser = argparse.ArgumentParser(description=f'SMOKE_PYTHON defaults to {PYTHON}')
    parser.add_argument('names', nargs='*')
    parser.add_argument('--plan', action='store_true')
    parser.add_argument('--list', action='store_true')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--files', nargs='+')
    group.add_argument('--changed', action='store_true')
    group.add_argument('--full', action='store_true')
    args = parser.parse_args()
    if args.list:
        for key, cmd in CHECKS.items():
            print(key, cmd[0] + '_smoke.py', 'CI' if key in CI else 'local')
        return 0
    if args.names and (args.full or args.changed or args.files):
        parser.error('choose explicit names or a single selection flag')
    names = list(CI) if args.full else list(dict.fromkeys(args.names))
    if args.changed or args.files:
        all_names, skipped = select(changed() if args.changed else args.files)
        names = all_names[:2]
        if not names and all(p.startswith('docs/') or p.endswith('.md') for p in skipped):
            print('SKIP: no changes or documentation only')
            return 0
        if skipped:
            print(f'Unmapped ({len(skipped)}):', *skipped[:5], '…' if len(skipped)>5 else '')
        if all_names[2:]:
            print('Deferred:', *all_names[2:])
    if not names or set(names) - CHECKS.keys():
        parser.error('empty or unknown scope. See --list')
    if args.plan:
        for name in names:
            script, *params = CHECKS[name]
            print(name, f'scripts/{script}_smoke.py', *params)
        return 0
    return execute(names)


if __name__ == '__main__':
    sys.exit(main())
