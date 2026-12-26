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

    def test_wait_boundaries(self):
        from insights import elapsed
        self.assertEqual(elapsed("2026-12-25T23:59:55Z", "2026-12-26T00:00:03Z"), 8)
        self.assertIsNone(elapsed(None, "2026-12-26T00:00:03Z"))
        self.assertIsNone(elapsed("2026-12-26T00:01:00Z", "2026-12-26T00:00:03Z"))

    def test_archive_is_incremental(self):
        from insights import archive_metrics
        import tempfile, json
        from pathlib import Path
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            run = dict(id=1, date="2026-12-25T16:00:00Z", sha="a", tests=[[2,"model","success"]])
            sample = {"2":{"values":{"accuracy":0.9}}}
            archive_metrics([run],sample,path)
            archive_metrics([run],sample,path)
            run["tests"] = [[3,"second","success"]]
            archive_metrics([run],{"3":{"values":{"accuracy":0}}},path)
            self.assertEqual(set(json.loads((path/"2026-12.json").read_bytes())),{"2","3"})

    def test_pr_attempt(self):
        from insights import enrich_pr
        rows=[dict(id=10, attempt=2, result="success"),dict(id=11,attempt=1,result="action_required")]
        with patch("insights.Path.exists",return_value=False),patch("insights.Path.write_text"):
            enrich_pr(rows,lambda url:{"conclusion":"failure"},lambda rid:[])
        self.assertEqual(rows[0]["first"],"failure")
        self.assertNotIn("first",rows[1])

    def test_created_time(self):
        job=[5,"nightly-4 / run (1)","success","completed","2026-12-12T16:02:00Z",
             "2026-12-12T16:03:00Z","2026-12-12T16:00:00Z"]
        data=collect.normalize(dict(result="success",jobs=[job]))
        self.assertEqual(data["created"]["5"],job[-1])
        self.assertEqual(data["waits"]["5"],120)

    def test_static_registration(self):
        import tempfile, inventory
        from pathlib import Path
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            path=root/"test/registered/npu"
            path.mkdir(parents=True)
            (path/"sample.py").write_text('raise Exception()\nregister_npu_ci(suite="nightly-a")\nregister_npu_ci(suite="other",disabled="skip")')
            wf=root/".github/workflows"
            wf.mkdir(parents=True)
            (wf/"nightly-test-npu.yml").write_text("  test:\n    uses: nightly-test-npu-e2e-multi-node.yml\n    - name: glm_1p1d\n    image: set-image-config.outputs.image_a3\n")
            with patch("inventory.subprocess.check_output",return_value="abc"):
                info=inventory.declarations(root)
            self.assertEqual(info["suites"],{"nightly-a":1})
            self.assertEqual(info["targets"]["glm_1p1d"],["A3",False])

    def test_pr_keywords(self):
        import inventory, json
        blob=json.dumps(dict(commits=[{"commit":{"message":"[NPU] GLM (#42)"}}],total_commits=1))
        with patch("inventory.subprocess.check_output",return_value=blob),patch("inventory.Path.exists",return_value=False),patch("inventory.Path.write_text"):
            pair=inventory.candidates([dict(sha="a"),dict(sha="b")])["a...b"]
        self.assertEqual(pair["topics"]["42"],["glm","npu"])
        self.assertEqual(pair["pr"],[42])

    def test_declared_runner_and_card_fallback(self):
        from versions import parse_workflow
        from reporting import card_count
        wf = """  nightly-test-1-npu-a3:
    name: nightly-test-1-npu-a3
    with:
      runner_config: linux-aarch64-a3-2-
  multi:
    uses: ./.github/workflows/nightly-test-npu-e2e-multi-node.yml
    matrix:
      - name: sample_1p1d_16p_test
    image: needs.set-image-config.outputs.image_a3
"""
        cfg = parse_workflow(wf)
        self.assertEqual(cfg["multi"]["sample_1p1d_16p_test"], "A3")
        self.assertEqual(card_count({"config":cfg}, [1,"nightly-test-1-npu-a3 (0)","success","A3"]), (2,"runner"))
        self.assertEqual(card_count({}, [2,"x_1p1d_16p_test","success","多机"]), (16,"name"))
        self.assertEqual(card_count({}, [3,"x_1p1d_test","success","多机"]), (None,None))

    def test_median_alerts_do_not_mix_versions(self):
        from reporting import analyze
        runs=[dict(tests=[[i,"test","success","A3",1]],result="success",
                   config={"cann":{"A3":"9.2" if i<6 else "9.3"}}) for i in range(7)]
        samples={str(i):dict(values={"ttft":100 if i<5 else 120},baseline={"ttft":115}) for i in range(7)}
        analyze(runs,samples)
        self.assertEqual(runs[5]["checks"][0][6:],[True,True,5])
        self.assertEqual(runs[6]["checks"][0][6:],[True,False,0])
        self.assertIsNone(runs[4]["checks"][0][4])

    def test_weekly_calendar_boundary(self):
        from reporting import publish
        import tempfile
        from pathlib import Path
        runs=[dict(id=i, date=f"2026-12-{i:02}T16:15:00Z",sha="abc",tests=[[i,"test","success","A3",2]],result="success") for i in [1,2,8,9]]
        runs[-1]["result"]=None
        with tempfile.TemporaryDirectory() as td:
            publish(runs,{},Path(td))
            report=Path(td,"weekly.md").read_text(encoding="utf8")
            self.assertIn("2026-12-03 – 2026-12-09",report)
            self.assertIn("(2/2)",report)
            self.assertIn("(1/1)",Path(td,"en/daily.md").read_text(encoding="utf8"))
