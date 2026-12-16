<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import IntlTelInput, { intlTelInput } from '@intl-tel-input/vue';
import { es } from 'intl-tel-input/locale';
import 'intl-tel-input/styles';
import type { Iso2 } from 'intl-tel-input';
import { normalizeInternationalPhone } from './phone-number.ts';

const props = withDefaults(defineProps<{
  id: string;
  name: string;
  modelValue: string;
  defaultCountryPhonePrefix: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}>(), { required: false, disabled: false, invalid: false });

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'validity-change': [valid: boolean];
}>();

const telephoneInput = ref<InstanceType<typeof IntlTelInput> | null>(null);
const countrySelectorInteracted = ref(false);
const value = computed({
  get: () => props.modelValue,
  set: (number: string) => emit('update:modelValue', normalizeInternationalPhone(number)),
});

function countryForPrefix(prefix: string): Iso2 {
  const dialCode = prefix.replace(/\D/g, '');
  const countries = intlTelInput.getAllCountries().filter(country => country.dialCode === dialCode);
  return countries.find(country => country.priority === 0)?.iso2 ?? countries[0]?.iso2 ?? 'es';
}

const initialCountry = computed(() => countryForPrefix(props.defaultCountryPhonePrefix));

function emitCurrentValidity(valid: boolean): void {
  emit('validity-change', valid);
}

watch(() => props.modelValue, () => {
  const instance = telephoneInput.value?.instance;
  if (!instance) return;
  emitCurrentValidity(instance.isValidNumberPrecise() === true);
});

watch(initialCountry, (country) => {
  const instance = telephoneInput.value?.instance;
  if (instance && !props.modelValue && !countrySelectorInteracted.value) instance.setSelectedCountry(country);
});

function markCountrySelectorInteracted(): void {
  countrySelectorInteracted.value = true;
}

onMounted(async () => {
  const instance = telephoneInput.value?.instance;
  if (!instance) return;
  try { await instance.promise; } catch { return; }
  emitCurrentValidity(instance.isValidNumberPrecise() === true);
});
</script>

<template>
  <div class="phone-input">
    <IntlTelInput
      ref="telephoneInput"
      v-model="value"
      :initial-country="initialCountry"
      :disabled="disabled"
      :separate-dial-code="true"
      :show-flags="true"
      :country-search="true"
      :country-name-locale="'es'"
      :ui-translations="es"
      :allowed-number-types="null"
      :use-precise-validation="true"
      :strict-mode="true"
      :load-utils="() => import('intl-tel-input/utils')"
      :input-props="{
        id,
        name,
        required,
        autocomplete: 'tel',
        class: ['form-control', { 'is-invalid': invalid }],
        'aria-invalid': invalid ? 'true' : undefined,
        'aria-describedby': describedBy,
      }"
      @change-validity="emitCurrentValidity"
      @open-country-selector="markCountrySelectorInteracted"
    />
  </div>
</template>

