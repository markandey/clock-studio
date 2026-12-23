p='js/faces.js'; s=open(p).read()
old='''    if (fd.cur === v) return;\n    const prev = fd.cur;'''
assert old in s
s=s.replace(old,'''    if (fd.cur === v) {\n      // make sure a previously interrupted flip left no stale half behind\n      if (!fd.d.classList.contains("flipping") && fd.botS.textContent !== v) fd.botS.textContent = fd.topS.textContent = v;\n      return;\n    }\n    const prev = fd.cur;''')
old2='''    clearTimeout(fd.timer);\n    fd.d.classList.remove("flipping");'''
assert old2 in s
s=s.replace(old2,'''    clearTimeout(fd.timer);\n    fd.d.classList.remove("flipping");\n    fd.botS.textContent = prev; // settle any interrupted flip before starting the next''')
open(p,'w').write(s)
print('ok')
