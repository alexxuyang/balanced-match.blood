# balanced-match.blood

[![CI](https://github.com/alexxuyang/balanced-match.blood/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexxuyang/balanced-match.blood/actions/workflows/ci.yml)

[English](README.md) · [v0.1.0](https://github.com/alexxuyang/balanced-match.blood/releases/tag/v0.1.0) · [MIT](LICENSE)

在 UTF-8 文本中查找成对的分隔符，支持嵌套和多字符标记。包名为 `balanced_match`，纯 Blood 实现，无运行时依赖，无需系统能力。

跨平台 CI 和每周性能测试使用 Blood 0.0.28。手动运行 Benchmark 时，勾选 `compare_025` 可在同一台 Linux x64 机器上对照 0.0.25。

## 快速开始

在 Blood 项目根目录运行。

```sh
blood pkg add github:alexxuyang/balanced-match.blood@v0.1.0 --name balanced_match
```

将示例保存到应用源码目录，运行 `blood test`。

```blood
namespace app

test "nested braces" {
    let result = balanced_match.balanced("{", "}", "pre{a{b}c}post")
    let m = result ?? fail std.Malformed { at: 0 }
    assert m.start == 3 && m.end == 9
    assert m.pre == "pre" && m.body == "a{b}c" && m.post == "post"
}
```

### 连续匹配，避免复制文本

```blood
namespace app

test "scan adjacent pairs" {
    let text = "{one}{two}"
    let first = balanced_match.balanced_view("{", "}", text) ?? fail std.Malformed { at: 0 }
    let next = balanced_match.balanced_view_from("{", "}", text, first.end + 1) ?? fail std.Malformed { at: 0 }
    assert first.body == "one" && next.body == "two"
    assert next.pre == "{one}"
}
```

## 匹配规则

- `range(open, close, text)` 返回 `Option<Range>`。其中 `start` 和 `end` 分别指向左右分隔符首字节，均为从零开始的 **UTF-8 字节偏移**。例如 `😀【中】` 中两个括号的位置为 4 和 10。JavaScript 使用 UTF-16 代码单元计数。
- `balanced(open, close, text)` 返回 `Option<Match>`，除位置外还包含前缀 `pre`、内部文本 `body` 和后缀 `post`。只需要位置时用 `range` 即可。
- `balanced_view(open, close, text)` 和 `balanced_view_from(open, close, text, from)` 返回 `Option<MatchView>`，包含相同的五个字段。三个文本片段直接借用原文，使用期间需要保留原文且不能修改。需要独立字符串时使用 `balanced`。
- `range_from` 和 `balanced_from` 多接收一个起始字节偏移。连续查找时可从 `m.end + close.len` 继续。位置始终相对于原文，`pre` 保留完整前缀。
- 优先匹配首个完整外层。如果外层没有闭合，返回最靠左的完整内层。例如 `{{a}{b}` 返回的内部文本为 `a`。左右分隔符相同时取前两次出现的位置。支持重叠标记。分隔符为空或找不到匹配时返回 `.None`。
- 单字节分隔符使用深度计数，深层区块使用 SIMD 扫描。其他分隔符使用显式栈。引号和转义符均按普通文本处理。需要正则分隔符时可参考[官方 regex 包集成示例](tools/engine_tests.blood.in)，先找出两侧正则各自首次命中的文本，再按字面量配对。

## 性能对比

Apple M1 Max · macOS arm64 · Blood 0.0.25 Release · Node.js 24.19.0 · rustc 1.82.0 `-O`

在本组输入上，`range` 和 `balanced_view` 均快于 npm 的全部 16 项和 Rust 的全部 12 项可比用例。`balanced` 返回独立字符串，分别领先 15/16 和 11/12 项。64 KiB 前缀场景慢于 npm，64 KiB 后缀场景略慢于 Rust 适配器。

表中单位为**纳秒/次**，越低越好。独立运行两次，每次每种实现启动三个独立进程，每个进程每项预热 8 批、计时 11 批，取合计 66 个批次平均耗时的中位数。

- [npm balanced-match 5.0.2](https://www.npmjs.com/package/balanced-match/v/5.0.2) 和 Blood 均使用字符串分隔符。位置测试返回两个下标，完整测试还返回 pre、body 和 post。Blood 使用 UTF-8 字节偏移，balanced 返回独立字符串，balanced_view 借用原文，JavaScript 使用 UTF-16 下标和 String.slice，V8 可以共享底层存储。
- [Rust find-matching-bracket 0.2.0](https://crates.io/crates/find-matching-bracket/0.2.0) 的函数接收左括号位置并返回右括号位置。[Rust 驱动](tools/bench.rs.in) 在计时范围内先用 str::find 定位左括号。完整测试另用 to_owned 复制三个字段，借用测试返回 &str 切片，属于适配器实测。该库只支持三种单字符括号，也不会在外层未闭合时回退到内部配对。表中 — 表示不适用。

### `range` · 位置查找

| 场景 | Blood | npm | Rust |
|---|---:|---:|---:|
| 简单配对 | **7.45** | 26.18 | 15.45 |
| 两层嵌套 | **13.38** | 60.85 | 22.47 |
| 同级配对 | **4.83** | 27.70 | 13.32 |
| 中文及 Emoji | **18.21** | 76.05 | 29.94 |
| 嵌套标签 | **66.22** | 88.46 | — |
| 双花括号 | **27.61** | 39.66 | — |
| 相同分隔符 | **34.99** | 41.74 | — |
| 外层未闭合 | **51.37** | 59.59 | — |
| 连续 1,000 层 | **193.33** | 23,749.27 | 1,540.29 |
| 连续 10,000 层 | **1,778.94** | 232,128.91 | 14,956.71 |
| 含正文 10,000 层 | **6,892.80** | 236,481.78 | 65,824.87 |
| 64 KiB 前缀 | **983.74** | 1,534.23 | 45,509.45 |
| 64 KiB 内文 | **1,478.83** | 2,875.06 | 43,014.66 |
| 64 KiB 后缀 | **5.87** | 1,522.97 | 10.34 |
| 无左括号 | **906.14** | 1,524.17 | 2,029.41 |
| 无右括号 | **1,439.77** | 1,524.61 | 43,565.43 |

### `balanced` · 独立字符串

| 场景 | Blood | npm | Rust |
|---|---:|---:|---:|
| 简单配对 | **34.19** | 58.45 | 99.43 |
| 两层嵌套 | **43.31** | 88.63 | 107.67 |
| 同级配对 | **29.76** | 56.74 | 87.70 |
| 中文及 Emoji | **46.90** | 108.54 | 112.69 |
| 嵌套标签 | **94.16** | 116.57 | — |
| 双花括号 | **52.31** | 72.89 | — |
| 相同分隔符 | **59.65** | 66.22 | — |
| 外层未闭合 | **76.36** | 96.13 | — |
| 连续 1,000 层 | **253.71** | 23,753.58 | 1,625.00 |
| 连续 10,000 层 | **2,348.94** | 232,662.75 | 15,356.53 |
| 含正文 10,000 层 | **8,650.84** | 236,009.09 | 68,161.46 |
| 64 KiB 前缀 | 2,369.81 | **1,546.74** | 46,523.77 |
| 64 KiB 内文 | **2,921.18** | 2,993.35 | 44,352.86 |
| 64 KiB 后缀 | 1,456.70 | 1,554.45 | **1,439.83** |
| 无左括号 | **875.12** | 1,535.17 | 2,020.10 |
| 无右括号 | **1,431.70** | 1,530.57 | 43,782.55 |

### `balanced_view` · 借用视图

| 场景 | Blood | npm | Rust |
|---|---:|---:|---:|
| 简单配对 | **10.68** | 58.45 | 16.63 |
| 两层嵌套 | **15.44** | 88.63 | 23.77 |
| 同级配对 | **8.52** | 56.74 | 14.54 |
| 中文及 Emoji | **19.95** | 108.54 | 31.19 |
| 嵌套标签 | **70.08** | 116.57 | — |
| 双花括号 | **26.22** | 72.89 | — |
| 相同分隔符 | **34.15** | 66.22 | — |
| 外层未闭合 | **52.83** | 96.13 | — |
| 连续 1,000 层 | **199.56** | 23,753.58 | 1,529.29 |
| 连续 10,000 层 | **1,778.28** | 232,662.75 | 14,755.53 |
| 含正文 10,000 层 | **6,848.90** | 236,009.09 | 66,221.03 |
| 64 KiB 前缀 | **927.88** | 1,546.74 | 44,905.61 |
| 64 KiB 内文 | **1,463.97** | 2,993.35 | 42,806.31 |
| 64 KiB 后缀 | **9.50** | 1,554.45 | 12.16 |
| 无左括号 | **884.03** | 1,535.17 | 2,047.64 |
| 无右括号 | **1,435.26** | 1,530.57 | 44,367.19 |

[详细报告](benchmarks/README.md) · [第一轮原始数据](benchmarks/optimized-1.json) · [第二轮原始数据](benchmarks/optimized-2.json)

## 本地开发

将库与应用目录并排放置，在父目录的 `workspace.blood` 中写入 `Workspace { members: ["app", "balanced-match.blood"] }`。在应用的 `deps` 中添加 `Dep { name: "balanced_match" }`。

在库根目录运行检查。

```sh
blood check
blood lint
blood test
blood test --release
```

### 复现 npm 对照测试和性能测试

已在 Blood 0.0.28 下测试。对照程序将 npm 的下标换算成 UTF-8 字节偏移后，核对 30,724 组输入，包括七种分隔符组合下所有长度为 0 至 11 的 a、b 字符串。

```sh
set -eu
tmp=$(mktemp -d)
npm install --prefix "$tmp" --ignore-scripts --no-audit --no-fund balanced-match@5.0.2
node tools/compare.mjs "$tmp/node_modules/balanced-match"
curl -fsSL https://crates.io/api/v1/crates/find-matching-bracket/0.2.0/download -o "$tmp/bracket.crate"
tar -xzf "$tmp/bracket.crate" -C "$tmp"
for i in 1 2; do
  node tools/bench.mjs "$tmp/node_modules/balanced-match" "$tmp/find-matching-bracket-0.2.0" > "$tmp/results-$i.json"
done
```

可选的正则集成测试需要指定本地 Blood 官方 regex 包路径。

```sh
sh tools/engine.sh /path/to/blood/pkg/regex
```

## MIT

参考 [balanced-match](https://github.com/juliangruber/balanced-match)，保留[上游 MIT 声明](tools/LICENSE.balanced-match)。
