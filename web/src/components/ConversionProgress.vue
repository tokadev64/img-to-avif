<script setup lang="ts">
import { computed } from "vue"

const props = defineProps<{
	fileName: string
	completed: number
	total: number
}>()

const percentage = computed(() => {
	if (props.total === 0) return 0
	return Math.round((props.completed / props.total) * 100)
})
</script>

<template>
  <div class="progress-container">
    <div class="progress-info">
      <div class="progress-spinner" />
      <span class="progress-text">変換中: {{ fileName }} ({{ completed }}/{{ total }})</span>
    </div>
    <div class="progress-bar-track">
      <div class="progress-bar-fill" :style="{ width: `${percentage}%` }" />
    </div>
  </div>
</template>

<style scoped>
.progress-container {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem;
  background-color: var(--color-surface);
  border-radius: 8px;
}

.progress-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.progress-spinner {
  width: 20px;
  height: 20px;
  border: 2px solid var(--color-text-muted);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  flex-shrink: 0;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.progress-text {
  color: var(--color-text-muted);
}

.progress-bar-track {
  height: 4px;
  background-color: var(--color-primary);
  border-radius: 2px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  background-color: var(--color-accent);
  border-radius: 2px;
  transition: width 0.2s;
}
</style>
