<template>
  <div class="month-skeleton" aria-busy="true" aria-label="Đang tải">
    <div class="card summary">
      <span class="skel skel--label" />
      <span class="skel skel--big" />
      <span class="skel skel--bar" />
      <div class="summary__cols">
        <span class="skel skel--stat" />
        <span class="skel skel--stat" />
      </div>
    </div>
    <ul class="card rows">
      <li v-for="n in 6" :key="n" class="tx-row tx-row--skel">
        <span class="skel skel--chip" />
        <span class="tx-row__main">
          <span class="skel skel--line" />
          <span class="skel skel--line skel--short" />
        </span>
        <span class="skel skel--amt" />
      </li>
    </ul>
  </div>
</template>
