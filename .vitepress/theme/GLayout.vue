<script setup lang="ts">
import DefaultTheme from "vitepress/theme";
import SiteHeader from "./components/SiteHeader.vue";
import SiteFooter from "./components/SiteFooter.vue";
import NotFound from "./components/NotFound.vue";

const { Layout } = DefaultTheme;
</script>

<template>
  <Layout>
    <template #layout-top>
      <div id="site-navigation"><SiteHeader /></div>
    </template>
    <template #layout-bottom>
      <SiteFooter />
    </template>
    <template #not-found><NotFound /></template>
  </Layout>
</template>

<style>
/* MPA pages hydrate the shared header, not VitePress's SPA controls. */
.VPNav, .VPLocalNav, .VPFooter { display: none !important; }
.VPContent { padding-top: var(--vp-nav-height) !important; }
.VPContent.is-home { padding-top: var(--vp-nav-height) !important; }
</style>
