<script setup>
import { ref } from 'vue';
import ComposerBox, { ticketKey } from './ComposerBox.vue';

/**
 * The agent composer. Takes the props of ComposerBox and gives every ticket a
 * box of its own, so nothing typed, attached or still being sent on one ticket
 * can end up on another.
 */
const props = defineProps(ComposerBox.props);
const emit = defineEmits(['update:mode', 'sent']);

const box = ref(null);

defineExpose({
    focus: (mode) => box.value?.focus(mode),
    setMode: (mode) => box.value?.setMode(mode),
    insertArticle: (article) => box.value?.insertArticle(article),
});
</script>

<template>
    <ComposerBox
        ref="box"
        :key="ticketKey(props)"
        v-bind="props"
        @update:mode="emit('update:mode', $event)"
        @sent="emit('sent', $event)"
    />
</template>
