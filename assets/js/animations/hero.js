export function heroMotion(gsap, scope) {
  const hero = scope.querySelector('.hero');
  if (!hero || !gsap) return () => {};
  const ctx = gsap.context(() => {
    gsap.from('.hero-edition, .hero h1 span, .hero p.sub, .hero-ctas', {
      y: 22, opacity: .7, duration: .9, stagger: .09, ease: 'power3.out', clearProps: 'all'
    });
    gsap.from('.hero-bg', { scale: 1.045, duration: 1.2, ease: 'power2.out', clearProps: 'transform' });
    if (window.ScrollTrigger && matchMedia('(min-width: 901px) and (pointer: fine)').matches) {
      gsap.to('.hero-bg', { yPercent: 7, ease: 'none', scrollTrigger: {
        trigger: hero, start: 'top top', end: 'bottom top', scrub: .5
      }});
    }
  }, hero);
  return () => ctx.revert();
}
