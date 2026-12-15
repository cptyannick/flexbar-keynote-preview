<template>
  <v-container>
    <v-select v-model="modelValue.data.rotate" :items="['auto', 'on', 'off']" label="Rotate picture by 180°" />
    <v-switch v-model="modelValue.data.mirrorTouch" label="Mirror touch (if taps land on the opposite side)" />
  </v-container>
</template>

<script>
export default {
  props: { modelValue: { type: Object, required: true } },
  emits: ['update:modelValue'],
}
</script>
