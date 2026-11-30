(() => {
  'use strict';
  const achievements = Object.freeze({
    companion: ['A little company', 'Enable your desktop pet.'],
    kindness: ['Snack delivery', 'Feed your companion.'],
    party: ['After hours', 'Discover Party Mode.'],
    laboratory: ['Behind the glass', 'Find JammyLab.'],
    experiment: ['Test pilot', 'Try a desktop experiment.'],
    reset: ['Leave no trace', 'Reset an active experiment.'],
    secret: ['Magic word', 'Find the hidden terminal clue.']
  });
  function clean(value) {
    const input = value && typeof value === 'object' ? value : {};
    const pet = input.pet && typeof input.pet === 'object' ? input.pet : {};
    const earned = {};
    for (const id of Object.keys(achievements)) if (Number.isFinite(input.earned?.[id]) && input.earned[id] > 0) earned[id] = input.earned[id];
    return { pet: { enabled: pet.enabled === true, motion: pet.motion !== false, name: typeof pet.name === 'string' ? pet.name.trim().slice(0, 18) || 'Pixel' : 'Pixel', colour: /^#[0-9a-f]{6}$/i.test(pet.colour || '') ? pet.colour : '#b18aff', size: [48, 64, 88, 112].includes(pet.size) ? pet.size : 88, speed: ['relaxed', 'normal', 'zoomies'].includes(pet.speed) ? pet.speed : 'normal', behaviour: pet.behaviour === 'perch' ? 'perch' : 'roam', accessory: ['none', 'scarf', 'crown'].includes(pet.accessory) ? pet.accessory : 'scarf' }, earned };
  }
  // Test the entire swept rectangle, so walking never crosses protected controls.
  function safeRoute(from, to, size, obstacles, width, height) {
    const left = Math.min(from.x, to.x), top = Math.min(from.y, to.y), right = Math.max(from.x, to.x) + size, bottom = Math.max(from.y, to.y) + size + 24;
    return left >= 8 && top >= 8 && right <= width - 8 && bottom <= height - 8 && !obstacles.some(r => left < r.right + 6 && right > r.left - 6 && top < r.bottom + 6 && bottom > r.top - 6);
  }
  function parse(command, args = []) {
    const name = command.toLowerCase();
    if (name === 'party' && args.length <= 1 && ['on', 'off', 'status', 'help'].includes(args[0] || 'on')) return { type: 'party', action: args[0] || 'on' };
    if (['lab', 'jammylab'].includes(name) && args.length <= 1 && ['open', 'close', 'reset', 'help'].includes(args[0] || 'open')) return { type: 'lab', action: args[0] || 'open' };
    if (['confetti', 'xyzzy', 'achievements'].includes(name) && !args.length) return { type: name };
    throw Error('Usage: party [on|off|status|help], jammylab [open|close|reset|help], confetti, xyzzy, achievements');
  }
  const api = { achievements, clean, parse, safeRoute };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.JammyPlayModel = api;
})();
