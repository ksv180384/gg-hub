import fcntl
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SHA = "a" * 40
DOCKER = """#!/usr/bin/env python3
import json, os, sys
from pathlib import Path

args = sys.argv[1:]
if args[:1] == ["compose"]:
    assert args[1:5] == ["-f", "docker-compose.yml", "-f", "compose.production.yml"]
    args = args[5:]
with open(os.environ["LOG"], "a") as log:
    print(json.dumps(args), file=log)
sha = os.environ["GG_RELEASE_SHA"]
if args[0] == "config":
    names = ["gg-php_8.4", "gg-frontend", "socket-server-nodejs", "gg-nginx"]
    services = {name: {"image": "registry.test/gg/" + kind + ":sha-" + sha}
                for name, kind in zip(names, ["php", "frontend", "socket", "nginx"])}
    services["gg-frontend"]["environment"] = {
        "VITE_SSR_API_ORIGIN": os.environ.get("TEST_ORIGIN", "http://gg-nginx:81"),
        "VITE_CONSTANT_PARTY_CHAT_ENABLED": "0"}
    print(json.dumps({"services": services}))
elif args[0] == "ps":
    print(os.environ.get("TEST_DB", "db"))
elif args[:2] == ["image", "inspect"] and "--format" in args:
    if "revision" in args[3]:
        build = "other" if os.environ.get("MIXED") and "/nginx:" in args[-1] else "ci-1"
        print(os.environ.get("TEST_LABEL", sha), build)
    else:
        print(os.environ.get("TEST_CHAT", "0"))
elif args[0] == "pull" and os.environ.get("MANIFEST_DELAY") and not Path("waited").exists():
    Path("waited").touch()
    sys.exit("manifest unknown")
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
        self.env = dict(os.environ, PATH=f"{self.bin}:{os.environ['PATH']}", LOG=str(self.log), HEAD_SHA=SHA)
        self.command("docker", DOCKER)
        self.command("git", '#!/bin/sh\necho "$HEAD_SHA"\n')
        self.command("sleep", "#!/bin/sh\nexit 0\n")
        (self.root / "backend/storage").mkdir(parents=True)
        (self.root / "backend/.env").write_text("APP_ENV=production")
        (self.root / "frontend").mkdir()
        (self.root / "frontend/package-lock.json").write_text("{}")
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
        return result.returncode, [json.loads(line) for line in self.log.read_text().splitlines()]

    def test_release_order_and_scope(self):
        code, calls = self.deploy(MANIFEST_DELAY="1")
        self.assertEqual(code, 0)
        pulls = [args[-1] for args in calls if args[0] == "pull"]
        self.assertEqual(pulls, [f"registry.test/gg/{kind}:sha-{SHA}" for kind in
                                 ("php", "php", "frontend", "socket", "nginx")])
        self.assertLess(max(i for i, args in enumerate(calls) if args[0] == "pull"),
                        next(i for i, args in enumerate(calls) if args[0] == "stop"))
        actions = [next(i for i, args in enumerate(calls) if word in args)
                   for word in ("pull", "inspect", "-r", "stop", "migrate", "up", "exec")]
        self.assertEqual(actions, sorted(actions))
        self.assertIn("--force", calls[actions[4]])
        self.assertTrue(all("gg-mariadb" not in args for args in calls if args[0] != "ps"))
        self.assertTrue(all(not {"build", "npm", "composer", "down", "prune"}.intersection(args) for args in calls))
        self.assertTrue(all("--no-deps" in args and "never" in args for args in calls if args[0] in ("run", "up")))
        self.assertTrue(all("--no-build" in args for args in calls if args[0] == "up"))

    def test_failed_preflight_leaves_existing_services_running(self):
        for opts in ({"TEST_DB": ""}, {"TEST_ORIGIN": "http://gg-nginx:80"}, {"FAIL_ON": "pull"},
                     {"TEST_LABEL": "wrong-revision"}, {"MIXED": "1"}, {"TEST_CHAT": "1"}, {"FAIL_ON": "-r"}):
            with self.subTest(opts=opts):
                code, calls = self.deploy(**opts)
                self.assertNotEqual(code, 0)
                self.assertFalse(any(args[0] in ("stop", "up") for args in calls))

    def test_missing_env_and_concurrent_release(self):
        descriptor = os.open(self.root, os.O_RDONLY)
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX)
            self.assertEqual(self.deploy(), (1, []))
        finally:
            os.close(descriptor)
        (self.root / "backend/.env").unlink()
        self.assertEqual(self.deploy(), (1, []))

    def test_failed_migration_and_readiness(self):
        code, calls = self.deploy(FAIL_ON="migrate")
        self.assertNotEqual(code, 0)
        self.assertFalse(any(args[0] == "up" for args in calls))
        code, calls = self.deploy(FAIL_ON="node")
        self.assertNotEqual(code, 0)
        self.assertEqual(sum("node" in args for args in calls), 30)
        self.assertFalse((self.root / ".deploy/image-history").exists())

    def test_only_obsolete_successful_release_tags_are_removed(self):
        for sha in [SHA, "b"*40, "b"*40]:
            code, calls = self.deploy(HEAD_SHA=sha)
            self.assertEqual(code, 0)
            self.assertFalse(any(args[:2] == ["image", "rm"] for args in calls))
        code, calls = self.deploy(HEAD_SHA="c"*40)
        self.assertEqual(code, 0)
        self.assertEqual({args[2] for args in calls if args[:2] == ["image", "rm"]},
                         {f"registry.test/gg/{name}:sha-{SHA}" for name in ["php", "frontend", "socket", "nginx"]})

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
