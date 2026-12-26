"""Security invariants for GitHub Actions and release jobs."""

from pathlib import Path
import re

import pytest
import yaml

GITHUB = Path(__file__).resolve().parents[2] / ".github"


def _workflow(name):
    return yaml.safe_load((GITHUB / "workflows" / name).read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "path", sorted((GITHUB / "workflows").glob("*.y*ml")), ids=lambda p: p.name
)
def test_workflow_permissions_and_action_pins(path):
    workflow = _workflow(path.name)
    assert workflow["permissions"] == {"contents": "read"}
    for job in workflow["jobs"].values():
        for step in [job, *job.get("steps", [])]:
            assert "${{" not in step.get("run", ""), (
                "Pass expressions through env, not shell source"
            )
            action = step.get("uses", "")
            if not action or action.startswith("./"):
                continue
            assert re.fullmatch(r"[^@]+@[a-f0-9]{40}", action), action
            if action.startswith("actions/checkout@"):
                assert step["with"]["persist-credentials"] is False


def test_dependabot_waits_before_routine_updates():
    config = yaml.safe_load((GITHUB / "dependabot.yml").read_text(encoding="utf-8"))
    assert all(entry["cooldown"]["default-days"] >= 7 for entry in config["updates"])


def test_only_artifact_publish_job_gets_oidc():
    jobs = _workflow("pypi-release.yml")["jobs"]
    assert "permissions" not in jobs["build"]
    assert "environment" not in jobs["build"]
    publish = jobs["publish"]
    assert publish["needs"] == "build"
    assert publish["permissions"] == {"id-token": "write"}
    assert publish["environment"]["name"] == "pypi"
    download, upload = publish["steps"]
    assert download["uses"].startswith("actions/download-artifact@")
    assert download["with"]["name"] == jobs["build"]["steps"][-1]["with"]["name"]
    assert download["with"]["path"] == upload["with"]["packages-dir"]
    assert upload["uses"].startswith("pypa/gh-action-pypi-publish@")


@pytest.mark.parametrize(
    "workflow,job", [("pypi-release.yml", "build"), ("docker-release.yml", "build-and-push")]
)
def test_release_validates_checked_out_commit_before_build(workflow, job):
    checkout, verify, *_ = _workflow(workflow)["jobs"][job]["steps"]
    assert checkout["uses"].startswith("actions/checkout@")
    assert checkout["with"]["fetch-depth"] == 0
    assert checkout["with"]["ref"] == "${{ github.sha }}"
    command = verify["run"]
    assert "${{" not in command
    assert "GITHUB_REF" in command and "GITHUB_SHA" in command
    assert "git merge-base --is-ancestor" in command and "origin/main" in command


@pytest.mark.parametrize(
    "workflow,job", [("pypi-release.yml", "build"), ("docker-release.yml", "build-and-push")]
)
def test_releases_require_the_same_blocking_python_audit_as_ci(workflow, job):
    audit = "python-dependencies"
    jobs = _workflow(workflow)["jobs"]
    assert jobs[job]["needs"] == audit
    assert "always()" not in jobs[job].get("if", "")
    assert jobs[audit]["steps"] == _workflow("security.yml")["jobs"][audit]["steps"]
    assert not jobs[audit].get("continue-on-error")
    checkout, run_audit = jobs[audit]["steps"]
    assert checkout["with"]["persist-credentials"] is False
    assert run_audit == {"uses": "./.github/actions/audit-python"}
    action = yaml.safe_load((GITHUB / "actions/audit-python/action.yml").read_text())
    steps = action["runs"]["steps"]
    assert all(not step.get("continue-on-error") for step in steps)
    for step in steps:
        if "uses" in step:
            assert re.fullmatch(r"[^@]+@[a-f0-9]{40}", step["uses"])
    commands = [s["run"] for s in steps if s.get("run", "").startswith("pip-audit ")]
    assert len(commands) == 3
    assert all("--ignore-vuln" not in cmd and "||" not in cmd for cmd in commands)
