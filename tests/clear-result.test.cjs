const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function setup() {
    const dialog = new EventTarget();
    const context = vm.createContext({ AbortController });
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/play/play-dialogs.js'),'utf8'),context);
    context.guardClearResultClick(dialog);
    const click = detail => {
        const event = new Event('click',{cancelable:true});
        event.detail = detail;
        return dialog.dispatchEvent(event);
    };
    return {dialog,click};
}

test('盤面で始まったタップのクリックをクリア画面に引き継がず、次のタップは通す', () => {
    const {dialog,click} = setup();
    assert.equal(click(1),false);
    dialog.dispatchEvent(new Event('pointerdown'));
    assert.equal(click(1),true);
});

test('キーボードや結果画面で始めた最初の操作は待たずに使える', () => {
    const {dialog,click} = setup();
    assert.equal(click(0),true);
    dialog.dispatchEvent(new Event('pointerdown'));
    assert.equal(click(1),true);
});

test('結果画面を閉じたら前回のクリック抑止を解除する', () => {
    const {dialog,click} = setup();
    dialog.dispatchEvent(new Event('close'));
    assert.equal(click(1),true);
});
