<!--
From Uiverse.io by Nawsome - https://uiverse.io/Nawsome/young-goat-78
MIT License, Copyright (c) Nawsome

From Uiverse.io by Nawsome - https://uiverse.io/Nawsome/ugly-skunk-66
MIT License, Copyright (c) Nawsome

From Uiverse.io by esraaabdel-kareem - https://uiverse.io/esraaabdel-kareem/bad-dragonfly-54
MIT License, Copyright (c) esraaabdel-kareem (Esraaelsayed)

From Uiverse.io by mobinkakei - https://uiverse.io/mobinkakei/grumpy-turtle-41
MIT License, Copyright (c) mobinkakei (Mobeen)
-->
<script setup>
const props = defineProps({
  label: { type: String, default: 'Caricamento…' },
  compact: { type: Boolean, default: false },
  hideLabel: { type: Boolean, default: false },
  block: { type: Boolean, default: false },
  variant: {
    type: String,
    default: '',
    validator: value => !value || ['rings', 'devices', 'coffee', 'balls'].includes(value),
  },
})

const variants = ['rings', 'devices', 'coffee', 'balls']
const variant = props.variant || variants[Math.floor(Math.random() * variants.length)]
</script>

<template>
  <div class="studio-loader" :class="{ compact, block }" role="status" aria-live="polite" aria-busy="true">
    <span class="studio-loader-content">
      <span class="studio-loader-graphic" aria-hidden="true">
        <span class="studio-loader-stage">
          <svg v-if="variant === 'rings'" class="rings" width="240" height="240" viewBox="0 0 240 240">
            <circle class="ring ring-a" cx="120" cy="120" r="105" fill="none" stroke="#000" stroke-width="20" stroke-dasharray="0 660" stroke-dashoffset="-330" stroke-linecap="round" />
            <circle class="ring ring-b" cx="120" cy="120" r="35" fill="none" stroke="#000" stroke-width="20" stroke-dasharray="0 220" stroke-dashoffset="-110" stroke-linecap="round" />
            <circle class="ring ring-c" cx="85" cy="120" r="70" fill="none" stroke="#000" stroke-width="20" stroke-dasharray="0 440" stroke-linecap="round" />
            <circle class="ring ring-d" cx="155" cy="120" r="70" fill="none" stroke="#000" stroke-width="20" stroke-dasharray="0 440" stroke-linecap="round" />
          </svg>
          <span v-else-if="variant === 'devices'" class="devices">
            <span class="device" /><span class="device" /><span class="device" />
          </span>
          <span v-else-if="variant === 'coffee'" class="coffee">
            <span class="cup">
              <span class="cup-handle" />
              <span class="smoke one" /><span class="smoke two" /><span class="smoke three" />
            </span>
            <span class="coffee-dots">..........................</span>
          </span>
          <span v-else class="balls">
            <span class="ball" /><span class="ball" /><span class="ball" />
            <span class="ball-shadow" /><span class="ball-shadow" /><span class="ball-shadow" />
          </span>
        </span>
      </span>
      <span class="studio-loader-label" :class="{ 'visually-hidden': hideLabel }">{{ label }}</span>
    </span>
  </div>
</template>

<style scoped>
/* Stretch into minimum-height parents without changing layouts that still contain other content. */
:global(:where(:has(> .studio-loader:only-child))) {
  display: grid;
}

.studio-loader {
  display: flex;
  flex: 1 1 auto;
  align-self: stretch;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: var(--loader-min-height, 12rem);
  padding: 1rem;
  color: var(--studio-muted);
  font-size: 0.9rem;
  text-align: center;
}

.studio-loader.block {
  min-height: var(--loader-min-height, 16rem);
  font-size: 0.95rem;
}

.studio-loader.compact {
  min-height: var(--loader-min-height, 8rem);
  padding: 0.5rem;
  font-size: 0.875rem;
}

.studio-loader-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  max-width: 100%;
}

.studio-loader-graphic {
  position: relative;
  display: block;
  width: 200px;
  max-width: 100%;
  height: 160px;
}

.studio-loader-stage {
  position: absolute;
  top: 50%;
  left: 50%;
  display: grid;
  place-items: center;
  width: 200px;
  height: 160px;
  transform: translate(-50%, -50%);
  isolation: isolate;
}

.compact .studio-loader-graphic {
  width: 110px;
  height: 88px;
}

.compact .studio-loader-stage {
  transform: translate(-50%, -50%) scale(0.55);
}

.studio-loader-label {
  font-variant-numeric: tabular-nums;
}

.rings {
  width: 6rem;
  height: 6rem;
}

.ring {
  animation: ring-a 2s linear infinite;
}

.ring-a {
  stroke: #f42f25;
}
.ring-b {
  animation-name: ring-b;
  stroke: #f49725;
}
.ring-c {
  animation-name: ring-c;
  stroke: #255ff4;
}
.ring-d {
  animation-name: ring-d;
  stroke: #f42582;
}

@keyframes ring-a {
  0%,
  4% {
    stroke-dasharray: 0 660;
    stroke-width: 20;
    stroke-dashoffset: -330;
  }
  12% {
    stroke-dasharray: 60 600;
    stroke-width: 30;
    stroke-dashoffset: -335;
  }
  32% {
    stroke-dasharray: 60 600;
    stroke-width: 30;
    stroke-dashoffset: -595;
  }
  40%,
  54% {
    stroke-dasharray: 0 660;
    stroke-width: 20;
    stroke-dashoffset: -660;
  }
  62% {
    stroke-dasharray: 60 600;
    stroke-width: 30;
    stroke-dashoffset: -665;
  }
  82% {
    stroke-dasharray: 60 600;
    stroke-width: 30;
    stroke-dashoffset: -925;
  }
  90%,
  100% {
    stroke-dasharray: 0 660;
    stroke-width: 20;
    stroke-dashoffset: -990;
  }
}

@keyframes ring-b {
  0%,
  12% {
    stroke-dasharray: 0 220;
    stroke-width: 20;
    stroke-dashoffset: -110;
  }
  20% {
    stroke-dasharray: 20 200;
    stroke-width: 30;
    stroke-dashoffset: -115;
  }
  40% {
    stroke-dasharray: 20 200;
    stroke-width: 30;
    stroke-dashoffset: -195;
  }
  48%,
  62% {
    stroke-dasharray: 0 220;
    stroke-width: 20;
    stroke-dashoffset: -220;
  }
  70% {
    stroke-dasharray: 20 200;
    stroke-width: 30;
    stroke-dashoffset: -225;
  }
  90% {
    stroke-dasharray: 20 200;
    stroke-width: 30;
    stroke-dashoffset: -305;
  }
  98%,
  100% {
    stroke-dasharray: 0 220;
    stroke-width: 20;
    stroke-dashoffset: -330;
  }
}

@keyframes ring-c {
  0% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: 0;
  }
  8% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -5;
  }
  28% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -175;
  }
  36%,
  58% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: -220;
  }
  66% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -225;
  }
  86% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -395;
  }
  94%,
  100% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: -440;
  }
}

@keyframes ring-d {
  0%,
  8% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: 0;
  }
  16% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -5;
  }
  36% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -175;
  }
  44%,
  50% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: -220;
  }
  58% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -225;
  }
  78% {
    stroke-dasharray: 40 400;
    stroke-width: 30;
    stroke-dashoffset: -395;
  }
  86%,
  100% {
    stroke-dasharray: 0 440;
    stroke-width: 20;
    stroke-dashoffset: -440;
  }
}

.devices {
  position: relative;
  width: 160px;
  height: 140px;
  isolation: isolate;
}

.device {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 10;
  width: 160px;
  height: 100px;
  margin-left: -80px;
  margin-top: -50px;
  border-radius: 5px;
  background: #1e3f57;
  animation: device-outer 3s cubic-bezier(0.55, 0.3, 0.24, 0.99) infinite;
}

.device:nth-child(2) {
  z-index: 11;
  width: 150px;
  height: 90px;
  margin-top: -45px;
  margin-left: -75px;
  border-radius: 3px;
  background: #3c517d;
  animation-name: device-inner;
}

.device:nth-child(3) {
  z-index: 12;
  width: 40px;
  height: 20px;
  margin-top: 50px;
  margin-left: -20px;
  border-radius: 0 0 5px 5px;
  background: #6bb2cd;
  animation-name: device-base;
}

@keyframes device-outer {
  3%,
  97% {
    width: 160px;
    height: 100px;
    margin-top: -50px;
    margin-left: -80px;
  }
  30%,
  36% {
    width: 80px;
    height: 120px;
    margin-top: -60px;
    margin-left: -40px;
  }
  63%,
  69% {
    width: 40px;
    height: 80px;
    margin-top: -40px;
    margin-left: -20px;
  }
}

@keyframes device-inner {
  3%,
  97% {
    height: 90px;
    width: 150px;
    margin-left: -75px;
    margin-top: -45px;
  }
  30%,
  36% {
    width: 70px;
    height: 96px;
    margin-left: -35px;
    margin-top: -48px;
  }
  63%,
  69% {
    width: 32px;
    height: 60px;
    margin-left: -16px;
    margin-top: -30px;
  }
}

@keyframes device-base {
  3%,
  97% {
    height: 20px;
    width: 40px;
    margin-left: -20px;
    margin-top: 50px;
  }
  30%,
  36% {
    width: 8px;
    height: 8px;
    margin-left: -5px;
    margin-top: 49px;
    border-radius: 8px;
  }
  63%,
  69% {
    width: 16px;
    height: 4px;
    margin-left: -8px;
    margin-top: -37px;
    border-radius: 10px;
  }
}

.coffee {
  width: 100px;
  height: 80px;
  position: relative;
  display: flex;
  align-items: center;
  isolation: isolate;
}

.coffee *,
.coffee *::before,
.coffee *::after {
  box-sizing: content-box;
}

.cup {
  position: absolute;
  width: 25px;
  height: 18px;
  background-color: #fff;
  border: 1px solid #2e2e2e;
  z-index: 1;
  border-radius: 2px 2px 10px 10px;
  animation: coffee-expansion 6s infinite ease-in-out;
  transform-origin: center;
}

.cup::after {
  content: '';
  position: absolute;
  left: 0;
  top: -2px;
  width: calc(100% - 2px);
  height: 2px;
  background: #fed59fca;
  border: 1px solid #2e2e2ebe;
  border-radius: 50%;
}

.cup::before {
  content: '';
  position: absolute;
  left: 0;
  top: 15px;
  width: calc(100% - 2px);
  height: 4px;
  background: #ffffff00;
  border: 1px solid #2e2e2e;
  border-top: none;
  border-radius: 50%;
  z-index: -1;
}

.cup-handle {
  position: absolute;
  width: 5px;
  height: 10px;
  background-color: #fff;
  border: 1px solid #2e2e2e;
  right: -5px;
  top: 2px;
  border-radius: 2px 10px 20px 2px;
}

.smoke {
  position: absolute;
  bottom: 100%;
  left: 50%;
  width: 15px;
  height: 25px;
  background: rgba(107, 102, 102, 0.433);
  border-radius: 50%;
  transform: translateX(-50%);
  animation: coffee-rise 6s infinite ease-in-out;
  filter: blur(8px);
}

.smoke.one {
  animation-delay: 0s;
}
.smoke.two {
  animation-delay: 1s;
}
.smoke.three {
  animation-delay: 2s;
}

.coffee-dots {
  position: absolute;
  font-size: 10px;
  opacity: 0.7;
  top: 45%;
  left: 50%;
  transform: translateX(-50%);
  z-index: -1;
}

@keyframes coffee-expansion {
  0% {
    width: 25px;
    transform: translateX(0);
  }
  40% {
    width: 100%;
    transform: translateX(0);
  }
  80% {
    width: 25px;
    transform: translateX(64px);
  }
  90% {
    width: 100%;
    transform: translateX(0);
  }
  100% {
    width: 25px;
    transform: translateX(0);
  }
}

@keyframes coffee-rise {
  0% {
    transform: translate(-50%, 0) scale(0.4);
    opacity: 0;
  }
  30% {
    opacity: 0.7;
  }
  60% {
    opacity: 0.4;
  }
  100% {
    transform: translate(-50%, -120px) scale(1);
    opacity: 0;
  }
}

.balls {
  width: 200px;
  height: 60px;
  position: relative;
  z-index: 1;
}

.ball {
  width: 20px;
  height: 20px;
  position: absolute;
  border-radius: 50%;
  background-color: #fff;
  left: 15%;
  transform-origin: 50%;
  filter: drop-shadow(0 0 1px #56616b);
  animation: ball-bounce 0.5s alternate infinite ease;
}

.ball:nth-child(2) {
  left: 45%;
  animation-delay: 0.2s;
}
.ball:nth-child(3) {
  left: auto;
  right: 15%;
  animation-delay: 0.3s;
}

.ball-shadow {
  width: 20px;
  height: 4px;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.9);
  position: absolute;
  top: 62px;
  transform-origin: 50%;
  z-index: -1;
  left: 15%;
  filter: blur(1px);
  animation: ball-shadow 0.5s alternate infinite ease;
}

.ball-shadow:nth-child(4) {
  left: 45%;
  animation-delay: 0.2s;
}
.ball-shadow:nth-child(5) {
  left: auto;
  right: 15%;
  animation-delay: 0.3s;
}

@keyframes ball-bounce {
  0% {
    top: 60px;
    height: 5px;
    border-radius: 50px 50px 25px 25px;
    transform: scaleX(1.7);
  }
  40% {
    height: 20px;
    border-radius: 50%;
    transform: scaleX(1);
  }
  100% {
    top: 0%;
  }
}

@keyframes ball-shadow {
  0% {
    transform: scaleX(1.5);
  }
  40% {
    transform: scaleX(1);
    opacity: 0.7;
  }
  100% {
    transform: scaleX(0.2);
    opacity: 0.4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .studio-loader .studio-loader-stage * {
    animation: none;
  }

  .ring-a {
    stroke-dasharray: 60 600;
  }
  .ring-b {
    stroke-dasharray: 20 200;
  }
  .ring-c,
  .ring-d {
    stroke-dasharray: 40 400;
  }
  .ball {
    top: 20px;
  }
  .smoke {
    opacity: 0.4;
  }
}
</style>
