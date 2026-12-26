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

    def test_legacy_names(self):
        def job(jid, name):
            return [jid, name, "success", "completed", None, None]
        run = collect.normalize(dict(result="success", jobs=[
            job(1, "nightly-4-npu-a3 / run (0)"),
            job(2, "nightly-8-npu-a3 / run (0)"),
            job(3, "nightly-acc / acc-a5"),
            job(4, "nightly-acc / acc-a5")]))
        keys = [t[1] for t in run["tests"]]
        self.assertEqual(len(set(keys)), 4)
        self.assertEqual(keys[0], "nightly-4-npu-a3 (0)")
        self.assertIn("[id 4]", keys[-1])

    @patch("collect.jobs_for")
    def test_attempts(self, jobs):
        j = [10, "nightly-4-npu-a3 / run (0)", "success", "completed", None, None]
        jobs.side_effect = [[j], [[9, j[1], "failure", *j[3:]]]]
        r = collect.snapshot(dict(id=123, created_at="now", head_sha="abc", conclusion="success", run_attempt=2))
        self.assertEqual(r["first"][0][2], "failure")
        self.assertEqual(r["tests"][0][2], "success")

    def test_numeric_metrics_only(self):
        import io, zipfile
        from metrics import extract
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("a/metrics.json", '{"metrics":{"accuracy":0.91,"tpot":true,"ttft":"x","debug":1},"baselines":{"accuracy":0.9}}')
            z.writestr("logs.txt", "unrelated")
        self.assertEqual(extract(buf.getvalue()), {"values":{"accuracy":0.91},"baseline":{"accuracy":0.9}})

    def test_empty_metrics(self):
        import io, zipfile
        from metrics import extract
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("metrics.json", '{"metrics":{},"status":"fail"}')
        self.assertEqual(extract(buf.getvalue())["values"], {})

    def test_signal_labels(self):
        from signals_ci import classify
        self.assertEqual(classify(b"torch.npu.OutOfMemoryError: NPU out of memory"),"oom")
        self.assertEqual(classify(b"AssertionError: score too low"),"assert")
        self.assertEqual(classify(b"ModuleNotFoundError: No module named sample"),"dependency")
        self.assertEqual(classify(b"Run test"),"unknown")
