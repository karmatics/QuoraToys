class QuoraExtensionComponent {

  static render(container) {
      container.innerHTML = '';

      const wrap = makeElement('div', {
        style: {
          background: '#070a13',
          border: '1.5px solid #21262d',
          borderRadius: '12px',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          fontFamily: 'monospace'
        }
      });

      const header = makeElement('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #1e293b', paddingBottom: '10px' }
      }, [
        makeElement('strong', { style: { color: '#00f2fe', fontSize: '13px' } }, '🚀 Chrome Extension: QuoraToys Swiss Army Knife + Luno Bridge'),
        makeElement('span', { style: { fontSize: '10px', color: '#10b981', background: '#10b98122', padding: '2px 8px', borderRadius: '12px' } }, 'MV3 Ready')
      ]);
      wrap.appendChild(header);

      const instructions = makeElement('div', {
        style: { background: '#090d16', padding: '12px', borderRadius: '8px', border: '1px solid #1e293b', fontSize: '11.5px', color: '#cbd5e1', lineHeight: '1.55' }
      }, [
        makeElement('strong', { style: { color: '#f8fafc', display: 'block', marginBottom: '6px' } }, 'How to load QuoraToysExtension into Chrome / Brave / Edge:'),
        '1. Open ', makeElement('code', { style: { color: '#00f2fe' } }, 'chrome://extensions'), ' in a new browser tab.', makeElement('br'),
        '2. Toggle ', makeElement('strong', { style: { color: '#f59e0b' } }, 'Developer mode'), ' ON in the top right corner.', makeElement('br'),
        '3. Click ', makeElement('strong', {}, 'Load unpacked'), ' and select the sibling ', makeElement('code', { style: { color: '#00e676' } }, 'QuoraToysExtension/'), ' folder.'
      ]);
      wrap.appendChild(instructions);

      const toolsGrid = makeElement('div', {
        style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', marginTop: '6px' }
      });

      const makeToolCard = (icon, title, desc, col) => makeElement('div', {
        style: { background: '#090d16', border: `1px solid ${col}44`, borderRadius: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }
      }, [
        makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [
          makeElement('span', { style: { fontSize: '14px' } }, icon),
          makeElement('strong', { style: { color: col, fontSize: '12px' } }, title)
        ]),
        makeElement('span', { style: { fontSize: '10.5px', color: '#94a3b8', lineHeight: '1.4' } }, desc)
      ]);

      toolsGrid.appendChild(makeToolCard('🔗', 'Luno postMessage Bridge', 'Structured RPC (walkDom, query, findEditables, watchMutations, fillTextField) so Luno & LLMs can explore dynamic React sites safely without eval.', '#00e676'));
      toolsGrid.appendChild(makeToolCard('🕸️', 'Site Structure Scraper', '1-click compact JSON snapshot of landmarks, editable reply boxes, images, React roots, and Aardvark selection.', '#34d399'));
      toolsGrid.appendChild(makeToolCard('🎙️', 'Voice Dictation Hook', 'Dictate directly into Quora reply boxes & any text field, with a clean pluggable hook for DictationLab.', '#f59e0b'));
      toolsGrid.appendChild(makeToolCard('✨', 'Studio & Dual-BG Atlas Lab', 'Pick any webpage image with CORS-free proxy fetch, strip Dual-BG Gemini sheets, and slice flexible multi-size sprite atlases.', '#00f2fe'));
      toolsGrid.appendChild(makeToolCard('🔍', 'Aardvark DOM Inspector', 'Element inspector, wider/narrower, isolator, and live selection reporting over the Luno bridge.', '#38bdf8'));
      toolsGrid.appendChild(makeToolCard('✏️', 'On-Page Drawing', 'Kinetic Bézier curve annotations and callouts directly over any site.', '#d2a8ff'));

      wrap.appendChild(toolsGrid);
      container.appendChild(wrap);
    }
}

globalThis.QuoraExtensionComponent = QuoraExtensionComponent;
if (typeof module !== 'undefined' && module.exports) module.exports = QuoraExtensionComponent;