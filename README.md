# DOTA2 选人推荐器

下载并解压仓库，用浏览器打开 [web/index.html](web/index.html) 即可离线选人。选择自己打几号位，再点「＋ 队友」或「＋ 对手」，用中文、别名或英文缩写搜索。双方每个英雄的位置都能独立指定或留空，可另加禁用名单。每次修改都会重新推荐最多 5 个英雄，点开结果可查样本场次和胜负。

推荐和评估共用 7.42 与 7.42a 的合并样本，按开赛时间排除 7.41。页面显示统计快照的时间和场次，估算胜率仅用于排序；这次回测中，加入阵容信息的预测收益很小且方向不一致。[评分方法与复现步骤](docs/draft.md) · [留出集评估](docs/draft-evaluation.json)

## 数据采集与历史记录

- [OpenDota 数据进展与初版方案](docs/opendota-progress.md)
- [采集脚本使用说明](docs/opendota-collection.md)
- [真实样例与字段说明](samples/opendota/README.md)
- [个人 OneDrive：云端备份与恢复](docs/onedrive-backup.md)

采集脚本要求 Python 3.10 及以上，无第三方包依赖。完整测试另需 Node.js 18+。在仓库根目录运行：

```bash
python scripts/collect_opendota.py --source ranked --output data/opendota/ranked-demo --detail-limit 100 --max-list-pages 1 --request-limit 180 --daily-budget 180 --rpm 50
python -m unittest discover -s tests -v
```

`--source ranked` 通过 Explorer 直接取得全英雄选择天梯 ID，再读取 Valve 元数据中的官方职责，无需先解析录像。`--detail-limit 100` 表示处理 100 个比赛 ID，成功和失败都计入，合格样本需要另行检查版本、职责、英雄、胜负、时长和离开状态。

完整运行数据保存在云工作区的 `data/`，默认由 Git 忽略；原 830 场的训练集、报告和完整原始归档另存 GitHub，后续新批次完整数据保存在 OneDrive，GitHub 保留进度、校验报告和代码。目录存在于云环境不等于已经保存到你的电脑或远端。历史计数与当前可恢复数据请以进展文档中最新日期的记录为准。

截至北京时间 2026-11-23 10:32，OneDrive 的 39 个完成批次已全量回读校验，合格去重总数为 **12404 场**；5000 场基线检查点已达到，历史与新增合计 **50000 场**的目标还差 **37596 场**。后续新增仅接受 **7.42（OpenDota 编号 61）**。采集时标签为 7.41 的 9406 场、7.42 的 2998 场；按固定版本表和开赛时间推算为 8951 场、3453 场，历史原始记录保留。第一版模型会话从[数据恢复、字段和切分交接入口](docs/opendota-progress.md#第一版模型会话接手入口)及[批次哈希快照](samples/opendota/continuation-20261123.json)接手，现有定时任务继续采集和保存数据。采集规则和精度估算见[持续采集说明](docs/opendota-collection.md#6-继续采集到-5-万场)。

OneDrive 的 `upload`、`verify`、`restore` 已完成当前任务真实存取验收和 50 项离线测试。[开发任务实测](samples/opendota/ranked-official-20261112-1000/onedrive-storage-e2e-20261113.json)。2026-11-13 用户重新发布环境后，在独立新任务实测工具自动恢复、授权恢复、原备份校验恢复、新批次上传校验和新批次恢复，五项全部通过。[新任务验收记录](samples/opendota/ranked-official-20261112-1000/onedrive-published-acceptance-20261113.json)。当前约定的临时方案已交付：显式使用 Graph beta 读取，单文件上传上限 200 MiB；原 401 根因仍未确定。操作见 [OneDrive 说明](docs/onedrive-backup.md)。
