<script setup>
import ChatComposerBox, { chatKey } from './ChatComposerBox.vue';

/**
 * The live chat composer. Takes the props of ChatComposerBox and gives every
 * chat a box of its own, so nothing typed, attached or still being sent in one
 * chat can end up in another.
 */
const props = defineProps(ChatComposerBox.props);
const emit = defineEmits(['send', 'typing']);
</script>

<template>
    <ChatComposerBox
        :key="chatKey(props)"
        v-bind="props"
        @send="(...args) => emit('send', ...args)"
        @typing="emit('typing')"
    />
</template>
