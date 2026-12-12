const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/play/play-clock.js'), 'utf8'), context);

test('開始された時点で計測し、一時停止と再開を繰り返しても停止時間を数えない', () => {
    let now = 0;
    const clock = context.createPlayClock(() => now);
    clock.suspend();
    now = 5000;
    assert.equal(clock.elapsed(), 0);
    clock.start();
    now = 7250;
    clock.start();
    clock.suspend();
    now = 20_000;
    assert.equal(clock.elapsed(), 2250);
    clock.start();
    now = 21_000;
    clock.suspend();
    assert.equal(clock.elapsed(), 3250);
});

test('秒単位で加算し、クリア後の時刻は変わらない', () => {
    let now = 0;
    const clock = context.createPlayClock(() => now);
    clock.addPenalty(10 * 60);
    now = 2000;
    clock.addPenalty(10 * 60);
    clock.finish();
    now = 80_000;
    clock.start();
    clock.addPenalty(10 * 60);
    assert.equal(clock.elapsed(), 1_202_000);
});

test('行または列のヒントと答え表示の加算を合計する', () => {
    const clock = context.createPlayClock(() => 1000);
    clock.addPenalty(60);
    clock.addPenalty(60);
    clock.addPenalty(300);
    assert.equal(context.formatPlayTime(clock.elapsed()), '07:00');
});

test('別の区画を遊んでいる時間は元の区画の時計に加算しない', () => {
    let now = 0;
    const first = context.createPlayClock(() => now);
    const second = context.createPlayClock(() => now);
    first.start();
    now = 3000;
    first.suspend();
    second.start();
    now = 11_000;
    second.finish();
    first.start();
    now = 13_000;
    first.finish();
    assert.equal(first.elapsed(), 5000);
    assert.equal(second.elapsed(), 8000);
    assert.equal(context.formatPlayTime(first.elapsed() + second.elapsed()), '00:13');
});

test('秒未満を切り捨て、1時間以上の時間も表示する', () => {
    assert.equal(context.formatPlayTime(999), '00:00');
    assert.equal(context.formatPlayTime(60_999), '01:00');
    assert.equal(context.formatPlayTime(3_661_000), '1:01:01');
});

test('プレイ時間の保存から復元し、ページを閉じていた時間は加算しない', () => {
    let now = 100;
    const clock = context.createPlayClock(() => now);
    clock.start();
    now += 2000;
    clock.addPenalty(60);
    const saved = clock.snapshot();
    now += 10_000;
    const restored = context.createPlayClock(() => now, saved);
    assert.equal(restored.elapsed(), 62_000);
    restored.start();
    now += 2000;
    restored.finish();
    const finished = context.createPlayClock(() => now, restored.snapshot());
    finished.start();
    now += 4000;
    assert.equal(finished.elapsed(), 64_000);
});

test('クリア後に再スタートすると経過時間と加算を消し、次の開始指示から計測できる', () => {
    let now = 1000;
    const clock = context.createPlayClock(() => now);
    clock.addPenalty(300);
    now += 2000;
    clock.finish();
    assert.equal(clock.elapsed(), 302_000);

    clock.reset();
    now += 3000;
    assert.deepEqual({ ...clock.snapshot() }, { elapsed: 0, started: false, finished: false });
    clock.start();
    now += 1100;
    assert.equal(clock.elapsed(), 1100);
});

test('80秒の行ヒントと30秒の考え方ヒントを足して保存・復元できる', () => {
    const clock = context.createPlayClock(() => 0);
    clock.addPenalty(80);
    clock.addPenalty(30);
    const restored = context.createPlayClock(() => 0, clock.snapshot());
    assert.equal(restored.elapsed(), 110_000);
    assert.equal(context.formatPenaltyTime(80), '1分20秒');
    assert.equal(context.formatPenaltyTime(120), '2分');
    assert.equal(context.formatPenaltyTime(80 * 60), '1時間20分');
});

test('加算の表示は分・時間の境目と秒の端数を保持する', () => {
    const cases = [
        [0, '0秒'],
        [59, '59秒'],
        [60, '1分'],
        [61, '1分1秒'],
        [59 * 60, '59分'],
        [60 * 60, '1時間'],
        [60 * 60 + 10, '1時間10秒'],
        [61 * 60 + 10, '1時間1分10秒'],
        [72 * 60, '1時間12分'],
        [102 * 60, '1時間42分'],
        [120 * 60, '2時間'],
        [199 * 197 * 10, '108時間53分50秒'],
    ];

    for (const [seconds, expected] of cases) {
        assert.equal(context.formatPenaltyTime(seconds), expected, String(seconds));
    }
});

test('未開始の時計はresumeで開始せず、再開済みと完成済みの時計は開始状態を保つ', () => {
    let now = 0;
    const clock = context.createPlayClock(() => now);
    clock.resume();
    now = 1000;
    assert.equal(clock.elapsed(), 0);
    assert.equal(clock.snapshot().started, false);
    clock.start();
    now = 2000;
    clock.suspend();
    const restored = context.createPlayClock(() => now, clock.snapshot());
    now = 10_000;
    restored.resume();
    now = 11_000;
    assert.equal(restored.elapsed(), 2000);
    restored.finish();
    restored.resume();
    now = 20_000;
    assert.equal(restored.elapsed(), 2000);
});

test('クリアを取り消すと終了画面で過ごした時間を除いて再計測できる', () => {
    let now = 0;
    const clock = context.createPlayClock(() => now);
    clock.undoFinish(true);
    assert.equal(clock.snapshot().started,false);
    clock.start();
    now = 1200;
    clock.finish();
    now = 5200;
    clock.undoFinish(true);
    now = 6000;
    assert.equal(clock.elapsed(),2000);
    clock.finish();
    const saved = context.createPlayClock(() => now,clock.snapshot());
    saved.undoFinish(false);
    now = 7000;
    assert.equal(saved.elapsed(),2000);
    saved.resume();
    now = 7400;
    assert.equal(saved.elapsed(),2400);
});
