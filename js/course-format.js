// Adapt course exports at load time. Keep the source objects and text intact:
// saved review keys and recordings depend on the original words and order.
function normalizeCourse(pairKey, course, convos) {
  const [source, target] = pairKey.split('-');
  const list = value => Array.isArray(value) ? value : [];

  function bilingual(item) {
    if (typeof item === 'string') return { [source]: '', [target]: item };
    const row = {
      ...item,
      [source]: item[source] ?? item.src ?? item.source ?? '',
      [target]: item[target] ?? item.tgt ?? item.target ?? ''
    };
    if (item.pron && !item.phonetic) row.phonetic = item.pron;
    return row;
  }

  function dialogueLine(item) {
    const row = bilingual(item);
    // Early dialogue files reused fr for the target and en for the source.
    // Never copy an actual source or target into the opposite language.
    if (!row[target] && source === 'en' && item.fr) row[target] = item.fr;
    if (!row[source] && target !== 'en' && item.en) row[source] = item.en;
    const role = (item.who || item.speaker || '').toLowerCase();
    row.who = role === 'you' || role === 'b' ? 'you' : 'them';
    return row;
  }

  // Some exports contain only a syllabus. Don't present those as study days.
  const lessons = list(course).filter(d => d.vocab?.length || d.phrases?.length).map((d, index) => ({
    ...d,
    day: d.day ?? index + 1,
    titleNative: d.titleNative || d.title_native || '',
    focus: d.focus || '',
    grammar: d.grammar || '',
    vocab: list(d.vocab).map(bilingual),
    phrases: list(d.phrases).map(bilingual),
    practice: typeof d.practice === 'string' && d.practice ? [d.practice] : list(d.practice)
  }));

  const dialogues = list(convos).length ? convos : lessons
    .filter(d => d.conversation?.length)
    .map(d => ({ title: d.title, lines: d.conversation }));
  const conversations = dialogues.filter(c => c.lines?.length).map(c => {
    const lines = c.lines.map(dialogueLine);
    // The learner's first request distinguishes untitled scenes that
    // otherwise start with the same greeting.
    const prompt = lines.find(line => line.who === 'you') || lines[0];
    return {
      ...c,
      title: c.title || c.setting || prompt[source] || prompt[target],
      scene: c.scene || c.setting || c.scenario || '',
      lines
    };
  });

  return { course: lessons, convos: conversations };
}
