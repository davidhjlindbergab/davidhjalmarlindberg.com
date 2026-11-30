"""What the engine does differently when it runs inside Ordna.app."""
from __future__ import annotations

import os
import plistlib
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)


def alive(pid: int) -> bool:
    """Is that program still running? (On Windows, os.kill(pid, 0) would send it Ctrl-C instead of asking.)"""
    if os.name == "nt":
        from reda import winplat
        return winplat.process_alive(pid)
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def engine_dir() -> str:
    """Where the engine is: beside the tests in the source, or in the installed app."""
    import reda
    return os.path.dirname(os.path.dirname(os.path.abspath(reda.__file__)))


class InsideTheApp(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(dir=os.environ.get("REDA_TEST_DIR") or None)
        os.environ["REDA_HOME"] = os.path.join(self.dir, "home")

    @unittest.skipIf(os.name == "nt", "the Mac's LaunchAgent; Windows' Run key is checked in windows/ci/smoke.py")
    def test_starting_at_login_opens_the_app_quietly(self):
        from reda import agent
        plist = os.path.join(self.dir, "agent.plist")
        with mock.patch.object(agent, "path", return_value=plist), mock.patch.object(agent, "supported", return_value=True), \
                mock.patch.dict(os.environ, {"REDA_APP_BUNDLE": "/Applications/Ordna.app"}):
            agent.install()
            with open(plist, "rb") as fh:
                args = plistlib.load(fh)["ProgramArguments"]
            self.assertEqual(args, ["/usr/bin/open", "-g", "-a", "/Applications/Ordna.app", "--args", "--background"])
            self.assertFalse(agent.refresh())                          # already right: left alone
        with mock.patch.object(agent, "path", return_value=plist), mock.patch.object(agent, "supported", return_value=True):
            self.assertTrue(agent.refresh())                           # started outside the app: this copy starts instead
            with open(plist, "rb") as fh:
                self.assertEqual(plistlib.load(fh)["ProgramArguments"][1:], ["-m", "reda", "start", "--no-open"])

    def test_the_app_shows_notifications_itself(self):
        from reda import watcher
        with mock.patch.object(watcher.sys, "platform", "darwin"), mock.patch.object(watcher.subprocess, "Popen") as popen:
            with mock.patch.dict(os.environ, {"REDA_APP_BUNDLE": "/Applications/Ordna.app"}):
                watcher.notify("Ordna", "Filed")
            self.assertFalse(popen.called)
            os.environ.pop("REDA_APP_BUNDLE", None)
            watcher.notify("Ordna", "Filed")
            self.assertTrue(popen.called)

    def test_the_engine_stops_when_the_app_is_gone(self):
        import json
        os.makedirs(os.environ["REDA_HOME"])
        with open(os.path.join(os.environ["REDA_HOME"], "settings.json"), "w") as fh:
            json.dump({"library": os.path.join(self.dir, "Library"), "port": 7530,
                       "watch": [{"path": self.dir, "delay_minutes": 0}]}, fh)
        code = ("import os,subprocess,sys,time;p=subprocess.Popen([sys.executable,'-m','reda','start','--no-open'],"
                "env=dict(os.environ,REDA_PARENT_PID=str(os.getpid())),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);"
                "print(p.pid,flush=True);time.sleep(60)")
        app = subprocess.Popen([sys.executable, "-c", code], cwd=engine_dir(), stdout=subprocess.PIPE, text=True)
        engine = int(app.stdout.readline())
        time.sleep(2)
        self.assertTrue(alive(engine))                                 # running
        app.kill()
        app.wait()
        app.stdout.close()
        for _ in range(40):
            if not alive(engine):
                return
            time.sleep(0.25)
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(engine), "/F"], capture_output=True)
        else:
            os.kill(engine, 15)
        self.fail("the engine kept running after the app was gone")

    def test_the_dashboard_asks_the_app_for_folders(self):
        with open(os.path.join(engine_dir(), "reda", "web", "app.js"), encoding="utf-8") as fh:
            js = fh.read()
        self.assertEqual(js.count('api("/api/choose-folder"'), 1)       # only as the fallback outside the app
        self.assertIn('native("choose-folder"', js)


if __name__ == "__main__":
    unittest.main(verbosity=2)
