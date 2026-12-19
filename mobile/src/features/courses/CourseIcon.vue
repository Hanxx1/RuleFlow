<script setup lang="ts">
const paths={
  code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  tree:'M9 2h6v6H9zM12 8v4M5 16v-4h14v4M2 16h6v6H2zm14 0h6v6h-6z',
  network:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 12a4 10 0 1 1-8 0 4 10 0 0 1 8 0M2 12h20',
  layers:'M12 2l10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  language:'M3 6h12M9 3v3m4 0Q12 14 3 18M6 9q2 5 6 7m0 5 5-12 5 12m-8-4h6',
  math:'M18 6V4H5l8 8-8 8h14v-3',
  book:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 6 0 0 1 16 0v2',
  pin:'M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  calendar:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h2m4 0h2m-8 3h2',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h5',
  edit:'M15 5l4 4M3 21l5-1L21 7a3 3 0 0 0-4-4L4 16Z',
  check:'M4 12l5 5L20 6',plus:'M12 4v16M4 12h16',right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',
};
defineProps<{name:keyof typeof paths}>();
</script>
<template>
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"><path :d="paths[name]"/></svg>
</template>
