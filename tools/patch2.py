p='js/faces.js'; s=open(p).read()
nov=open('tools/novelty.js').read()
marker = "  window.CLOCK_FACES = [swiss, bauhaus, pilot, flip, nixie, led, editorial, word, rings, binary, solar, neon];"
assert marker in s
s=s.replace(marker, nov + "\n  window.CLOCK_FACES = [swiss, bauhaus, pilot, flip, nixie, led, editorial, word, rings, binary, solar, neon, novelty];")
open(p,'w').write(s)
p='js/app.js'; s=open(p).read()
old='''    neon: '<svg'''
assert old in s
s=s.replace(old, '''    novelty: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#b3a4b3"/><circle cx="80" cy="50" r="44" fill="#fff"/><circle cx="80" cy="50" r="44" fill="none" stroke="#a68b74" stroke-width="9"/><circle cx="80" cy="50" r="44" fill="none" stroke="#141414" stroke-width="1.2"/><circle cx="80" cy="50" r="35" fill="none" stroke="#141414" stroke-width="1.2"/><path d="M80 50 L44 52 L40 44" fill="none" stroke="#141414" stroke-width="5" stroke-linecap="round"/><path d="M80 50 L116 48 L120 40" fill="none" stroke="#141414" stroke-width="5" stroke-linecap="round"/><circle cx="80" cy="50" r="3" fill="#fff" stroke="#141414" stroke-width="1.5"/></svg>',
''' + old, 1)
open(p,'w').write(s)
p='index.html'; s=open(p).read()
old='<button class="btn small mono" data-preset="10:10:30">10:10:30</button>'
assert old in s
s=s.replace(old, '<button class="btn small mono" data-preset="09:15:00">09:15:00</button>\n          ' + old)
open(p,'w').write(s)
print('ok')
