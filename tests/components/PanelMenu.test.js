import { afterEach, describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import PanelMenu from '../../src/components/PanelMenu.vue';

let wrapper;
function open(props = {}) {
    wrapper = mount(PanelMenu, {
        props: {
            open: true,
            items: [
                { key: 'a', label: 'First' },
                { key: 'b', label: 'Second', checked: true },
                { key: 'c', label: 'Third' },
                { key: 'd', label: 'Disabled', disabled: true },
            ],
            ...props,
        },
        attachTo: document.body,
    });
    return wrapper;
}
afterEach(() => wrapper?.unmount());

describe('PanelMenu', () => {
    it('focuses the selected option and listens for outside clicks when mounted open', async () => {
        open();
        await nextTick();
        expect(document.activeElement.textContent).toContain('Second');
        document.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
        expect(wrapper.emitted('update:open')).toEqual([[false]]);
    });
});
