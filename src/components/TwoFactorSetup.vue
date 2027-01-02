<script setup>
import { computed, ref, watch } from 'vue';
import QrCode from './QrCode.vue';
import TotpInput from './TotpInput.vue';

const props = defineProps({
    qrUri: { type: String, default: '' },
    // Why the last code was refused.
    error: { type: String, default: '' },
    busy: { type: Boolean, default: false },
});

const emit = defineEmits(['confirm', 'cancel']);

const step = ref(1);
const code = ref('');
const incomplete = ref('');

// The key an authenticator app asks for when the code cannot be scanned.
const setupKey = computed(() => new window.URLSearchParams(props.qrUri.split('?')[1] ?? '').get('secret') ?? '');

watch(
    () => props.error,
    (error) => error && (code.value = ''),
);

function onCodeComplete(val) {
    code.value = val;
}

function confirmCode() {
    if (code.value.length !== 6) {
        incomplete.value = 'Please enter the full 6-digit code.';
        return;
    }
    incomplete.value = '';
    emit('confirm', code.value);
}
</script>

<template>
    <div class="space-y-6">
        <!-- Step 1: QR Code -->
        <div v-if="step === 1">
            <h3 class="mb-4 text-sm font-semibold text-white">Step 1: Scan QR Code</h3>
            <p class="mb-4 text-sm text-neutral-400">
                Scan the code below with your authenticator app (Google Authenticator, Authy, etc.), or manually enter
                the setup key.
            </p>
            <QrCode
                v-if="qrUri"
                :value="qrUri"
                label="QR code for your authenticator app"
                class="mb-4 h-48 w-48 rounded-lg"
            />
            <div class="rounded-lg border border-white/[0.06] bg-neutral-950 p-4">
                <template v-if="setupKey">
                    <p class="mb-2 text-xs font-medium text-neutral-500">Setup key (enter manually if needed):</p>
                    <code class="mb-4 block break-all text-xs text-cyan-400" data-testid="esc-setup-key">{{
                        setupKey
                    }}</code>
                </template>
                <p class="mb-2 text-xs font-medium text-neutral-500">Setup URI:</p>
                <code class="block break-all text-xs text-cyan-400">{{ qrUri }}</code>
            </div>
            <button
                type="button"
                class="mt-4 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-500 px-5 py-2 text-sm font-medium text-white shadow-lg shadow-black/20 transition-all hover:from-cyan-400 hover:to-violet-400"
                @click="step = 2"
            >
                Next: Verify Code
            </button>
        </div>

        <!-- Step 2: Verify TOTP -->
        <div v-if="step === 2">
            <h3 class="mb-4 text-sm font-semibold text-white">Step 2: Verify Code</h3>
            <p class="mb-4 text-sm text-neutral-400">
                Enter the 6-digit code from your authenticator app to confirm setup.
            </p>
            <fieldset :disabled="busy">
                <legend class="sr-only">Authentication code</legend>
                <TotpInput v-model="code" @complete="onCodeComplete" />
            </fieldset>
            <p v-if="incomplete || error" role="alert" class="mt-2 text-sm text-rose-400">
                {{ incomplete || error }}
            </p>
            <div class="mt-4 flex gap-3">
                <button
                    type="button"
                    :disabled="busy"
                    class="rounded-lg bg-gradient-to-r from-cyan-500 to-violet-500 px-5 py-2 text-sm font-medium text-white shadow-lg shadow-black/20 transition-all hover:from-cyan-400 hover:to-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
                    @click="confirmCode"
                >
                    Confirm & Enable 2FA
                </button>
                <button
                    type="button"
                    class="rounded-lg border border-white/10 px-4 py-2 text-sm text-neutral-400 hover:text-neutral-200"
                    @click="emit('cancel')"
                >
                    Cancel
                </button>
            </div>
        </div>
    </div>
</template>
