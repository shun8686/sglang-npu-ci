# SGLang NPU CI 看板方案

## PR、Runner 和归档

[PR CI](https://shun8686.github.io/sglang-npu-ci/#pr) 统计最近 100 次 pull_request 运行。最新结果为 success、failure 或 timed_out 的运行计入有效分母。重跑按 run_attempt 大于 1 统计，不把新提交当作重跑。首跑仅使用可取得的首次有效结论，待审批、取消和缺失状态不计入。总历时是 created_at 至 updated_at 的近似值。慢任务来自最多 20 次最近有效运行的最新 Job，包含检查和构建。不能据此推断所有 PR 实际在 NPU 执行的用例通过率。

[Runner 等待](https://shun8686.github.io/sglang-npu-ci/#runners) 对已返回成功或失败结论的 Nightly 测试 Job 计算 created_at 到 started_at 的秒数。无时间或时间倒置时不计入等待分布。分位数使用最近秩法，执行时间沿用分钟精度。无法从等待推断物理卡利用率。超时率只统计 GitHub timed_out。

[指标历史](https://github.com/shun8686/sglang-npu-ci/tree/metrics-history) 按 UTC 月份和 Job ID 存储已采集的非空指标、基线及测试来源。构建先读取历史分支并合并新数据，仅归档任务持有仓库内容写权限，在 main 构建时按变更提交月度 JSON。页面读取最近 90 轮，更早的数据可在分支查看。归档无法补回过期且从未采集的测量值。

## 每日简报与失败分析

[每日简报](https://shun8686.github.io/sglang-npu-ci/#daily) 以北京时间选择 Nightly 运行，默认显示最近完成的一轮。简报随数据刷新生成，可复制或下载 Markdown，不会自动发送。所选日期与测试矩阵、首页和失败分析同步。

[失败分析](https://shun8686.github.io/sglang-npu-ci/#failures) 按 GitHub 启动或超时结论、单项基线、日志关键词的顺序给出首个匹配分类。日志仅检查最近七轮的失败 Job，每次最多读取 18 个尚未缓存的结果，匹配末尾 2 MB。仅保留 Job ID 和分类代码。未读到日志或没有匹配依据时显示待排查。关键词可能匹配到次生错误，不能用于认定根因。

[精度与性能](https://shun8686.github.io/sglang-npu-ci/#benchmarks) 可切换指标和配置，对照实测与当轮基线。横轴按有效测量顺序排列，缺测日期不插值。首页摘要只统计选中轮次，图表显示所选历史窗口。六个工作流来源均不可用时停止发布，保留上次在线版本。

## 测试排序与精度性能

[测试矩阵](https://shun8686.github.io/sglang-npu-ci/#matrix) 默认优先展示所选轮次的任务，依次排列 A3、A5、多机，再按基础、精度、性能及卡数、分片自然排序。可以按失败次数、当前失败、耗时或名称切换。窗口失败数覆盖所选历史窗口，包括运行中已经结束的 Job。

[精度与性能](https://shun8686.github.io/sglang-npu-ci/#benchmarks) 读取最近七轮可用的多机 GPQA 和性能报告，按 Job ID 缓存数值。星号标出尚未结束的轮次。按测试配置和指标取最近有效读数。精度和吞吐越高越好，TTFT 与 TPOT 越低越好。单项比较只依据报告基线，测试环境可能变化。吞吐原值可能是请求或 token 吞吐，不能直接横向比较。

只处理不超过 8 MB 的归档和 64 KiB 的单个 metrics.json。跳过缺失、过期、未授权或无法匹配当前尝试的报告，不读取节点日志。baseline-samples.json 保存首批脱敏数值，后续按可用权限增量采集。没有有效读数的报告单独计数。缓存失效时会从月度归档、首批数据和仍可访问的报告重建。

## 历史分析

[趋势](https://shun8686.github.io/sglang-npu-ci/#trend) · [稳定性](https://shun8686.github.io/sglang-npu-ci/#stability) · [模型](https://shun8686.github.io/sglang-npu-ci/#models)

- 默认最近 30 轮，可选 7 或 90 轮，按 main 的定时运行计数。分析页排除未结束的运行。趋势汇总按有效 Job 数加权，任务组合随时间变化。
- 同轮恢复只比较同一 run 的首次尝试和最新结果。跨轮切换表示相邻可比结果变动，不能判定根因。缺少稳定分片标识的重复名称附加 Job ID，保留在总数里并排除跨轮匹配。
- 模型页从多机任务名称识别家族，每个配置保留最后一次有效观测。历史配置可能已停用，结果不表示完整支持或精度达标。
- .history 仅缓存已结束运行，更新时间或尝试次数变化会重新采集。GitHub Actions 缓存丢失后从公开 API 重建。缓存不随 Pages 发布，不能替代永久归档。

## 当前版本

[在线首页](https://shun8686.github.io/sglang-npu-ci/) · [部署记录](https://github.com/shun8686/sglang-npu-ci/actions/workflows/pages.yml)

- Nightly 异常按选中日期往前查所选 7、30 或 90 轮窗口内同名 Job。仅成功与失败类参与比较，略过缺测、取消和跳过。首个样本失败单独标记。代码差异链接仅用于排查。
- 工作流总览独立显示最近 100 次 PR 运行、10 次 Release 标签推送和各 14 次 main 定时运行（PR 巡检、Nightly 镜像、精准选测基线、算子）。色条最多 14 次，详情按新到旧展开。PR 计数不去重，可能包含仅通过门禁的运行。镜像和基线只反映工作流结论。
- 附加来源不可用时单独标记，核心 Nightly 采集失败时保留上次发布。页面打开时如快照超过两小时会提示。运行 python -m unittest 检查采集口径。
- 下文包含后续规划。完整的单机精度性能与真实覆盖率尚未上线。

## 目标和边界

值班同学打开首页，30 秒内能判断哪一轮异常、哪个分片首次变红、是否需要找模型或基础设施负责人，并能跳到对应 Actions Job。贡献者能查 PR 实际跑了哪些测试。版本负责人能查目标环境最近一次通过的精度、性能和镜像组合。

参考 [ROCm Summary](https://rocm.github.io/sglang-ci/summary/) 的摘要、专题和 Needs attention。NPU 首页优先展示异常、单机与多机差异、数据新鲜度。保留 UTC 与北京时间切换的设计，原型统一用北京时间。建议独立仓库 sglang-npu-ci，先只读 sgl-project/sglang，二期接 sgl-project/sgl-kernel-npu。无需占用 NPU Runner。

## 交付状态

运行 python collect.py 生成 site/data.js 后，可离线打开 site/index.html。目前支持 main 定时 Nightly 最近 90 次、最新结果、A3/A5 单机与多机、分片矩阵、筛选、耗时及 Job 链接。点击日期下拉切换摘要，表格筛选不改变摘要。模型可在多机 Job 名中搜索，单机分片无法据此推断全部模型。源码检查基于本地 sglang 05be8e4ea8，运行结果按各自 SHA。[访问个人看板](https://shun8686.github.io/sglang-npu-ci/)。

2026-12-20 至 25 日六轮均失败，153/180 测试 Job 通过。12 月 25 日 27/30，单机 A3 12/14、A5 1/1、多机 14/15。26 日采样时仍在跑。12 月 24 日有重跑，不能用最新结果推断首跑稳定性。可复核 [25 日运行](https://github.com/sgl-project/sglang/actions/runs/51621171189) 和 [24 日运行](https://github.com/sgl-project/sglang/actions/runs/51377200404)。

## 页面与依赖

|优先级与入口|显示内容|数据源和前置工作|
|---|---|---|
|P0 /summary/|最后完成与正在运行分开。新增失败、持续失败、恢复、超时、数据过期。每卡给分子分母和详情链接|原型位于根目录。上线时按相同任务最近两次可比执行判定变化，缺样本显示未知|
|P0 /nightly/|7/30 天矩阵、分片耗时、失败排行、最后一次成功 SHA、变更区间|nightly-test-npu.yml 和 nightly-test-npu-e2e-multi-node.yml。多机由父流程调用，避免重复计数。奇偶日任务按实际计划比对|
|P0 /pr/|PR、提交、首跑与最终结果、取消、排队、耗时 P50/P95、慢分片|pr-test-npu.yml、full-test-npu.yml、nightly-pr-test-npu.yml 分开。后者每天两次定时跑，不算开发者 PR。按 PR + head SHA + workflow 去重，保留历史尝试|
|P0 /images/|Nightly 和 Release 构建状态、最后成功时间与 SHA|release-docker-npu-nightly.yml、release-docker-npu.yml。镜像可拉取、实际使用的 digest 和版本须另外验证|
|P0 /coverage/|精准选测基线任务是否成功、最新时间|coverage-collection-npu.yml 委托 PR 流程发布到 OBS。验证授权、更新时间和文件格式后再显示映射规模。代码行覆盖率另需覆盖报告|
|P1 /models/|按模型、量化、卡数、单机/多机、PD 分离、HiCache、任务类型查最近通过、失败、未测|test/registered/npu 下的注册信息 + 实际执行清单。Day-0 需维护目标模型、负责人、必过配置和期限。注册、实跑、达标分三列|
|P1 /benchmarks/|精度分数、阈值、吞吐、TTFT、TPOT、趋势与回退|先验证成功样本的 metrics.json，缺字段逐步补齐。按模型版本、数据集、精度、拓扑、并发、输入输出长度、缓存、软硬件分组|
|P1 /kernel/ 与 /diffusion/|依赖仓每日构建、算子测试、扩散一致性失败|sgl-kernel-npu 的 daily-build-test.yml、daily-test-kernels.yml，主仓 ci-failure-monitor-diffusion-npu.yml。只有能对应实际 wheel 版本时才关联故障|
|P2 /runners/|排队和超时趋势先行，在线率、卡利用率、设备异常后补|Job 创建到启动仅近似等待，依赖等待另标。真实容量需资源池管理员提供脱敏汇总。禁止公开节点标识|
|P2 通知与定位|失败聚类、责任人、飞书日报、候选 PR、可选二分|先由人工校验分类准确率。代码变更列表只作为线索。通知、重跑和二分需单独的写权限、预算及授权|

## 数据与部署

1. 当前 Python 标准库 + gh 每次读取 90 个 run 的元数据，分页读最新 Jobs，生成静态 data.js。纯 HTML/CSS/JS 用相对路径，浏览器无 token。每天北京时间 03:15、07:15、11:15、15:15、19:15、23:15 计划刷新，实际以页脚时间为准。采集失败阻止部署，沿用上次成功页面。精度与性能数值已按月归档。PR 与 Nightly 的完整 Job 明细仍按窗口展示。
2. 正式版按 updated_at 增量采集并回扫最近 48 小时，重新检查未结束和重跑的 run。PR 先拉 run，再对变更项读 jobs。处理分页、限流退避和重试。每天补漏，连续两次未刷新显示过期。按月压缩归档到独立数据分支，单独授予归档任务写权限。Pages 仅发布最近 30 天详情、90 天趋势和月汇总，按需加载。避免源仓修改触发循环。
3. 事实表主键 repo + run_id + attempt + job_id，保留 event、head_sha、status、conclusion、各时间戳和来源 URL。稳定任务键采用 workflow + suite + platform + topology + partition + case_id，改名维护别名。历史分片按名称末段匹配，正式版应检测重名和未解析项，防止静默丢数据。
4. 原型通过率 = success / (success + failure + timed_out + startup_failure)，取消、跳过、未完成不进分母，分母为零显示未知。正式版把审批阻塞与执行失败分开。整轮结论取 GitHub 原值。全量首跑、重跑恢复、最终通过分别统计。同 SHA 重跑恢复是疑似不稳定信号，不能直接归因。
5. 报告建议新增小型 npu-result-v1.json，字段包括 schema_version、case_id、status、model_revision、dataset、hardware、cards、topology、image_digest、cann、torch_npu、kernel_version、workload、metrics、units、baselines、direction、failure_stage。失败也上传状态。现有 Kimi dummy 失败样本 metrics 和 baselines 为空，显示无测量，禁止填零。部分测试 artifact 只保留 7 天，应尽早采集。仅提取白名单数字和枚举，不公开原包、日志、机器名或内部地址。跨仓下载先验证 Actions 读取权限，必要时用限仓只读 GitHub App。
6. 建议同配置最近 7 次有效测量中位数作为观察基准，至少 5 个样本，吞吐降超 5% 或延迟升超 10% 连续两次才提示，精度采用套件原阈值。版本切换标记断点。阈值需用历史数据校准，初期不作为合并门禁。

## 上线步骤与验收

- 将本目录作为独立仓库根目录，保留仓库中所有已跟踪文件并先准备 metrics-history 分支。本地样本 night-*.json、verify.py 和 preview.png 可不发布。仓库 Settings → Pages → Source 选择 GitHub Actions，main 分支手动运行 NPU dashboard。预期入口 https://shun8686.github.io/sglang-npu-ci/ 。检查组织 Pages 政策、跨仓读取、部署环境限制及 Actions 版本兼容性。尚未在目标组织执行。
- 本地刷新需 Python 3.11+ 和已登录的 gh，运行 python collect.py。python collect.py --sample 使用本地固定样本（仓库未附带）。verify.py 需要 Playwright 和 Edge，针对固定样本测试。正式部署前增加无数据、重跑、分页、取消、跳过、任务重名及字段漂移测试。
- 估算按一名熟悉 CI 的工程师，权限等待另计。原计划第 1 周用 3–5 人日完成 Pages、异常列表、PR 和镜像摘要、基线新鲜度。抽查至少 3 轮与 Actions 逐项一致，无重复统计，失败可一步跳转。
- 第 2–3 周用 5–10 人日完成历史归档、首跑与重跑、模型清单和一组精度与性能试点。验收要求能从曲线追到测试配置和原始运行，缺失数据不产生回退。
- 第 4 周起按权限与数据质量排期。CI 维护者负责采集和口径，模型负责人维护目标矩阵，基础设施团队提供资源汇总。先小范围验证告警，再决定是否接入自动处置。

参考 [上游工作流](https://github.com/sgl-project/sglang/tree/main/.github/workflows)、[Jobs API](https://docs.github.com/en/rest/actions/workflow-jobs)、[Artifacts API](https://docs.github.com/en/rest/actions/artifacts)、[Pages 工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
失败分析页显示本轮日志扫描覆盖数。failure-samples.json 只保存本地首次扫描的公开 Job ID 和分类。在线构建对跨仓日志的访问可能受限，后续没有日志的记录会回退到基线和工作流结论。

## 模型、测试覆盖和双语页面

- [Day-0](https://shun8686.github.io/sglang-npu-ci/#day0) 使用上游 main 当前 Nightly 多机矩阵作为跟踪清单。平台按工作流镜像推断，配置按名称和所属任务解析。展示最近一次有效结果，不推断单机支持、上线日期或发布验收。
- [测试覆盖](https://shun8686.github.io/sglang-npu-ci/#coverage) 静态解析 test/registered/npu 下直接调用 register_npu_ci 的文件与非禁用套件，不执行上游代码。仅把至少一个分片出现有效结果的同名套件计为命中。OBS 映射统计有文件关联的测试条目与去重源码路径，单独显示来源时间，不能换算为行覆盖率。
- 失败分析在窗口内回溯至本段最早观测到的失败，最近七个相邻提交区间可展开提交标题提及的 PR。星号为平台或模型关键词匹配，不代表因果。非相邻区间仍可跳转完整差异页。
- Runner 热力图按 Job 创建的北京时间、星期与两小时时段显示 P95，单元格标注样本数。A3、A5、多机沿用原有分组。
- [English](https://shun8686.github.io/sglang-npu-ci/en/) 与中文共用同一数据快照。构建通过 english.py 和 en.txt 生成静态英文文件。可用 python -c "from english import build_english; build_english()" 重新生成。语言切换保留专题，筛选回到默认值。在线采集需工作流检出 upstream 子目录，本地没有上游源码时只显示其余模块。

## 报告、资源和版本

- 每次成功构建都会更新 [日报](https://shun8686.github.io/sglang-npu-ci/daily.md) 和 [周报](https://shun8686.github.io/sglang-npu-ci/weekly.md)，中英文各一份。以最近完成的运行创建日期为截止日期，北京时间，七个自然日与前七日比较，缺跑不补零。仅发布在 Pages，不外发。
- [性能告警](https://shun8686.github.io/sglang-npu-ci/#alertsView) 逐项核对报告基线。按同名 Job、平台、配置 CANN 和报告阈值取最多七次先前成功的正值，至少五次才计算中位数。吞吐下降超过 5% 或 TTFT、TPOT 上升超过 10% 时标记回退。未知版本仅核对报告阈值。该信号只供排查，不能隔离模型和驱动变化。
- [卡时](https://shun8686.github.io/sglang-npu-ci/#cost) 只汇总已结束轮次的成功和失败类测试。卡数优先取该 SHA 的 Runner 规格，其次取单机套件名或多机名称的独立数字 P 段。未识别的配置不进入估算。以整分钟执行时长乘卡数，包含准备时间，不计排队、取消和被重跑替换的尝试。结果不能用于实际计费。
- [版本对比](https://shun8686.github.io/sglang-npu-ci/#compare) 按 SHA 读取默认镜像 CANN 标记并缓存，缺失显示空值。对照同名 Job 的状态、耗时和共同指标，变化量按 B 减 A 计算。不同配置之间的差异不能直接归因于 CANN。
- 顶栏可以手动切换明暗模式，首次访问跟随系统，后续按浏览器本地偏好显示。
