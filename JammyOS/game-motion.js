(() => {
  'use strict';
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map();
  // One cancellable countdown per game; no movement until the third full second.
  window.browGameCountdown = (onTick, onStart) => {
    let remaining = 3, timer, cancelled = false;
    const step = () => {
      if (cancelled) return;
      if (remaining === 0) { onStart();return; }
      onTick(remaining--);timer = setTimeout(step, 1000);
    };
    step();
    return () => { cancelled = true;clearTimeout(timer); };
  };
  const frames = {
    flip: [{ transform: 'perspective(600px) rotateY(-70deg)', opacity: .5 }, { transform: 'perspective(600px) rotateY(0)', opacity: 1 }],
    place: [{ transform: 'scale(.75)', opacity: .4 }, { transform: 'scale(1)', opacity: 1 }],
    merge: [{ transform: 'scale(.94)' }, { transform: 'scale(1.09)', offset: .45 }, { transform: 'scale(1)' }],
    match: [{ transform: 'scale(1)' }, { transform: 'scale(.92)', offset: .4 }, { transform: 'scale(1)' }],
    reveal: [{ opacity: .2, transform: 'scale(.88)' }, { opacity: 1, transform: 'scale(1)' }],
    score: [{ transform: 'translateY(0)' }, { transform: 'translateY(-4px)', offset: .4 }, { transform: 'translateY(0)' }],
    collect: [{ opacity: .72 }, { opacity: 1 }],
    end: [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(-9px)', opacity: .55, offset: .2 }, { transform: 'translateX(7px)', offset: .45 }, { transform: 'translateX(-3px)', offset: .7 }, { transform: 'translateX(0)', opacity: 1 }],
    win: [{ transform: 'scale(.96)' }, { transform: 'scale(1.04)', offset: .5 }, { transform: 'scale(1)' }]
  };
  function clear() { for (const animation of active.values()) animation.cancel(); active.clear(); }
  preference.addEventListener('change', () => { if (preference.matches) clear(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  window.addEventListener('pagehide', clear);
  window.browGameMotion = (element, kind, options = {}) => {
    active.get(element)?.cancel();
    active.delete(element);
    if (preference.matches || document.hidden || !element?.isConnected) return;
    const sliding = kind === 'slide' || kind === 'slideMerge';
    const sequence = sliding ? [
      { transform: `translate(calc(${options.x} * (100% + 8px)), calc(${options.y} * (100% + 8px))) scale(1)` },
      { transform: kind === 'slideMerge' ? 'translate(0,0) scale(1.13)' : 'translate(0,0) scale(1)', offset: .75 },
      { transform: 'translate(0,0) scale(1)' }
    ] : frames[kind];
    if (!sequence) return;
    const animation = element.animate(sequence, { duration: kind === 'end' ? 420 : 340, delay: options.delay || 0, fill: 'backwards', easing: 'cubic-bezier(.2,.7,.2,1)' });
    active.set(element, animation);
    const done = () => { if (active.get(element) === animation) active.delete(element); };
    animation.onfinish = done;
    animation.oncancel = done;
  };
  window.browClearGameResult = board => board.closest('.library-body')?.querySelector('.game-result')?.remove();
  window.browGameResult = (board, title, detail, restart) => {
    const host = board.closest('.library-body');
    if (!host || host.querySelector('.game-result')) return;
    const result = document.createElement('section');
    result.className = 'game-result';
    result.setAttribute('aria-label', title);
    const card = document.createElement('div');
    card.className = 'game-result-card';
    const heading = document.createElement('h2');heading.textContent = title;
    const text = document.createElement('p');text.textContent = detail;
    const button = document.createElement('button');button.className = 'primary';button.textContent = 'Play again';
    button.onclick = () => { result.remove(); restart(); };
    card.append(heading, text, button);result.append(card);host.append(result);
    window.browGameMotion(card, 'place');button.focus({preventScroll:true});
  };
})();
