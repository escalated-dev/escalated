<script setup>
import { ref, computed, inject } from 'vue';

const props = defineProps({
    /** The chosen files, listed here with v-model. Without it, listen to `files` and list them yourself. */
    modelValue: { type: Array, default: null },
});

const emit = defineEmits(['files', 'update:modelValue']);
const dark = inject(
    'esc-dark',
    computed(() => false),
);

const dragging = ref(false);
const fileInput = ref(null);

function add(files) {
    emit('files', files);
    if (props.modelValue) emit('update:modelValue', [...props.modelValue, ...files]);
}

function remove(index) {
    emit(
        'update:modelValue',
        props.modelValue.filter((_, i) => i !== index),
    );
}

function onDrop(e) {
    dragging.value = false;
    if (e.dataTransfer?.files?.length) {
        add(Array.from(e.dataTransfer.files));
    }
}

function onFileSelect(e) {
    if (e.target.files?.length) {
        add(Array.from(e.target.files));
        e.target.value = '';
    }
}

function browse() {
    fileInput.value?.click();
}
</script>

<template>
    <div>
        <div
            role="button"
            tabindex="0"
            aria-label="Drop files here or click to upload"
            :class="[
                'cursor-pointer rounded-lg border-2 border-dashed px-4 py-3 text-center text-xs transition-colors',
                dark
                    ? dragging
                        ? 'border-[var(--esc-panel-border-input)] bg-[var(--esc-panel-hover)]'
                        : 'border-[var(--esc-panel-border)] hover:border-[var(--esc-panel-border-input)]'
                    : dragging
                      ? 'border-blue-400 bg-blue-50'
                      : 'border-gray-300 hover:border-gray-400',
            ]"
            @dragover.prevent="dragging = true"
            @dragleave="dragging = false"
            @drop.prevent="onDrop"
            @click="browse"
            @keydown.enter.prevent="browse"
            @keydown.space.prevent="browse"
        >
            <p :class="dark ? 'text-[var(--esc-panel-text-muted)]' : 'text-gray-500'">
                Drop files here or
                <span :class="['font-medium', dark ? 'text-[var(--esc-panel-text)]' : 'text-blue-600']">browse</span>
            </p>
            <input
                ref="fileInput"
                type="file"
                multiple
                aria-label="Upload files"
                class="hidden"
                @change="onFileSelect"
            />
        </div>
        <ul v-if="modelValue?.length" class="mt-2 space-y-1">
            <li
                v-for="(file, i) in modelValue"
                :key="i"
                :class="[
                    'flex items-center gap-2 text-sm',
                    dark ? 'text-[var(--esc-panel-text-muted)]' : 'text-gray-600',
                ]"
            >
                <span class="min-w-0 truncate">{{ file.name }}</span>
                <button
                    type="button"
                    :aria-label="`Remove ${file.name}`"
                    :class="dark ? 'text-rose-400 hover:text-rose-300' : 'text-red-600 hover:text-red-700'"
                    @click="remove(i)"
                >
                    &times;
                </button>
            </li>
        </ul>
    </div>
</template>
