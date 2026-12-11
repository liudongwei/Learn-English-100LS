# tests/fixtures — QA 数据基准件

> 纪律：单一来源 + 基准钉死（决策 v3/v7）。fixture 不复制入库，**引用库内源文件 + 钉 commit + sha256**，防止数据分叉。

| 基准件 | 源路径（单一来源） | 引入 commit | 校验值 |
| --- | --- | --- | --- |
| v1 内容包（《诺丁山》，28 幕 / 1803 cue） | `mobile/src/data/notting-hill.100ls.json` | `ccf55f3` | sha256 `f6325427f1d6f86b431017ed40444988aa2b9d12d34fae6967d1cb13d05163de` |
| v1 本地存储形态（AsyncStorage 事实源） | `mobile/src/storage/progressStore.ts` | `ccf55f3` | 随代码演进，形态变更须同步本节 |
| v1 纯函数行为 | `mobile/src/utils/ls100Rules.ts` | 基准 @ `6bc0ea9`（去 color 重构后） | 行为快照 = `tests/pure/ls100Rules.test.ts` 全绿 |

## 校验方式

```sh
sha256sum mobile/src/data/notting-hill.100ls.json
# 与上表不一致 = 基准件被改动，停测并报 @pm
```

## 已知口径差异（迁移时必须显式处理，v2 上线前由 @developer-ai 在内容包 v2 定死）

- **场景序号基址**：v1 fixture 中 `scene.index` 为 **1 基**（scene-01.index = 1）；v2 端点契约 `P0101` 的 `sceneIndex` 校验规则是 **0 基**（`sceneIndex < 0` 越界）。v1 → v2 数据迁移必须显式定义 `index - 1 = sceneIndex` 映射，迁移用例（§api-cases 核心组 M3）按此断言。
- **cue id 语义**：v1 `cues[].id` 为全片 1 基序号，`scene.cueStartIndex/cueEndIndex` 为 cues 数组 0 基下界闭区间（不变量：`cueEndIndex == cueStartIndex + cueCount - 1`，已进纯函数基准）。

## 运行方式（纯函数行为基准）

见 `tests/pure/ls100Rules.test.ts` 文件头注释（tsc 临时编译 + node 直跑，零新依赖，`.tests-build/` 为临时产物已 gitignore）。
