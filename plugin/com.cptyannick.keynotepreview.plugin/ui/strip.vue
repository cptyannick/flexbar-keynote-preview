<template>
  <v-container>
    <v-select v-model="modelValue.data.rotate" :items="['auto', 'on', 'off']" label="Rotate picture by 180°" />
    <v-select v-model="modelValue.data.skipped" :items="[{ title: 'Hide skipped slides', value: 'hide' }, { title: 'Show, marked with a checkerboard', value: 'mark' }, { title: 'Show like any other slide', value: 'show' }]" label="Skipped slides" />
    <v-select v-model="modelValue.data.numbering" :items="[{ title: '1, 2, 3, 4 … (Keynote numbers)', value: 'all' }, { title: '1, 2, H1, H2, 3 … (skipped counted apart)', value: 'visible' }]" label="Slide numbers" />
    <v-switch v-model="modelValue.data.mirrorTouch" label="Mirror touch (if taps land on the opposite side)" />
  </v-container>
</template>

<script>
export default {
  props: { modelValue: { type: Object, required: true } },
  emits: ['update:modelValue'],
}
</script>
