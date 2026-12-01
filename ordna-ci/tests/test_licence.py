"""The licence in 0.13: fourteen days to try, a key that has to be Ordna's own, which plan it is, and a place on the
key given back when it is taken off a computer."""
from __future__ import annotations

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_reda as base  # noqa: E402
import test_safety  # noqa: E402

setUpModule = base.setUpModule

SUB, ONCE, OTHER = "benefit-sub", "benefit-once", "benefit-of-another-app"


class Store(test_safety.Case):
    """A build for sale, with a store that knows three keys: a subscriber's, a pay-once one, and another app's."""

    def setUp(self):
        super().setUp()
        from reda import licence
        self.licence, self.cfg = licence, self.reda.cfg
        real_store, real_post = dict(licence.STORE), licence._post
        self.real_post = real_post
        licence.STORE.update(organization_id="org-test", benefits={"subscription": SUB, "once": ONCE})
        self.calls, self.down, self.keys = [], False, {"SUB-KEY": SUB, "ONCE-KEY": ONCE, "BLICK-KEY": OTHER}

        def post(what, body, timeout=20.0):
            self.calls.append((what, dict(body)))
            if self.down:
                raise ConnectionError("The store could not be reached (test).")
            if body["key"] not in self.keys:
                raise ValueError("The store did not accept that key.")
            if what == "activate":
                return {"id": "act-" + body["key"]}
            if what == "deactivate":
                return {}
            return {"status": "granted", "benefit_id": self.keys[body["key"]]}
        licence._post = post

        def restore():
            licence.STORE.clear(); licence.STORE.update(real_store); licence._post = real_post; licence._cache["at"] = 0.0
        self.addCleanup(restore)
        licence._cache["at"] = 0.0

    def whats(self):
        return [what for what, _body in self.calls]


class Licence(Store):
    def test_the_trial_is_fourteen_days(self):
        st = self.licence.state(self.cfg, fresh=True)
        self.assertEqual((st["mode"], st["days_left"], st["trial_days"]), ("trial", 14, 14))
        data = self.licence._load(self.cfg); data["since"] = time.time() - 13.5 * 86400; self.licence._save(self.cfg, data)
        self.assertEqual((self.licence.state(self.cfg, fresh=True)["mode"], self.licence.state(self.cfg)["days_left"]), ("trial", 1))
        data["since"] = time.time() - 14.01 * 86400; self.licence._save(self.cfg, data)
        self.assertEqual(self.licence.state(self.cfg, fresh=True)["mode"], "ended")

    def test_a_key_says_which_plan_it_is(self):
        self.assertEqual(self.licence.activate(self.cfg, "SUB-KEY")["plan"], "subscription")
        self.licence.forget(self.cfg)
        st = self.licence.activate(self.cfg, "ONCE-KEY")
        self.assertEqual((st["mode"], st["plan"]), ("licensed", "once"))
        self.assertEqual(self.licence.key_for_online(self.cfg), {"key": "ONCE-KEY", "activation": "act-ONCE-KEY"})

    def test_another_apps_key_is_not_ordnas_and_keeps_its_place(self):
        with self.assertRaises(ValueError) as said:
            self.licence.activate(self.cfg, "BLICK-KEY")
        self.assertIn("another app", str(said.exception))
        self.assertEqual(self.whats(), ["activate", "validate", "deactivate"])           # the place it took is given back
        self.assertEqual(self.calls[-1][1], {"key": "BLICK-KEY", "organization_id": "org-test", "activation_id": "act-BLICK-KEY"})
        self.assertEqual(self.licence.state(self.cfg, fresh=True)["mode"], "trial")
        self.assertEqual(self.licence.key_for_online(self.cfg), {"key": "", "activation": ""})

    def test_a_key_the_store_does_not_know_is_refused_as_before(self):
        with self.assertRaises(ValueError):
            self.licence.activate(self.cfg, "NO-SUCH-KEY")
        self.assertEqual(self.licence.state(self.cfg, fresh=True)["mode"], "trial")

    def test_taking_the_key_off_a_computer_gives_its_place_back(self):
        self.licence.activate(self.cfg, "SUB-KEY")
        self.calls.clear()
        self.licence.forget(self.cfg)
        self.assertEqual(self.calls, [("deactivate", {"key": "SUB-KEY", "organization_id": "org-test", "activation_id": "act-SUB-KEY"})])
        st = self.licence.state(self.cfg, fresh=True)
        self.assertEqual((st["mode"], st["key"]), ("trial", ""))
        self.down = True                                                                   # no network: forgetting still works
        data = self.licence._load(self.cfg); data.update(key="SUB-KEY", activation="act-1", ok=True, checked=time.time()); self.licence._save(self.cfg, data)
        self.licence.forget(self.cfg)
        self.assertNotIn("key", self.licence._load(self.cfg))

    def test_the_daily_check_notices_a_key_that_is_no_longer_ordnas(self):
        self.licence.activate(self.cfg, "SUB-KEY")
        data = self.licence._load(self.cfg); data["checked"] = time.time() - 2 * 86400; self.licence._save(self.cfg, data)
        self.keys["SUB-KEY"] = OTHER
        self.licence.recheck(self.cfg)
        self.assertFalse(self.licence._load(self.cfg)["ok"])
        self.keys["SUB-KEY"] = ONCE                                                        # moved to the pay-once plan
        data = self.licence._load(self.cfg); data["checked"] = time.time() - 2 * 86400; self.licence._save(self.cfg, data)
        self.licence.recheck(self.cfg)
        self.assertEqual((self.licence._load(self.cfg)["ok"], self.licence.state(self.cfg, fresh=True)["plan"]), (True, "once"))
        self.down = True                                                                   # the store is away: nothing changes
        data = self.licence._load(self.cfg); data["checked"] = time.time() - 2 * 86400; self.licence._save(self.cfg, data)
        self.licence.recheck(self.cfg)
        self.assertEqual(self.licence.state(self.cfg, fresh=True)["mode"], "licensed")

    def test_the_store_being_busy_is_not_the_store_saying_no(self):
        import io
        import urllib.error
        import urllib.request
        self.licence.activate(self.cfg, "SUB-KEY")
        real_open = urllib.request.urlopen
        for status, kind in ((503, ConnectionError), (429, ConnectionError), (500, ConnectionError), (404, ValueError), (403, ValueError)):
            def opener(req, timeout=0, context=None, status=status):
                raise urllib.error.HTTPError(req.full_url, status, "no", {}, io.BytesIO(b"{}"))
            urllib.request.urlopen = opener
            try:
                with self.assertRaises(kind):
                    self.real_post("validate", {"key": "SUB-KEY", "organization_id": "org-test"})
            finally:
                urllib.request.urlopen = real_open

    def test_a_check_that_cannot_be_finished_gives_the_place_back(self):
        def post(what, body, timeout=20.0):
            self.calls.append((what, dict(body)))
            if what == "activate":
                return {"id": "act-1"}
            if what == "deactivate":
                return {}
            raise ConnectionError("The store could not answer just now (503).")
        self.licence._post = post
        with self.assertRaises(ConnectionError):
            self.licence.activate(self.cfg, "SUB-KEY")
        self.assertEqual(self.whats(), ["activate", "validate", "deactivate"])
        self.assertEqual(self.licence.state(self.cfg, fresh=True)["mode"], "trial")

    def test_a_build_that_names_no_benefits_takes_any_key_of_the_store(self):
        self.licence.STORE["benefits"] = {}
        self.assertEqual(self.licence.activate(self.cfg, "BLICK-KEY")["mode"], "licensed")

    def test_an_installation_has_one_made_up_name(self):
        first = self.licence.install_id(self.cfg)
        self.assertRegex(first, r"^[A-Za-z0-9_-]{24,64}$")
        self.assertEqual(self.licence.install_id(self.cfg), first)
        self.licence.activate(self.cfg, "SUB-KEY"); self.licence.forget(self.cfg)
        self.assertEqual(self.licence.install_id(self.cfg), first)                         # a key coming and going does not change it
