import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DOCKER = """#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
assert args.pop(0) == "compose"
with open(os.environ["LOG"], "a") as log:
    print(json.dumps(args), file=log)
if args[0] == "config":
    print(json.dumps({"services": {"gg-frontend": {"environment": {
        "NODE_ENV": os.environ.get("TEST_NODE_ENV", "production"),
        "VITE_SSR_API_ORIGIN": os.environ.get("TEST_ORIGIN", "http://gg-nginx:81")
    }}}}))
elif args[0] == "ps":
    print(os.environ.get("TEST_DB", "existing-db"))
if os.environ.get("FAIL_ON") in args:
    sys.exit(2)
"""


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.log = self.root / "commands"
        self.log.touch()
        self.env = dict(os.environ, PATH=f"{self.bin}:{os.environ['PATH']}", LOG=str(self.log))
        self.command("docker", DOCKER)
        for name in ("backend/.env", "backend/composer.lock", "backend/package-lock.json",
                     "frontend/package-lock.json", "socket_server/package-lock.json"):
            path = self.root / name
            path.parent.mkdir(exist_ok=True)
            path.write_text("{}")
        (self.root / "scripts").mkdir()
        self.script = self.root / "scripts/deploy-prod.sh"
        shutil.copyfile(ROOT / "scripts/deploy-prod.sh", self.script)

    def command(self, name, body):
        path = self.bin / name
        path.write_text(body)
        path.chmod(0o755)

    def deploy(self, **env):
        self.log.write_text("")
        result = subprocess.run(["bash", self.script], env=self.env | env, capture_output=True)
        calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        return result.returncode, calls

    def test_release_order_and_scope(self):
        code, calls = self.deploy()
        self.assertEqual(code, 0)
        actions = [next(i for i, args in enumerate(calls) if word in args)
                   for word in ("build", "--download-only", "stop", "--optimize-autoloader", "ci", "migrate", "up", "exec")]
        self.assertEqual(actions, sorted(actions))
        self.assertIn("COMPOSER_VENDOR_DIR=/tmp/gg-prefetch-vendor", calls[actions[1]])
        self.assertNotIn("COMPOSER_VENDOR_DIR=/tmp/gg-prefetch-vendor", calls[actions[3]])
        migration = calls[actions[-3]]
        self.assertIn("--force", migration)
        self.assertIn("--no-interaction", migration)
        self.assertTrue(any("gg-frontend" in args and args[-3:] == ["npm", "run", "build"]
                            for args in calls[:actions[-3]]))
        self.assertTrue(all("--no-deps" in args for args in calls if args[0] in ("up", "run")))
        self.assertTrue(all("gg-mariadb" not in args for args in calls if args[0] != "ps"))
        self.assertTrue(all("down" not in args and "update" not in args for args in calls))
        self.assertEqual([args[-1] for args in calls if args[0] == "up"][-1], "gg-nginx")

    def test_invalid_environment_or_missing_db_stops_before_build(self):
        for options in ({"TEST_NODE_ENV": "development"}, {"TEST_DB": ""}, {"TEST_ORIGIN": "http://gg-nginx:80"}):
            code, calls = self.deploy(**options)
            self.assertNotEqual(code, 0)
            self.assertTrue(all(args[0] in ("config", "ps") for args in calls))

    def test_missing_lock_and_overlapping_release(self):
        import fcntl
        descriptor = os.open(self.root, os.O_RDONLY)
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX)
            self.assertEqual(self.deploy(), (1, []))
        finally:
            os.close(descriptor)
        (self.root / "backend/composer.lock").unlink()
        self.assertEqual(self.deploy(), (1, []))

    def test_failures_stop_at_the_failed_step(self):
        for word in ("build", "--download-only", "--optimize-autoloader", "ci", "migrate", "nginx"):
            code, calls = self.deploy(FAIL_ON=word)
            self.assertNotEqual(code, 0)
            self.assertIn(word, calls[-1])

    def test_service_readiness_timeout_fails_the_release(self):
        self.command("sleep", "#!/bin/sh\nexit 0\n")
        code, calls = self.deploy(FAIL_ON="node")
        self.assertNotEqual(code, 0)
        self.assertEqual(sum("node" in args for args in calls), 30)

    def test_node_volume_reinstalls_after_lock_or_runtime_change_and_retries_failure(self):
        self.command("node", '#!/bin/sh\necho "${TEST_NODE_VERSION:-v22}"\n')
        self.command("npm", '#!/bin/sh\nif [ "$1" = "--version" ]; then echo 12; exit 0; fi\n'
                            'echo "$*" >> "$LOG"\n'
                            '[ "${FAIL_NPM:-0}" = 0 ] && mkdir -p node_modules\n')
        path = self.root / "frontend"
        (path / "package.json").write_text("{}")
        def start(**env):
            return subprocess.run(["sh", ROOT / "_docker/frontend/entrypoint.sh", "true"],
                                  cwd=path, env=self.env | env).returncode
        self.assertEqual(start(), 0)
        self.assertEqual(start(), 0)
        (path / "package-lock.json").write_text("changed")
        self.assertNotEqual(start(FAIL_NPM="1"), 0)
        self.assertEqual(start(), 0)
        self.assertEqual(start(TEST_NODE_VERSION="v24"), 0)
        self.assertEqual(self.log.read_text().splitlines(), ["ci --include=dev --no-audit --no-fund"] * 4)


if __name__ == "__main__":
    unittest.main()
