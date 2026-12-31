# balanced-match.blood

[![CI](https://github.com/alexxuyang/balanced-match.blood/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexxuyang/balanced-match.blood/actions/workflows/ci.yml)

[简体中文](README.zh-CN.md) · [v0.1.0](https://github.com/alexxuyang/balanced-match.blood/releases/tag/v0.1.0) · [MIT](LICENSE)

Find a matching pair of nested delimiters in UTF-8 text. The pure Blood package `balanced_match` requires no dependencies or host capabilities.

Cross-platform CI and weekly benchmarks use Blood 0.0.28. Select `compare_025` when running Benchmark manually to compare with 0.0.25 on the same Linux x64 runner.

## Quick start

Run this in your Blood project.

```sh
blood pkg add github:alexxuyang/balanced-match.blood@v0.1.0 --name balanced_match
```

Save this example in your application’s source directory and run `blood test`.

```blood
namespace app

test "nested braces" {
    let result = balanced_match.balanced("{", "}", "pre{a{b}c}post")
    let m = result ?? fail std.Malformed { at: 0 }
    assert m.start == 3 && m.end == 9
    assert m.pre == "pre" && m.body == "a{b}c" && m.post == "post"
}
```

### Scan adjacent pairs without copying text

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

## Matching rules

- `range(open, close, text)` returns `Option<Range>`. Both `start` and `end` are zero-based **UTF-8 byte offsets** pointing to the first byte of each delimiter. For `😀【中】` the offsets are 4 and 10. JavaScript counts UTF-16 code units.
- `balanced(open, close, text)` returns `Option<Match>` with those offsets plus owned `pre`, `body` and `post` strings. Use `range` when you need only positions.
- `balanced_view(open, close, text)` and `balanced_view_from(open, close, text, from)` return `Option<MatchView>` with the same five fields. The slices borrow the input. Keep the input alive and unchanged while using them. Choose `balanced` for independently owned strings.
- `range_from` and `balanced_from` accept an extra byte offset. To scan consecutive pairs, resume at `m.end + close.len`. Positions remain relative to the original text and `pre` retains the whole prefix.
- The first outer pair wins. If it never closes, the leftmost complete nested pair wins. For `{{a}{b}` the body is `a`. Identical delimiters use the first two occurrences. Tokens may overlap. Empty delimiters and missing matches return `.None`.
- Single-byte delimiters use a depth counter and SIMD for deep blocks. Other delimiters use an explicit stack. It treats quotes and escapes literally. For regex delimiters, see the optional [official regex integration](tools/engine_tests.blood.in). It finds each first match once and passes those strings to the literal matcher.

## Performance

Apple M1 Max · macOS arm64 · Blood 0.0.25 Release · Node.js 24.19.0 · rustc 1.82.0 `-O`

On these inputs, `range` and `balanced_view` were faster in 16/16 npm cases and 12/12 Rust cases. With owned strings, `balanced` led in 15/16 and 11/12 respectively. It trailed npm on the 64 KiB prefix and the Rust adapter on the 64 KiB suffix.

Tables show **ns per call**, lower is better. Each value is the median of 66 batch averages across two runs, each with three fresh processes per implementation, eight warm-up batches and eleven timed batches per case per process.

- [npm balanced-match 5.0.2](https://www.npmjs.com/package/balanced-match/v/5.0.2) uses UTF-16 indices. Both full-result tables use the same JS function. V8 may share storage for `String.slice`.
- [Rust find-matching-bracket 0.2.0](https://crates.io/crates/find-matching-bracket/0.2.0) expects a known opening position. The [timed adapter](tools/bench.rs.in) includes `str::find` and uses `to_owned` or borrowed `&str` for the three fields. A dash marks unsupported delimiters or recovery behavior.

### `range` · Offsets

| Case | Blood | npm | Rust |
|---|---:|---:|---:|
| Simple pair | **7.45** | 26.18 | 15.45 |
| Two levels | **13.38** | 60.85 | 22.47 |
| Adjacent pairs | **4.83** | 27.70 | 13.32 |
| Chinese and emoji | **18.21** | 76.05 | 29.94 |
| Nested tags | **66.22** | 88.46 | — |
| Double braces | **27.61** | 39.66 | — |
| Identical delimiters | **34.99** | 41.74 | — |
| Unclosed outer pair | **51.37** | 59.59 | — |
| 1,000 levels | **193.33** | 23,749.27 | 1,540.29 |
| 10,000 levels | **1,778.94** | 232,128.91 | 14,956.71 |
| 10,000 levels with text | **6,892.80** | 236,481.78 | 65,824.87 |
| 64 KiB prefix | **983.74** | 1,534.23 | 45,509.45 |
| 64 KiB body | **1,478.83** | 2,875.06 | 43,014.66 |
| 64 KiB suffix | **5.87** | 1,522.97 | 10.34 |
| No opener | **906.14** | 1,524.17 | 2,029.41 |
| No closer | **1,439.77** | 1,524.61 | 43,565.43 |

### `balanced` · Owned strings

| Case | Blood | npm | Rust |
|---|---:|---:|---:|
| Simple pair | **34.19** | 58.45 | 99.43 |
| Two levels | **43.31** | 88.63 | 107.67 |
| Adjacent pairs | **29.76** | 56.74 | 87.70 |
| Chinese and emoji | **46.90** | 108.54 | 112.69 |
| Nested tags | **94.16** | 116.57 | — |
| Double braces | **52.31** | 72.89 | — |
| Identical delimiters | **59.65** | 66.22 | — |
| Unclosed outer pair | **76.36** | 96.13 | — |
| 1,000 levels | **253.71** | 23,753.58 | 1,625.00 |
| 10,000 levels | **2,348.94** | 232,662.75 | 15,356.53 |
| 10,000 levels with text | **8,650.84** | 236,009.09 | 68,161.46 |
| 64 KiB prefix | 2,369.81 | **1,546.74** | 46,523.77 |
| 64 KiB body | **2,921.18** | 2,993.35 | 44,352.86 |
| 64 KiB suffix | 1,456.70 | 1,554.45 | **1,439.83** |
| No opener | **875.12** | 1,535.17 | 2,020.10 |
| No closer | **1,431.70** | 1,530.57 | 43,782.55 |

### `balanced_view` · Borrowed slices

| Case | Blood | npm | Rust |
|---|---:|---:|---:|
| Simple pair | **10.68** | 58.45 | 16.63 |
| Two levels | **15.44** | 88.63 | 23.77 |
| Adjacent pairs | **8.52** | 56.74 | 14.54 |
| Chinese and emoji | **19.95** | 108.54 | 31.19 |
| Nested tags | **70.08** | 116.57 | — |
| Double braces | **26.22** | 72.89 | — |
| Identical delimiters | **34.15** | 66.22 | — |
| Unclosed outer pair | **52.83** | 96.13 | — |
| 1,000 levels | **199.56** | 23,753.58 | 1,529.29 |
| 10,000 levels | **1,778.28** | 232,662.75 | 14,755.53 |
| 10,000 levels with text | **6,848.90** | 236,009.09 | 66,221.03 |
| 64 KiB prefix | **927.88** | 1,546.74 | 44,905.61 |
| 64 KiB body | **1,463.97** | 2,993.35 | 42,806.31 |
| 64 KiB suffix | **9.50** | 1,554.45 | 12.16 |
| No opener | **884.03** | 1,535.17 | 2,047.64 |
| No closer | **1,435.26** | 1,530.57 | 44,367.19 |

[Report in Chinese](benchmarks/README.md) · [Run 1](benchmarks/optimized-1.json) · [Run 2](benchmarks/optimized-2.json)

## Local development

Place the library alongside an app. In their parent directory create `workspace.blood` with `Workspace { members: ["app", "balanced-match.blood"] }`. Add `Dep { name: "balanced_match" }` to the app’s `deps`.

Run the checks from the library root.

```sh
blood check
blood lint
blood test
blood test --release
```

### Reproduce the npm comparison and benchmarks

Tested with Blood 0.0.28. The Node.js comparison checks 30,724 literal cases, converting npm positions to UTF-8 byte offsets. This includes every string of length 0 through 11 over `a` and `b` with seven delimiter combinations.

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

For the optional regex tests, point the script at a local Blood regex package.

```sh
sh tools/engine.sh /path/to/blood/pkg/regex
```

## MIT

Based on [balanced-match](https://github.com/juliangruber/balanced-match). See the [upstream MIT notice](tools/LICENSE.balanced-match).
