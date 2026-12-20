# Baut prototyp.html = index.html + Windrose-Navigation (proto/windrose.css, proto/windrose.js). Aufruf: python3 proto/build.py
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / 'index.html').read_text()
css = (root / 'proto/windrose.css').read_text()
js = (root / 'proto/windrose.js').read_text()
end = '\n})();\n</script>'
assert s.count(end) == 1, 'Ende des Hauptskripts nicht eindeutig'
s = s.replace(end, '\n' + js + end)
s = s.replace('</head>', '<style>\n' + css + '</style>\n</head>', 1)
s = s.replace('<title>', '<title>Prototyp Windrose · ', 1)
(root / 'prototyp.html').write_text(s)
print('prototyp.html', len(s))
