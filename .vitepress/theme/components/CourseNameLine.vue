<script setup lang="ts">
import { computed } from "vue";
import { shortCourseAttributeNames } from "../course-attributes";

// The slot is the original h1/h2/h4. Attributes are its siblings, not part of the name.
const props = defineProps<{ labels?: readonly string[]; hints?: Readonly<Record<string, string>> }>();
// A cached directory pack can outlive the client that produced its labels.
const names = computed(() => shortCourseAttributeNames(props.labels));
</script>

<template>
  <div v-if="names" class="course-name-line">
    <slot />
    <span v-for="name in names" :key="name" class="course-attribute" :title="hints?.[name]">{{ name }}</span>
  </div>
  <slot v-else />
</template>

<style scoped>
.course-name-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  min-width: 0;
}
.course-attribute {
  max-width: 100%;
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider));
  border-radius: 12px;
  background: color-mix(in srgb, var(--vp-c-brand-1) 12%, var(--vp-c-bg));
  color: color-mix(in srgb, var(--vp-c-text-1) 80%, var(--vp-c-brand-1));
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: normal;
  overflow-wrap: anywhere;
}
</style>
