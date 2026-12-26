from unittest import TestCase
from unittest.mock import patch

import collect


class DashboardTests(TestCase):
    def test_job_selection(self):
        job = [1, "nightly-test / test-a5 (0)", "success", "completed", None, None]
        skipped = [2, "check-all-jobs", "success", "completed", None, None]
        data = collect.normalize(dict(result="success", jobs=[job, skipped]))
        self.assertEqual(data["tests"], [[1, "test-a5 (0)", "success", "A5", None]])
        with self.assertRaises(ValueError):
            collect.normalize(dict(result="success", jobs=[job, job]))

    @patch("collect.api")
    def test_workflow_scope(self, api):
        api.return_value = {"workflow_runs": [dict(
            id=1, created_at="2026-01-01", head_sha="abcd", conclusion="action_required",
            status="completed", run_attempt=1, pull_requests=[], display_title="private")]}
        row = collect.summary("pr")[0]
        self.assertEqual(row["result"], "action_required")
        self.assertIsNone(row["pr"])
        self.assertNotIn("display_title", row)
        self.assertIn("event=pull_request", api.call_args.args[0])
        collect.summary("kernel")
        self.assertEqual(api.call_args.args[1], "sgl-kernel-npu")
        self.assertIn("event=schedule", api.call_args.args[0])
        self.assertIn("branch=main", api.call_args.args[0])

    @patch("collect.api", return_value={})
    def test_missing_feed(self, api):
        with patch("builtins.print"):
            self.assertIsNone(collect.summary("coverage"))
