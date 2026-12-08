import { heroMotion } from './hero.js';
import { scrollReveal } from './scroll-reveal.js';
import { filterDrawer } from '../components/filter-drawer.js';
import { roomGallery } from '../components/gallery.js?v=20261208';

const cleanups = [];
const media = matchMedia('(prefers-reduced-motion: reduce)');
let motionCleanup = () => {};
let active = true;
let bundle;
const scriptsRoot = new URL('../vendor/', import.meta.url);
function script(name) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script'); el.src = new URL(name, scriptsRoot).href;
    el.async = true; el.onload = resolve; el.onerror = reject; document.head.append(el);
  });
}
function loadMotion() {
  if (media.matches || !active || !matchMedia('(min-width: 901px) and (pointer: fine)').matches) return;
  bundle ||= script('gsap.min.js').then(() =>
    matchMedia('(min-width: 901px) and (pointer: fine)').matches ? script('ScrollTrigger.min.js') : undefined
  );
  bundle.then(() => { if (active && !media.matches) motion(); }).catch(() => {});
}
function preferenceChanged() { motion(); loadMotion(); }
function motion() {
  motionCleanup();
  if (media.matches) { motionCleanup = () => {}; return; }
  const gsap = window.gsap;
  if (!gsap) { motionCleanup = () => {}; return; }
  if (gsap && window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
  let hero = () => {}, reveal = () => {};
  try {
    // The preserved photograph keeps the owner's original framing.
    if (!document.body.hasAttribute('data-preserve-design')) hero = heroMotion(gsap, document);
    reveal = scrollReveal(gsap, document);
  }
  catch { hero(); reveal(); }
  motionCleanup = () => { hero(); reveal(); };
}
function init() {
  cleanups.push(filterDrawer(), roomGallery());
  motion(); media.addEventListener('change', preferenceChanged);
  // Optional animation libraries never block the initial content or interactions.
  let idle;
  function scheduleMotion() {
    if (!active) return;
    if ('requestIdleCallback' in window) idle = requestIdleCallback(loadMotion, { timeout: 1600 });
    else idle = setTimeout(loadMotion, 80);
  }
  if (document.readyState === 'complete') scheduleMotion();
  else window.addEventListener('load', scheduleMotion, { once: true });
  const header = document.getElementById('site-header');
  if (header && 'IntersectionObserver' in window) {
    const marker = document.createElement('span'); marker.setAttribute('aria-hidden','true'); marker.style.cssText = 'position:absolute;top:110px;width:1px;height:1px;pointer-events:none'; document.body.prepend(marker);
    const observer = new IntersectionObserver(([entry]) => header.classList.toggle('is-scrolled', !entry.isIntersecting)); observer.observe(marker);
    cleanups.push(() => { observer.disconnect(); marker.remove(); });
  }
  // A persistent page can be restored from the back-forward cache without duplicate listeners.
  window.addEventListener('pagehide', () => {
    active = false; motionCleanup(); media.removeEventListener('change', preferenceChanged);
    window.removeEventListener('load', scheduleMotion);
    if ('cancelIdleCallback' in window) cancelIdleCallback(idle); else clearTimeout(idle);
    cleanups.splice(0).forEach(fn => fn());
  }, { once:true });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); }, { once:true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true });
else init();
