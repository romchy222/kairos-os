# Kairos OS · сборка релиза для каталога Obsidian.
# Obsidian при установке из каталога скачивает только main.js, manifest.json и styles.css,
# поэтому все модули из plugin/modules вшиваются в один main.js обычными функциями (без eval / new Function).
#
#   python build.py            → release/ (для каталога и архива покупателю)
#   python build.py --dev      → release-dev/ (то же + режим разработки, для проверки сборки)
import io, os, re, sys, shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DEV = '--dev' in sys.argv
OUT = os.path.join(ROOT, 'release-dev' if DEV else 'release')

main = io.open(os.path.join(SRC, 'main.js'), encoding='utf-8').read()
mods = re.findall(r"'([a-z]+)'", main[main.index('const MODULES = ['):main.index('];', main.index('const MODULES = ['))])

parts = []
for name in mods:
    code = io.open(os.path.join(SRC, 'modules', name + '.js'), encoding='utf-8').read()
    parts.append('/* ===== модуль ' + name + ' ===== */\nBUNDLED[' + repr(name) + '] = function (module, exports, obsidian) {\n' + code.rstrip() + '\n};\n')

assert main.count('/*__KAIROS_MODULES__*/') == 1
out = main.replace('/*__KAIROS_MODULES__*/', '\n'.join(parts))
if not DEV:
    out = re.sub(r'/\*DEV-START\*/[\s\S]*?/\*DEV-END\*/', '', out)
    for bad in ('new Function', 'eval('):
        assert bad not in out, 'в релизе осталось: ' + bad

if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT)
io.open(os.path.join(OUT, 'main.js'), 'w', encoding='utf-8', newline='\n').write(out)
shutil.copy(os.path.join(ROOT, 'manifest.json'), OUT)
shutil.copy(os.path.join(SRC, 'styles.css'), OUT)
if DEV:
    shutil.copy(os.path.join(SRC, 'dev.js'), OUT)
print('Собрано: ' + OUT + ' · модулей ' + str(len(mods)) + ' · main.js ' + str(len(out) // 1024) + ' КБ')
