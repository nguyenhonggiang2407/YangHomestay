export function scrollReveal(gsap, scope) {
  if (!('IntersectionObserver' in window)) return () => {};
  const seen = new WeakSet();
  const selector = '.section-head,.stay-card,.district-card,.exp-card,.story-block,.feature,.review-card,.match-card';
  const targets = new Set();
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    observer.unobserve(entry.target);
    if (gsap) {
      targets.add(entry.target);
      gsap.from(entry.target, { y: 20, opacity: .6, duration: .7, ease: 'power3.out',
        clearProps: 'transform,opacity', onComplete: () => targets.delete(entry.target) });
    }
  }), { threshold: .08 });
  function observe(node) {
    if (!(node instanceof Element)) return;
    const elements = [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)];
    elements.forEach(el => { if (!seen.has(el)) { seen.add(el); observer.observe(el); } });
  }
  observe(scope.documentElement || scope);
  const updates = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(observe)));
  ['featured-units','district-grid','exp-grid','home-reviews','results'].forEach(id => {
    const region = document.getElementById(id);
    if (region) updates.observe(region, { childList: true, subtree: true });
  });
  return () => {
    observer.disconnect(); updates.disconnect();
    targets.forEach(el => { if (gsap) { gsap.killTweensOf(el); gsap.set(el, { clearProps: 'transform,opacity' }); } });
    targets.clear();
  };
}
