---
layout: page
sidebar: false
outline: false
pageClass: course-catalog-page
head:
  - - script
    - type: module
      src: /assets/course-explorer.js?v=19
---

<script setup lang="ts">
import CourseExplorer from "../.vitepress/theme/components/CourseExplorer.vue";
import { data as catalog } from "../.vitepress/theme/components/course-catalog.data.mjs";
</script>

<div id="course-explorer-root">
  <CourseExplorer :catalog="catalog" />
</div>
