// Motion of the brand, PREMIUM and objet pages. Each page has one moving scene; without motion the scenes stand still.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, mix = (a, b, t) => a + (b - a) * t, cut = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));

  // Over a dark first picture the header is clear
  const cover = document.querySelector('.p-hero');
  if (cover) new IntersectionObserver(e => document.body.classList.toggle('cov', e[0].isIntersecting), { rootMargin: '-80px 0px 0px 0px' }).observe(cover);

  // Brand: the arch opens to the edges of the screen
  const hero = document.querySelector('.b-hero');
  if (hero) {
    const pic = hero.querySelector('.b-pic'), say = hero.querySelector('.b-say'), inn = hero.querySelector('.b-in');
    let now = -1;
    const draw = () => {
      const goal = still ? 0 : cut(-hero.getBoundingClientRect().top, 0, hero.offsetHeight - innerHeight);
      now = now < 0 || Math.abs(goal - now) < .0005 ? goal : mix(now, goal, .16);
      const small = innerWidth < 768, t = cut(now, .04, .68), e = t * t * (3 - 2 * t), side = mix(small ? 16 : 37, 0, e), r = innerWidth * (50 - side) / 100 * (1 - cut(now, .5, .68));
      pic.style.clipPath = `inset(${mix(small ? 46 : 42, 0, e)}% ${side}% 0 ${side}% round ${r}px ${r}px 0 0)`;
      pic.firstElementChild.style.transform = `translate(${mix(small ? 4 : 9, 0, e)}%, ${mix(24, 0, e)}%) scale(${mix(small ? .9 : .72, 1, e)})`;
      pic.style.setProperty('--o', cut(now, .5, .75));
      say.style.opacity = 1 - cut(now, .12, .34); say.style.transform = `translateY(${-60 * cut(now, 0, .34)}px)`;
      inn.style.opacity = cut(now, .62, .8); inn.style.transform = `translateY(${mix(28, 0, cut(now, .62, .85))}px)`;
      document.body.classList.toggle('cov', now > .6 && hero.getBoundingClientRect().bottom > 80);
      if (now !== goal) requestAnimationFrame(draw); else busy = false;
    };
    let busy = false;
    const ask = () => { if (!busy) { busy = true; requestAnimationFrame(draw); } };
    if (still) { inn.style.cssText = 'opacity:1;position:static;color:inherit;margin:40px auto;text-align:center'; hero.querySelector('.b-pin').style.cssText = 'position:static;height:auto'; say.style.cssText = 'position:static;padding-top:140px'; pic.style.cssText = 'position:static;clip-path:none;height:60vh;margin-top:40px'; }
    else { addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); draw(); }
  }

  // PREMIUM: the picture follows the title under the pointer or the keyboard
  document.querySelectorAll('.lu-g').forEach(box => {
    const all = [...box.querySelectorAll('a')];
    const pick = a => { if (a.classList.contains('on')) return; all.forEach(x => { x.classList.toggle('was', x.classList.contains('on')); x.classList.remove('on'); }); a.classList.add('on'); };
    all.forEach(a => { a.addEventListener('pointerenter', () => pick(a)); a.addEventListener('focus', () => pick(a)); });
    all[0].classList.add('on');
  });
})();
