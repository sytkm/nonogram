---
name: agent-text-audit
description: Audit agent instructions, rules and specifications in a repository; move verifiable requirements into existing checks and evaluate proposed text reductions. Use for an instruction audit, not routine feature work.
---

対象リポジトリの指示文を監査する。現在の変更、承認待ちPR、適用するAGENTS.mdとCIを確認し、既存の作業から分離する。利用者向け文書・意思決定の記録・未実装の仕様は、コードの説明と重なるだけでは削除しない。

`node <このskillのパス>/scripts/inventory.cjs <対象repo>` で文書・ルールのパス、バイト数、SHA-256を収集する。これは意味や読込実績の判定ではない。外部のglobal指示、設定、skillは対象repoと区別して記録し、認証情報や個人データをコピーしない。

各主張を「コードの再記述」「機械検証候補」「判断」に分類し、根拠のコード・テスト・未検証部分を記録する。混在する段落は主張ごとに分ける。既存テストで保証できる範囲を調べ、検証候補はプロジェクト標準のチェックに移す。正常例と、違反したときに失敗する例を試してから文章の整理を検討する。テストが仕様の目的や将来の要件まで置き換えるとはみなさない。

比較評価と削除判断には [評価手順](references/evaluation.md) を読む。実行しない比較を実測として報告せず、未読という理由だけで削除しない。独立した実行環境を用意できなければ、その理由、未実施の条件、残した文章を明示する。マージ・公開は利用者の依頼範囲に従う。

再利用する依頼文は [Codex用プロンプト](references/prompt.md) を使う。
