<script setup>
import { computed } from 'vue';
import { encode } from 'uqr';

/** A QR code drawn in the page, so the value never leaves the browser. */
const props = defineProps({
    value: { type: String, required: true },
    label: { type: String, default: 'QR code' },
});

const code = computed(() => {
    try {
        return encode(props.value, { ecc: 'M', border: 4 });
    } catch {
        // Longer than a QR code can hold.
        return null;
    }
});
const path = computed(() =>
    (code.value?.data ?? []).flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join(''),
);
</script>

<template>
    <svg
        v-if="code"
        role="img"
        :aria-label="label"
        :viewBox="`0 0 ${code.size} ${code.size}`"
        shape-rendering="crispEdges"
        data-testid="esc-qr-code"
    >
        <rect width="100%" height="100%" fill="#ffffff" />
        <path :d="path" fill="#000000" />
    </svg>
</template>
