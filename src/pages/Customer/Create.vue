<script setup>
import EscalatedLayout from '../../components/EscalatedLayout.vue';
import FileDropzone from '../../components/FileDropzone.vue';
import TicketTypeSelector from '../../components/TicketTypeSelector.vue';
import PluginSlot from '../../components/PluginSlot.vue';
import { useForm } from '@inertiajs/vue3';
import { computed, watch } from 'vue';
import { usePluginExtensions } from '../../composables/usePluginExtensions';

const props = defineProps({
    departments: Array,
    priorities: Array,
    attachmentsEnabled: { type: Boolean, default: true },
});

const form = useForm({
    subject: '',
    description: '',
    priority: 'medium',
    department_id: '',
    ticket_type: 'question',
    ...(props.attachmentsEnabled && { attachments: [] }),
});

// Refusals come for the list (`attachments`) or for one file (`attachments.0`).
const attachmentErrors = computed(() =>
    Object.keys(form.errors).filter((name) => name === 'attachments' || name.startsWith('attachments.')),
);
const attachmentError = computed(() => form.errors[attachmentErrors.value[0]] ?? '');
watch(
    () => form.attachments,
    () => attachmentErrors.value.length && form.clearErrors(...attachmentErrors.value),
);

const { getPageComponents } = usePluginExtensions();

function submit() {
    form.post(route('escalated.customer.tickets.store'));
}
</script>

<template>
    <EscalatedLayout title="Create Ticket">
        <form
            class="mx-auto max-w-2xl space-y-6 rounded-lg border border-gray-200 bg-white p-6"
            @submit.prevent="submit"
        >
            <div>
                <label for="ticket-subject" class="block text-sm font-medium text-gray-700">Subject</label>
                <input
                    id="ticket-subject"
                    v-model="form.subject"
                    type="text"
                    required
                    class="mt-1 w-full rounded-lg border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                />
                <div v-if="form.errors.subject" role="alert" class="mt-1 text-sm text-red-600">
                    {{ form.errors.subject }}
                </div>
            </div>
            <div>
                <label for="ticket-description" class="block text-sm font-medium text-gray-700">Description</label>
                <textarea
                    id="ticket-description"
                    v-model="form.description"
                    rows="6"
                    required
                    class="mt-1 w-full rounded-lg border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                ></textarea>
                <div v-if="form.errors.description" role="alert" class="mt-1 text-sm text-red-600">
                    {{ form.errors.description }}
                </div>
            </div>
            <div class="grid grid-cols-3 gap-4">
                <div>
                    <label for="ticket-priority" class="block text-sm font-medium text-gray-700">Priority</label>
                    <select
                        id="ticket-priority"
                        v-model="form.priority"
                        class="mt-1 w-full rounded-lg border-gray-300 shadow-sm"
                    >
                        <option v-for="p in priorities" :key="p" :value="p" class="capitalize">{{ p }}</option>
                    </select>
                </div>
                <div>
                    <label for="ticket-department" class="block text-sm font-medium text-gray-700">Department</label>
                    <select
                        id="ticket-department"
                        v-model="form.department_id"
                        class="mt-1 w-full rounded-lg border-gray-300 shadow-sm"
                    >
                        <option value="">None</option>
                        <option v-for="d in departments" :key="d.id" :value="d.id">{{ d.name }}</option>
                    </select>
                </div>
                <div>
                    <label for="ticket-type" class="block text-sm font-medium text-gray-700">Type</label>
                    <TicketTypeSelector id="ticket-type" v-model="form.ticket_type" class="mt-1 w-full" />
                </div>
            </div>
            <div v-if="attachmentsEnabled">
                <span class="block text-sm font-medium text-gray-700 mb-1">Attachments</span>
                <FileDropzone v-model="form.attachments" />
                <div v-if="attachmentError" role="alert" class="mt-1 text-sm text-red-600">{{ attachmentError }}</div>
            </div>
            <div class="flex justify-end">
                <button
                    type="submit"
                    :disabled="form.processing"
                    class="px-6 py-2 text-sm font-medium bg-[var(--esc-primary,#4f46e5)] text-white hover:bg-[var(--esc-primary-hover,#4338ca)] rounded-[var(--esc-radius,0.5rem)] disabled:opacity-50"
                >
                    {{ form.processing ? 'Creating...' : 'Create Ticket' }}
                </button>
            </div>
        </form>
        <PluginSlot slot="customer.create.footer" :components="getPageComponents('customer.create', 'footer')" />
    </EscalatedLayout>
</template>
