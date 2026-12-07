# nonogramのagent向け文章監査（2026-12-07）

対象はmasterの `b2c2790`（PR #285取り込み後）。元の作業場所は `codex/faster-picture-pieces` で変更なし。GitHubのopen PR検索は0件。初回の監査は `codex/agent-text-audit` で行い、再利用用の変更を `codex/agent-text-audit-review` に分けた。

## 棚卸しと分類

baseの全16 Markdownファイルを [一覧](baseline-inventory.json) にパス・UTF-8バイト数・SHA-256付きで記録した。repo内のskill・Cursor規則はなかった。AGENTS.mdは4,505バイトで、[17項目の分類と根拠](root-claims.json) を記録した。利用者の共通指示や、このCodex環境にある外部skillはrepoの削除対象に含めていない。

仕様書はコードの写しだけではなく、承認された要件や判断の根拠でもある。下表は文書ごとの用途と、実装・確認に移せる主張の分類。混在する文書を丸ごと「不要」とは判定しない。root以外の全文章について一文ずつの網羅的な意味分類・テスト証明を完了した、とは扱わない。

| 文書 | 分類・根拠 | 今回の扱い |
| --- | --- | --- |
| AGENTS.md | 概要は再記述、テスト実行は機械検証、レビュー・権利・公開・画面の適用範囲は判断 | rootの17項目を記録。文言は保持 |
| DESIGN.md | 色の値はCSSの再記述。視覚的優先度・盤面色の意味は判断 | 利用者向けの意図を保持。CSS文字列の一致テストは追加しない |
| PRODUCT.md | 技術構成は再記述。対象者と最初の操作は判断 | 保持 |
| README.md | 機能の説明は再記述。起動方法と利用者向け案内 | 自動検証の説明だけ更新 |
| todo.md | 古い構想・PNG仕様メモ。復号の挙動はpng-matrix.test.cjs等で機械検証 | 歴史資料。参照実績が不明なので削除しない |
| docs/code-organization.md | ファイルの場所・責務は再記述。分割の境界は判断 | HTMLのJS・CSS参照とJS構文を新チェックへ。説明は入口として保持 |
| docs/before-ai-and-refactoring.md | 過去のコードの再記述と比較理由 | 歴史資料として保持 |
| docs/hint-time-penalties.md | 加算・表示は機械検証（play-clock、line-hint）。加算を選んだ理由は判断 | 既存テストを確認。根拠と旧挙動の記録を保持 |
| docs/mosaic-size-comparison.md | 既定10×10と互換条件は機械検証（mosaic、mosaic-share）。実測と選定理由は判断 | 比較記録を保持 |
| docs/puzzle-page-standards.md | 保存・共有・時計・入力の要件は機械検証候補。見やすさ・満足度・受け入れ判断は判断 | progress-store、mosaic-share、play-clock、touch-pan等の既存検証を活用。全要件を自動化済みとは扱わない |
| docs/puzzle-quality-review.md | 過去の検証記録と判断 | 現在の動作保証や独立比較の成績には使わない |
| docs/puzzles/paint-by-number.md | 正誤・背景・完了・色変更・復元は機械検証（paint-by-number）。気軽さ・タップ補助の感触は判断 | 要件の出典として保持 |
| docs/puzzles/picture-pieces.md | 分割の全画素被覆・固定・共有・旧保存は機械検証（picture-pieces）。見た目・指の位置は判断 | 既存テストを確認。描画や操作感まで保証しない |
| docs/puzzles/pixel-jewel.md | つながり・枠数・直接移動・共有は機械検証（pixel-jewel）。光沢・浮き・操作性は判断 | 保持 |
| docs/puzzles/color-stream.md | 射線・残弾・待機・出題は機械検証（color-stream）。同時発射等の将来案は判断 | 仮案と実装を同一視せず保持 |
| docs/puzzles/picture-memory.md | 差分数・時間の選択肢・不正保存は機械検証（picture-memory）。見本の見やすさは判断 | 保持 |

## 自動検査は別PRでレビュー

`scripts/check-static.cjs` は全first-party JS（HTMLから直接参照しないWorkerも含む）、HTML内のclassic script、HTMLが参照するローカルJS・CSSを検査する。同一ページのscriptをまとめてコンパイルし、別ファイルのトップレベルconst/letの重複も検出する。標準のNodeテストから実行し、手動では `node scripts/check-static.cjs` で使える。

これは現在のclassic-script形式を対象にした構文・ファイル存在の検査。HTML/CSSの完全な構文検証、実行順の参照エラー、DOMやブラウザAPIの動作、ネットワーク、画面や操作感は検証しない。

CIにはPRのbaseからHEADまでの `git diff --check` を追加。既存のNodeテスト実行は継続し、追加の本番依存やビルド工程はない。自動検査の変更は [PR #286](https://github.com/sytkm/nonogram/pull/286) にまとめ、同PRのGitHub Actionsで成功を確認した。

## 再利用

repo内 `.agents/skills/agent-text-audit/` に、短い入口、棚卸しツール、Codex向けプロンプト、必要時に読む独立評価手順を置いた。通常の機能実装には適用しない。

棚卸しは `node .agents/skills/agent-text-audit/scripts/inventory.cjs .`。Git追跡・未追跡のMarkdown、エディター規則、skillのYAMLメタデータを収集する。ignore対象やsymlinkは読まない。意味分類・実際の読込実績を推測するツールではない。任意名の設定ファイルや外部global規則は、設定に従って別途調査する。

## 独立評価

[事前計画](evaluation-plan.json) にPNG行幅と新旧共有リンクの2課題、各10点、A/B/C×3反復、削除条件、漏洩と再試行の扱いを固定した。合計18実装試行が必要になる。これは性能評価用の課題であり、現行masterで再発している不具合ではない。

現会話はすでに全文を参照しているためA/B/C試行として使えない。通常CLIのログインは確認できたが、分離したCODEX_HOMEの `codex login status` は未ログインだった。認証情報のコピーや普段の設定の変更はしていない。設定を分けた環境での認証と、外部skill・親指示・メモリー・ツールの露出を確認してから評価を開始する。独立実装と別評価モデルの盲検採点は今回未実施で、得点欄は空。文章削減や利用量の改善は証明していない。

baseのdocを調査時に開いたことと、独立試行で開かれたことは別。未読文書一覧、追加文章による得失、条件別の中央値は測定していない。未読を根拠にした削除は0件。

## 公式仕様の確認

- [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md): globalとrootから作業ディレクトリまでの指示を合成する。override・fallback・上限の影響がある。
- [Skills](https://learn.chatgpt.com/docs/build-skills): repoの `.agents/skills` を探索し、名前・説明と必要時の本文を区別する。
- CLI `0.174.0-alpha.17` の `exec --help` で `--ignore-user-config` と `--ephemeral` を確認。ただし、それだけで外部skillやglobal指示が全て無効になるとは断定しない。

## 検証結果

この監査用skillの変更では標準テストが226件成功（既存225件＋棚卸しの追加1件）。PR #286では、自動検査を含む標準テストが229件成功した。skillのfrontmatterとUI設定はRubyのYAMLパーサーで確認し、参照先と棚卸しスクリプトも検証した。付属のPython quick_validateはPyYAML不足で起動できなかったため、実行成功とは記録しない。画面やゲームの処理は変更していないため、今回のブラウザ操作確認は行っていない。
