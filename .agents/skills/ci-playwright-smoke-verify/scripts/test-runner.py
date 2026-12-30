"""Behavior checks without Vite, Chrome or network access."""
import contextlib
import importlib.util
import io
from pathlib import Path
import re
import shlex
import sys
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('smoke', Path(__file__).with_name('run-smoke.py'))
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)


class SmokeTests(unittest.TestCase):
    def test_ci_parity(self):
        workflow = (smoke.ROOT / '.github/workflows/ci-verify.yml').read_text()
        expected = re.findall(r'python3 scripts/(\w+)_smoke.py(.*)', workflow)
        self.assertTrue(expected)
        commands = [(script, *shlex.split(args.replace('$RUNNER_TEMP/configured-signin', 'configured')))
                    for script, args in expected]
        self.assertEqual(list(smoke.CI.values()), commands)
        for script, *_ in smoke.CHECKS.values():
            self.assertTrue((smoke.ROOT / f'scripts/{script}_smoke.py').is_file(), script)

    def test_selection(self):
        names, skipped = smoke.select(['src/components/student/StudentHub.tsx',
                                       'src/components/vocab/QuickAddVocabModal.tsx',
                                       'src/components/teacher/video/TeacherVideoSubmissions.tsx',
                                       'docs/index.md'])
        self.assertEqual(names[:2], ['today', 'capture'])
        self.assertIn('teacher-video', names[2:])
        self.assertEqual(skipped, ['docs/index.md'])
        for path, expected in [('teacher/TeacherReadingTab', 'inbox'),
                               ('reading/StudentReadingTab', 'reading'),
                               ('student/StudentExamPortal', 'exam'),
                               ('student/StudentVideoWorksheet', 'student-video')]:
            self.assertEqual(smoke.select([f'src/components/{path}.tsx'])[0][0], expected)

    def test_no_execution(self):
        for flags, expected in [(['--plan', '--full'], 0), (['--files', 'docs/index.md'], 0),
                                (['--files', 'src/Unmapped.ts'], 2),
                                (['invalid'], 2), (['--changed', '--full'], 2)]:
            with patch.object(sys, 'argv', ['runner', *flags]), patch.object(smoke, 'execute') as execute, \
                    contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
                try:
                    result = smoke.main()
                except SystemExit as exc:
                    result = exc.code
                self.assertEqual(result, expected)
                execute.assert_not_called()

    def test_failure_log(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            with self.assertRaises(smoke.Failure):
                smoke.run('test', [sys.executable, '-c',
                           "print('AssertionError: sample'); print(('x'*300+'\\n')*400); exit(1)"],
                          folder, {})
            log = folder / 'test.log'
            excerpt = smoke.excerpt(log)
            self.assertGreater(log.stat().st_size, 100000)
            self.assertIn('AssertionError: sample', excerpt)
            self.assertLessEqual(len(excerpt), 2400)
            self.assertLessEqual(len(excerpt.splitlines()), 20)


if __name__ == '__main__':
    unittest.main()
