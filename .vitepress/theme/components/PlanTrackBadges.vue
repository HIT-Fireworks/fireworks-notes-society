<script setup lang="ts">
import type { CoursePlanTraits } from "../course-attributes";
import { hasPlanTrack, planTracks } from "../plan-trait-display";

defineProps<{ traits: CoursePlanTraits }>();
</script>

<template>
  <template v-for="track in planTracks" :key="track.value">
    <span v-if="hasPlanTrack(traits, track.value)" class="plan-track">{{ track.label }}</span>
  </template>
</template>

<style scoped>
.plan-track {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider));
  border-radius: 12px;
  background: color-mix(in srgb, var(--vp-c-brand-1) 12%, var(--vp-c-bg));
  color: color-mix(in srgb, var(--vp-c-text-1) 80%, var(--vp-c-brand-1));
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
}
</style>
