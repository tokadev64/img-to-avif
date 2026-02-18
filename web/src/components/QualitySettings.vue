<script setup lang="ts">
const quality = defineModel<number>({ required: true })
</script>

<template>
  <div class="quality-settings">
    <label class="quality-label">
      品質: {{ Math.round(quality * 100) }}%
    </label>
    <input
      type="range"
      min="0"
      max="1"
      step="0.01"
      :value="quality"
      class="quality-slider"
      @input="quality = Number(($event.target as HTMLInputElement).value)"
    />
    <div class="quality-hints">
      <span>低画質・小サイズ</span>
      <span>高画質・大サイズ</span>
    </div>
  </div>
</template>

<style scoped>
.quality-settings {
  padding: 1rem 0;
}

.quality-label {
  display: block;
  font-weight: bold;
  margin-bottom: 0.5rem;
}

.quality-slider {
  width: 100%;
  accent-color: var(--color-accent);
}

.quality-hints {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  color: var(--color-text-muted);
  margin-top: 0.25rem;
}
</style>
